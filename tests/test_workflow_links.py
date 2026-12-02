"""Tests of which workflows call which, and which are copies, as the editor reads it (ADR 0019).

A workflow calls another when a step names it by its ID, anywhere in the
step, as `map_workflow`'s settings name their child: the editor reads it
from each workflow's latest revision, and names only workflows the
instance holds. Workflows are variants of one another when their steps
are the same but for the models they always use, their ids and what they
say as they run.
"""

import copy
import json
from typing import Any

from azathoth import api
from starlette.testclient import TestClient

from azathoth_ui.usage import models_of, variant_key, workflows_named
from tests.test_benchmarks import SECOND_WORKFLOW_ID, client, instance
from tests.test_live import WORKFLOW_ID

__all__ = ["client", "instance"]

PARENT_ID = "c1000000-0000-4000-8000-000000000041"

MISSING_ID = "00000000-0000-4000-8000-000000000000"


def mapping(
    child: str,
) -> dict[str, Any]:
    """Return a workflow that runs `child` once for each item of its input."""

    return {
        "metadata": {
            "id": PARENT_ID,
            "name": "count each",
            "description": "Count the words of each text.",
            "version": "1.0.0",
        },
        "steps": [
            {
                "id": "c1000000-0000-4000-8000-000000000042",
                "specification": {
                    "requirement": {
                        "name": "map_workflow",
                        "version": "1.0.0",
                        "runtime": "process",
                    },
                },
                "inputs": [
                    {
                        "name": "settings",
                        "source": {"value": {"workflow_id": child, "max_items": 10}},
                    },
                    {
                        "name": "items",
                        "source": {"event_type": "workflow.input.received", "field_name": "input"},
                    },
                ],
                "outputs": [{"name": "results", "path": ["results"]}],
            }
        ],
        "result": {"name": "results"},
    }


def test_a_workflow_calls_the_one_its_steps_name(
    instance: api.Azathoth,
    client: TestClient,
) -> None:
    instance.workflows.import_document(json.dumps(mapping(SECOND_WORKFLOW_ID)))

    response = client.get("/api/workflow-links")

    assert response.status_code == 200
    assert response.json()["items"] == [{"workflow_id": PARENT_ID, "calls": [SECOND_WORKFLOW_ID]}]


def test_workflows_that_call_none_are_not_listed(
    client: TestClient,
) -> None:
    assert client.get("/api/workflow-links").json()["items"] == []


def test_workflows_with_the_same_steps_are_variants_listed_by_name(
    client: TestClient,
) -> None:
    # The instance's two word counts differ only in their ids: the brief one runs another tool.
    assert client.get("/api/workflow-links").json()["variants"] == [
        [
            {"workflow_id": WORKFLOW_ID, "models": []},
            {"workflow_id": SECOND_WORKFLOW_ID, "models": []},
        ]
    ]


def prompting(
    workflow_id: str,
    step_ids: tuple[str, str],
    model: str,
    *,
    prompt: str = "Summarize {text}",
) -> dict[str, Any]:
    """Return a workflow whose prompt step always uses `model`, after a tool step."""

    first, second = step_ids

    return {
        "metadata": {
            "id": workflow_id,
            "name": f"on {model}",
            "description": model,
            "version": "1.0.0",
        },
        "steps": [
            {"id": first, "specification": {"requirement": {"name": "json_select"}}, "inputs": []},
            {
                "id": second,
                "depends_on": [first],
                "message": f"Asking {model}",
                "specification": {
                    "metadata": {"id": second, "name": "summarize", "version": "1.0.0"},
                    "template": {"text": prompt},
                    "model_selection": {"provider": "openrouter", "model": model},
                },
                "inputs": [
                    {"name": "text", "source": {"producer_step_id": first, "name": "value"}}
                ],
            },
        ],
        "result": {"producer_step_id": second, "name": "answer"},
    }


def test_variants_differ_only_in_models_ids_and_messages() -> None:
    first = prompting(PARENT_ID, ("s-1", "s-2"), "acme/large")
    second = prompting(MISSING_ID, ("t-1", "t-2"), "acme/small")

    assert variant_key(first) == variant_key(second)


def test_a_different_prompt_is_not_a_variant() -> None:
    first = prompting(PARENT_ID, ("s-1", "s-2"), "acme/large")
    second = prompting(MISSING_ID, ("s-1", "s-2"), "acme/large", prompt="Translate {text}")

    assert variant_key(first) != variant_key(second)


def test_the_models_a_workflow_always_uses_are_named_once_in_order() -> None:
    document = prompting(PARENT_ID, ("s-1", "s-2"), "acme/large")
    document["steps"].append(document["steps"][1])

    assert models_of(document) == ["openrouter/acme/large"]
    assert models_of(mapping(SECOND_WORKFLOW_ID)) == []


def test_a_step_asking_for_an_effort_uses_that_variant_of_its_model() -> None:
    document = prompting(PARENT_ID, ("s-1", "s-2"), "acme/large")
    low = copy.deepcopy(document["steps"][1])
    low["specification"]["model_selection"]["effort"] = "low"
    document["steps"].append(low)

    assert models_of(document) == ["openrouter/acme/large", "openrouter/acme/large@low"]


def test_variants_may_differ_in_the_effort_they_ask_for() -> None:
    low = prompting(PARENT_ID, ("s-1", "s-2"), "acme/large")
    high = prompting(MISSING_ID, ("t-1", "t-2"), "acme/large")

    low["steps"][1]["specification"]["model_selection"]["effort"] = "low"

    assert variant_key(low) == variant_key(high)


def test_an_id_is_found_anywhere_in_a_step_once_in_the_order_it_is_met() -> None:
    steps = mapping(SECOND_WORKFLOW_ID)["steps"]
    steps.append(
        {
            "id": "c1000000-0000-4000-8000-000000000043",
            "inputs": [{"name": "plan", "source": {"value": [{"then": WORKFLOW_ID.upper()}]}}],
            "again": SECOND_WORKFLOW_ID,
        }
    )
    document = {**mapping(SECOND_WORKFLOW_ID), "steps": steps}

    assert workflows_named(document, {SECOND_WORKFLOW_ID, WORKFLOW_ID, PARENT_ID}) == [
        SECOND_WORKFLOW_ID,
        WORKFLOW_ID,
    ]


def test_only_workflows_the_instance_holds_are_named_and_never_the_workflow_itself() -> None:
    document = mapping(MISSING_ID)
    document["steps"][0]["inputs"][0]["source"]["value"]["also"] = PARENT_ID

    assert workflows_named(document, {SECOND_WORKFLOW_ID, PARENT_ID}) == []


def test_only_steps_are_read() -> None:
    document = {**mapping(MISSING_ID), "metadata": {"id": PARENT_ID, "name": SECOND_WORKFLOW_ID}}

    assert workflows_named(document, {SECOND_WORKFLOW_ID, PARENT_ID}) == []
