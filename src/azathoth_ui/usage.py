"""Where a model, a tool or a workflow is used, in the instance a request acts on.

Each answer is Azathoth's own usage: each workflow that configures the
model or tool, where its production uses it, and the runs that used it.
Nothing but the database is read, so no provider is asked. A model's
identifier holds slashes, and `/models/{identifier}` takes the rest of its
path, so a model's usage is asked by query (ADR 0015).

Which workflows call which is read from their documents: a step that names
a workflow the instance holds, by its ID, anywhere in it, calls it, as
`map_workflow`, `loop_workflow` and `run_workflow` name their child in
their settings. Workflows whose steps are the same but for the models they
always use, their ids and what they say as they run are variants of one
another (ADR 0019).
"""

import json
from collections import defaultdict
from collections.abc import Collection, Iterator, Mapping
from uuid import UUID

from azathoth import api
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from azathoth_ui.browsing import identifier, instance_of, one


def model_usage(
    request: Request,
) -> Response:
    """`GET /api/model-usage?identifier=`: where one exact model is used.

    Raises:
        InvalidArgumentError: No model is named.
    """

    named = request.query_params.get("identifier", "")

    if not named:
        raise api.InvalidArgumentError("identifier must name a model.")

    return one(instance_of(request).models.usage(named))


def strings_in(
    value: object,
) -> Iterator[str]:
    """Yield every string in a JSON value, keys aside, in the order it is written."""

    if isinstance(value, str):
        yield value
    elif isinstance(value, list):
        for item in value:
            yield from strings_in(item)
    elif isinstance(value, dict):
        for item in value.values():
            yield from strings_in(item)


def as_id(
    text: str,
) -> str | None:
    """Return the ID a string names, as Azathoth writes it, or None when it names none."""

    try:
        return str(UUID(text))
    except ValueError:
        return None


def workflows_named(
    document: Mapping[str, object],
    known: Collection[str],
) -> list[str]:
    """Return the workflows a document's steps name, of those `known`, each once, in order.

    The workflow the document is is never among them.
    """

    metadata = document.get("metadata")
    own = as_id(str(metadata.get("id", ""))) if isinstance(metadata, dict) else None
    named: list[str] = []

    for text in strings_in(document.get("steps", [])):
        found = as_id(text)

        if found is not None and found in known and found != own and found not in named:
            named.append(found)

    return named


def renamed(
    value: object,
    names: Mapping[str, str],
) -> object:
    """Return a JSON value with every string `names` holds replaced by its name."""

    if isinstance(value, str):
        return names.get(value, value)
    if isinstance(value, list):
        return [renamed(item, names) for item in value]
    if isinstance(value, dict):
        return {key: renamed(item, names) for key, item in value.items()}
    return value


def steps_of(
    document: Mapping[str, object],
) -> list[dict[str, object]]:
    """Return a document's steps, leaving out anything in its list that is not one."""

    steps = document.get("steps")

    return [step for step in steps if isinstance(step, dict)] if isinstance(steps, list) else []


def variant_key(
    document: Mapping[str, object],
) -> str:
    """Return what two variants of one workflow share: its steps, but for models, ids and messages.

    Each step is named by its place, so steps' own ids, and every reference
    to them, do not tell variants apart.
    """

    steps = steps_of(document)
    names = {
        step_id: f"step {place}"
        for place, step in enumerate(steps)
        if isinstance(step_id := step.get("id"), str)
    }
    shaped: list[object] = []

    for step in steps:
        kept = {key: value for key, value in step.items() if key not in {"id", "message"}}
        specification = kept.get("specification")

        if isinstance(specification, dict):
            specification = {
                key: value for key, value in specification.items() if key != "model_selection"
            }
            metadata = specification.get("metadata")

            if isinstance(metadata, dict):
                specification["metadata"] = {
                    key: value for key, value in metadata.items() if key not in {"id", "version"}
                }
            kept["specification"] = specification
        shaped.append(renamed(kept, names))

    return json.dumps(
        {"steps": shaped, "result": renamed(document.get("result"), names)},
        sort_keys=True,
    )


def models_of(
    document: Mapping[str, object],
) -> list[str]:
    """Return the models a workflow's steps always use, each once, in the order they are named.

    A step that asks its model for an effort uses that variant of it,
    `<provider>/<model>@<effort>`, as Azathoth names it.
    """

    models: list[str] = []

    for step in steps_of(document):
        specification = step.get("specification")
        selection = (
            specification.get("model_selection") if isinstance(specification, dict) else None
        )

        if isinstance(selection, dict):
            provider, model = selection.get("provider"), selection.get("model")

            if isinstance(provider, str) and isinstance(model, str):
                effort = selection.get("effort")
                identifier = f"{provider}/{model}" + (
                    f"@{effort}" if isinstance(effort, str) and effort else ""
                )

                if identifier not in models:
                    models.append(identifier)

    return models


def workflow_links(
    request: Request,
) -> Response:
    """`GET /api/workflow-links`: which workflows call which, and which are variants of which.

    Each is read from every workflow's latest revision. `items` holds each
    workflow that calls others; `variants`, each group of two or more
    workflows of the same steps, ordered by name, with the models each
    always uses.
    """

    workflows = instance_of(request).workflows
    summaries = workflows.list()
    known = {str(summary.id) for summary in summaries}
    links: list[dict[str, object]] = []
    groups: defaultdict[str, list[tuple[str, str, list[str]]]] = defaultdict(list)

    for summary in summaries:
        document = workflows.get(summary.id).document
        calls = workflows_named(document, known)

        if calls:
            links.append({"workflow_id": str(summary.id), "calls": calls})
        groups[variant_key(document)].append((summary.name, str(summary.id), models_of(document)))

    variants = [
        [{"workflow_id": workflow_id, "models": models} for _, workflow_id, models in group]
        for group in sorted(sorted(group) for group in groups.values() if len(group) > 1)
    ]

    return JSONResponse({"items": links, "variants": variants})


def tool_usage(
    request: Request,
) -> Response:
    """`GET /api/tools/{id}/usage`: where one tool, in any of its versions, is used."""

    return one(instance_of(request).tools.usage(identifier(request, "tool_id", "tool")))


def usage_routes() -> list[Route]:
    """Return the usage endpoints, below an instance's prefix (ADR 0009)."""

    return [
        Route("/model-usage", model_usage, methods=["GET"]),
        Route("/tools/{tool_id}/usage", tool_usage, methods=["GET"]),
        Route("/workflow-links", workflow_links, methods=["GET"]),
    ]


__all__ = [
    "models_of",
    "usage_routes",
    "variant_key",
    "workflows_named",
]
