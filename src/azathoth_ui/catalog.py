"""The models API: what the providers serve, and the editor's local portfolio (ADR 0006).

The catalog asks every configured provider what it serves, which reaches
the network and records what changed, so the editor keeps what it last
heard for `CATALOG_SECONDS` and asks again only when that has passed or a
person asks to refresh. Whether a model is in the local portfolio is read
from the database on every answer, so adding or removing one shows at once.

The portfolio here is the editor's own instance's, for building and
testing: changing it never touches a shared instance or what production
may use there.

Adding and removing are `POST`s with a JSON body, as every change to the
editor's instance is (ADR 0003). A model production uses in this instance is
kept unless the removal is forced, and the refusal names the workflows and
steps that use it.
"""

import json
import threading
import time
from collections.abc import Callable, Mapping
from datetime import UTC, datetime
from typing import Any, Final, Protocol

from azathoth import api
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from azathoth_ui.labels import sensitivity_of
from azathoth_ui.scoping import context_of

CATALOG_SECONDS: Final = 600.0
"""How long the editor keeps what the providers last said they serve."""

MAX_BODY_BYTES: Final = 64 * 1024
"""The largest request body a portfolio change takes."""

BODY_MESSAGE: Final = 'Send a JSON object, such as {"identifier": "openrouter/acme/large"}.'

REQUIREMENTS_MESSAGE: Final = 'Send {"requirements": {...}}, a step\'s model requirements.'

POLICY_FIELDS: Final = ("identifier", "retains_data", "trains_on_data")
"""What a body that declares a model's policy holds."""


class ModelSource(Protocol):
    """What the providers serve now, as `azathoth.api.Models` answers."""

    def list(self) -> tuple[api.ModelSummary, ...]:
        """Return every model the configured providers serve now."""
        ...

    def matching(
        self,
        requirements: Mapping[str, Any],
        *,
        sensitivity: api.Sensitivity | None = None,
    ) -> tuple[api.ModelSummary, ...]:
        """Return the portfolio's models that meet a step's model requirements.

        With `sensitivity`, only those that may receive input so labelled.
        """
        ...


class PortfolioSource(Protocol):
    """The models an instance authorizes, as `azathoth.api.Portfolio` keeps them."""

    def list(self) -> tuple[api.PortfolioEntry, ...]:
        """Return every authorized model."""
        ...

    def add(self, identifier: str) -> api.PortfolioEntry:
        """Authorize one model a provider serves now."""
        ...

    def remove(self, identifier: str, *, force: bool = False) -> api.PortfolioRemoval:
        """Stop authorizing one model."""
        ...

    def set_data_policy(self, identifier: str, data_policy: api.DataPolicy) -> api.PortfolioEntry:
        """Declare what one authorized model's provider does with data."""
        ...


class Catalog:
    """What the providers last said they serve, kept for a while.

    One listing is made at a time, so a burst of requests asks the providers
    once. A failed listing is not kept: the next request asks again.

    The models each step's requirements match are kept the same while, by
    the requirements and the label of the input, so a step being edited asks the providers once for
    each set of requirements it has. They are forgotten when the local
    portfolio changes, and when the catalog is refreshed.
    """

    def __init__(
        self,
        models: ModelSource,
        *,
        seconds: float = CATALOG_SECONDS,
        clock: Callable[[], float] = time.monotonic,
        now: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        """Keep what `models` lists for `seconds`, by `clock`; `now` dates each listing."""

        self._models = models
        self._seconds = seconds
        self._clock = clock
        self._now = now
        self._lock = threading.Lock()
        self._kept: tuple[float, datetime, tuple[api.ModelSummary, ...]] | None = None
        self._matches: dict[str, tuple[float, tuple[api.ModelSummary, ...]]] = {}

    def listing(
        self,
        *,
        refresh: bool = False,
    ) -> tuple[datetime, tuple[api.ModelSummary, ...]]:
        """Return when the providers were last asked, and what they serve.

        The providers are asked again when nothing is kept, what is kept is
        older than this catalog keeps it, or `refresh` is set.

        Raises:
            ProviderUnavailableError: A provider could not be asked.
            ProviderConfigurationError: A provider cannot be used as configured.
        """

        with self._lock:
            kept = self._kept

            if refresh or kept is None or self._clock() - kept[0] >= self._seconds:
                models = self._models.list()
                kept = (self._clock(), self._now(), models)
                self._kept = kept

                if refresh:
                    self._matches.clear()

            return kept[1], kept[2]

    def matching(
        self,
        requirements: Mapping[str, object],
        *,
        sensitivity: api.Sensitivity | None = None,
    ) -> tuple[api.ModelSummary, ...]:
        """Return the local portfolio's models that meet a step's requirements, in the order tried.

        With `sensitivity`, only those that may receive input so labelled.

        Raises:
            InvalidArgumentError: Azathoth refuses the requirements.
            ProviderUnavailableError: A provider could not be asked.
            ProviderConfigurationError: A provider cannot be used as configured.
        """

        label = None if sensitivity is None else sensitivity.value
        key = json.dumps([requirements, label], sort_keys=True)

        with self._lock:
            kept = self._matches.get(key)

            if kept is None or self._clock() - kept[0] >= self._seconds:
                kept = (
                    self._clock(),
                    self._models.matching(requirements, sensitivity=sensitivity),
                )
                self._matches[key] = kept

            return kept[1]

    def forget_matches(
        self,
    ) -> None:
        """Forget the models every set of requirements matched, once the portfolio has changed.

        A model's declared policy is part of the portfolio, so declaring one forgets them too.
        """

        with self._lock:
            self._matches.clear()


def provider_names(
    instance: api.Instance,
) -> tuple[str, ...]:
    """Return the names of the providers an instance reaches, in Azathoth's order.

    The instance says which it reaches; nothing that turns one on, a key or
    a region, is ever read here.
    """

    return tuple(provider.name for provider in instance.providers.list() if provider.enabled)


def catalog_of(
    request: Request,
) -> Catalog:
    """Return the catalog the editor keeps for the instance one request acts on."""

    return context_of(request).catalog


def portfolio_of(
    request: Request,
) -> PortfolioSource:
    """Return the portfolio of the instance one request acts on."""

    return context_of(request).portfolio


def flag(
    request: Request,
    name: str,
) -> bool:
    """Return whether one query parameter is `true`; absent, it is `false`."""

    text = request.query_params.get(name, "false")

    if text not in ("true", "false"):
        raise api.InvalidArgumentError(f"{name} must be true or false, not {text!r}.")

    return text == "true"


def as_authorized(
    models: tuple[api.ModelSummary, ...],
    portfolio: PortfolioSource,
) -> tuple[api.ModelSummary, ...]:
    """Return the models, each marked by whether the local portfolio holds it now."""

    authorized = {entry.identifier for entry in portfolio.list()}

    return tuple(
        model.model_copy(update={"authorized": model.identifier in authorized}) for model in models
    )


def listed_at(
    moment: datetime,
) -> str:
    """Return a moment as the API writes it: UTC, in ISO 8601, ending in `Z`."""

    return moment.astimezone(UTC).isoformat().replace("+00:00", "Z")


def list_models(
    request: Request,
) -> Response:
    """`GET /api/models?refresh=`: every model the providers serve, and when they were asked."""

    moment, models = catalog_of(request).listing(refresh=flag(request, "refresh"))
    marked = as_authorized(models, portfolio_of(request))

    return JSONResponse(
        {
            "items": [model.model_dump(mode="json") for model in marked],
            "listed_at": listed_at(moment),
        }
    )


def list_providers(
    request: Request,
) -> Response:
    """`GET {instance}/providers`: every provider Azathoth knows, and whether it is reached.

    Each names the variables that turn it on and configure it, and its
    guide; never what a variable holds.
    """

    providers = context_of(request).instance.providers.list()

    return JSONResponse({"items": [provider.model_dump(mode="json") for provider in providers]})


def get_model(
    request: Request,
) -> Response:
    """`GET /api/models/{identifier}`: one model the providers serve, from the catalog."""

    identifier: str = request.path_params["identifier"]
    _, models = catalog_of(request).listing()
    found = next((model for model in models if model.identifier == identifier), None)

    if found is None:
        raise api.NotFoundError(f"Model {identifier!r} is not currently available.")

    (marked,) = as_authorized((found,), portfolio_of(request))

    return JSONResponse(marked.model_dump(mode="json"))


async def body_of(
    request: Request,
    *,
    message: str = BODY_MESSAGE,
) -> dict[str, object]:
    """Return a change's JSON object, or refuse it as an invalid argument, saying `message`."""

    media_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    body = bytearray()

    async for chunk in request.stream():
        body.extend(chunk)

        if len(body) > MAX_BODY_BYTES:
            raise api.InvalidArgumentError(message)

    if media_type != "application/json":
        raise api.InvalidArgumentError(message)

    try:
        value: object = json.loads(body.decode("utf-8"))
    except ValueError:
        raise api.InvalidArgumentError(message) from None

    if not isinstance(value, dict):
        raise api.InvalidArgumentError(message)

    return {str(key): item for key, item in value.items()}


def text_field(
    body: dict[str, object],
    name: str,
) -> str:
    """Return one text field of a change's body, or refuse it as an invalid argument."""

    value = body.get(name)

    if not isinstance(value, str) or value == "":
        raise api.InvalidArgumentError(
            f"{name} must be a model identifier, such as openrouter/acme/large."
        )

    return value


def list_portfolio(
    request: Request,
) -> Response:
    """`GET /api/local/portfolio`: every model the local portfolio authorizes, oldest first."""

    return JSONResponse(
        {"items": [entry.model_dump(mode="json") for entry in portfolio_of(request).list()]}
    )


async def add_to_portfolio(
    request: Request,
) -> Response:
    """`POST /api/local/portfolio` `{"identifier"}`: authorize one model locally: 201."""

    identifier = text_field(await body_of(request), "identifier")
    entry = await run_in_threadpool(portfolio_of(request).add, identifier)
    catalog_of(request).forget_matches()

    return JSONResponse(entry.model_dump(mode="json"), status_code=201)


async def remove_from_portfolio(
    request: Request,
) -> Response:
    """`POST /api/local/portfolio/remove` `{"identifier", "force"}`: stop authorizing one here."""

    body = await body_of(request)
    identifier = text_field(body, "identifier")
    force = body.get("force", False)

    if not isinstance(force, bool):
        raise api.InvalidArgumentError("force must be true or false.")

    removal = await run_in_threadpool(lambda: portfolio_of(request).remove(identifier, force=force))
    catalog_of(request).forget_matches()

    return JSONResponse(removal.model_dump(mode="json"))


def policy_answer(
    body: dict[str, object],
    name: str,
) -> api.PolicyAnswer:
    """Return one answer of a declared policy, yes, no or unknown, or refuse it by name."""

    value = body.get(name)

    if isinstance(value, str):
        try:
            return api.PolicyAnswer(value)
        except ValueError:
            pass

    raise api.InvalidArgumentError(f"{name} must be yes, no or unknown, not {value!r}.")


async def declare_policy(
    request: Request,
) -> Response:
    """`POST /api/local/portfolio/policy` `{"identifier", "retains_data", "trains_on_data"}`.

    It declares what one authorized model's provider does with data, each
    answer yes, no or unknown, as `azathoth model policy` does, and answers
    with the model, saying who declared it and when (ADR 0011).
    """

    body = await body_of(request)
    unknown = sorted(name for name in body if name not in POLICY_FIELDS)

    if unknown:
        raise api.InvalidArgumentError(
            f"A policy takes identifier, retains_data and trains_on_data, not {', '.join(unknown)}."
        )

    identifier = text_field(body, "identifier")
    policy = api.DataPolicy(
        retains_data=policy_answer(body, "retains_data"),
        trains_on_data=policy_answer(body, "trains_on_data"),
    )
    entry = await run_in_threadpool(portfolio_of(request).set_data_policy, identifier, policy)
    catalog_of(request).forget_matches()

    return JSONResponse(entry.model_dump(mode="json"))


async def match_models(
    request: Request,
) -> Response:
    """`POST /api/models/matching` `{"requirements", "sensitivity"?}`: the models that meet them.

    The local portfolio's models, in the order a run tries them, by
    Azathoth's own rules; with `sensitivity`, only those that may receive
    input so labelled (ADR 0011).
    """

    body = await body_of(request)
    requirements = body.get("requirements")

    if set(body) - {"sensitivity"} != {"requirements"} or not isinstance(requirements, dict):
        raise api.InvalidArgumentError(REQUIREMENTS_MESSAGE)

    asked = {str(name): value for name, value in requirements.items()}
    sensitivity = sensitivity_of(body.get("sensitivity"))
    models = await run_in_threadpool(
        lambda: catalog_of(request).matching(asked, sensitivity=sensitivity)
    )

    return JSONResponse({"items": [model.model_dump(mode="json") for model in models]})


def model_in_use(
    request: Request,
    error: Exception,
) -> Response:
    """Answer a removal Azathoth refused with the workflows and steps that use the model."""

    assert isinstance(error, api.ModelInUseError)

    return JSONResponse(
        {
            "error": {
                "code": error.code,
                "message": str(error),
                "dependents": [dependent.model_dump(mode="json") for dependent in error.dependents],
            }
        },
        status_code=409,
    )


def catalog_routes() -> list[Route]:
    """Return the models and portfolio endpoints, below an instance's prefix (ADR 0009)."""

    return [
        Route("/models", list_models, methods=["GET"]),
        Route("/models/matching", match_models, methods=["POST"]),
        Route("/models/{identifier:path}", get_model, methods=["GET"]),
        Route("/providers", list_providers, methods=["GET"]),
        Route("/local/portfolio", list_portfolio, methods=["GET"]),
        Route("/local/portfolio", add_to_portfolio, methods=["POST"]),
        Route("/local/portfolio/remove", remove_from_portfolio, methods=["POST"]),
        Route("/local/portfolio/policy", declare_policy, methods=["POST"]),
    ]


__all__ = [
    "BODY_MESSAGE",
    "CATALOG_SECONDS",
    "REQUIREMENTS_MESSAGE",
    "MAX_BODY_BYTES",
    "POLICY_FIELDS",
    "Catalog",
    "ModelSource",
    "PortfolioSource",
    "body_of",
    "catalog_routes",
    "list_providers",
    "model_in_use",
    "provider_names",
]
