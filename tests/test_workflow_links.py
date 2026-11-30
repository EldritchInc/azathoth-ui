"""Tests of which workflows call which, as the editor reads it from their documents (ADR 0019).

A workflow calls another when a step names it by its ID, anywhere in the
step, as `map_workflow`'s settings name their child: the editor reads it
from each workflow's latest revision, and names only workflows the
instance holds.
"""

import json
from typing import Any

from azathoth import api
from starlette.testclient import TestClient

from azathoth_ui.usage import workflows_named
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
    assert response.json() == {"items": [{"workflow_id": PARENT_ID, "calls": [SECOND_WORKFLOW_ID]}]}


def test_workflows_that_call_none_are_not_listed(
    client: TestClient,
) -> None:
    assert client.get("/api/workflow-links").json() == {"items": []}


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
