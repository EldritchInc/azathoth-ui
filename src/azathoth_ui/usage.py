"""Where a model, a tool or a workflow is used, in the instance a request acts on.

Each answer is Azathoth's own usage: each workflow that configures the
model or tool, where its production uses it, and the runs that used it.
Nothing but the database is read, so no provider is asked. A model's
identifier holds slashes, and `/models/{identifier}` takes the rest of its
path, so a model's usage is asked by query (ADR 0015).

Which workflows call which is read from their documents: a step that names
a workflow the instance holds, by its ID, anywhere in it, calls it, as
`map_workflow`, `loop_workflow` and `run_workflow` name their child in
their settings (ADR 0019).
"""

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


def workflow_links(
    request: Request,
) -> Response:
    """`GET /api/workflow-links`: each workflow that calls others, at its latest revision."""

    workflows = instance_of(request).workflows
    summaries = workflows.list()
    known = {str(summary.id) for summary in summaries}
    links: list[dict[str, object]] = []

    for summary in summaries:
        calls = workflows_named(workflows.get(summary.id).document, known)

        if calls:
            links.append({"workflow_id": str(summary.id), "calls": calls})

    return JSONResponse({"items": links})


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
    "usage_routes",
    "workflows_named",
]
