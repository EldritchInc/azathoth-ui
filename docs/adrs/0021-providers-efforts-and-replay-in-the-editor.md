# ADR 0021: Providers, Efforts and Replay in the Editor

## Status

Accepted

## Context

Azathoth 1.7 reaches eleven model providers, not two: OpenRouter, Bedrock,
Vercel's AI Gateway, servers a person runs themselves, Ollama, Anthropic,
OpenAI, Google, Mistral, xAI and NanoGPT. Each is turned on by the
environment Azathoth runs in, and `providers.list` says which are on, the
variables each reads, and its guide, never what a variable holds (its ADR
0154).

A model may take an effort, `minimal`, `low`, `medium` or `high`, and each
effort it takes is a variant of it, `<provider>/<model>@<effort>`. A step
may always use a model at one effort, `"effort"` beside its provider and
model, or ask by its needs for efforts, `"efforts": [...]`, and run on each
matching model at those it takes (its ADR 0152).

A step that asks a model may replay: keep some of its model's recorded
answers, `"replay": {"slots", "scope"}`, and give one again instead of
asking, some of the time. A configured run may be told to replay as its
steps say, `slots`; to give every step that asks a model the latest answer
found, `latest`; or to ask every model, `off`. A replayed step's metrics
name the run and step its answer came from, `replayed_from`, and its cost is
nothing. `runs.replays` says, for each step of a workflow, how its answers
came, what they spent and saved, and how often its model agreed with itself
(its ADR 0153).

The editor could show none of this. It named only OpenRouter and Bedrock,
offered a model only as itself, and could set efforts and replay only in a
step's JSON.

## Decision

- **The editor needs Azathoth 1.7.** Until 1.7.0 is released it builds on
  its latest pre-release, now 1.7.0b2, which `make install`, CI and the
  release workflow name, since pip takes a pre-release only when one is
  named.
- **The server says which providers the instance reaches.** `GET
  {instance}/providers` is `providers.list`, as it stands: every provider
  in Azathoth's order, whether it is on, the variables it reads and its
  guide. `GET /api/editor` names the providers the editor's instance
  reaches, all eleven as they are turned on.
- **A model is offered at each effort it takes.** The Models page and a
  model's page name its efforts. "Always use" offers each model, and under
  it each of its variants, "Acme Large, low effort"; choosing a variant sets
  the step's `effort`, and choosing the model alone sets none. A step that
  always uses a model at an effort that model does not take says it can't
  run on it.
- **A step chosen by its needs may ask for efforts.** Its needs have an
  Efforts group, Minimal, Low, Medium and High. With any checked, the step
  lists the variants it could run on: each matching model at each effort
  asked that it takes, and no model that takes none. "Or always use one of
  them" offers only those. With none checked, `efforts` is left out.
  Azathoth's matching names those variants, as candidate generation finds
  them (its [ADR 0155](https://github.com/EldritchInc/azathoth/blob/main/docs/adrs/0155-matching-variants-summing-replay-and-resuming-its-mode.md)),
  and the editor lists what it names, reading each as its model at its
  effort.
- **A step that asks a model has a Replay section.** Turned on, it keeps 9
  answers of its model's, scope `model`; it keeps from 0 to 999, and its
  model's answers or only its own. It says how often the step replays, "9
  times in 10", once it holds as many as it keeps. Turned off, `replay` is
  left out, so the step serializes as before. A tool step has no Replay
  section: a tool may send, write or delete.
- **A run is told how it replays.** The run page offers "As its steps say",
  the default, "Latest answers" and "Ask every model". Starting a live run
  takes `replay`, `slots`, `latest` or `off`, and the web app sends nothing
  for `slots`; any other value is refused before Azathoth is asked.
  Invoking takes no replay mode: production replays only as its steps say.
- **A replayed step says where its answer came from.** Its details read
  "Replayed from run 2b7e0c4d, step 6a1d1f0e, at no cost: its model wasn't
  asked", linked to that run opened on that step, and its cost "$0,
  replayed".
- **A workflow has a Replays tab.** `GET {instance}/workflows/{id}/replays`
  is `runs.replays`. The tab totals the runs read, what was spent and what
  was saved, then gives each step its replay setting, its answers asked and
  replayed, what they spent and saved, unpriced ones counted apart, and how
  often its model agreed with itself, as `azathoth workflow replays` says
  them. It never shows an answer.
- **The rail has a Setup page.** It says how the instance acting is set up
  to run models, a remote's read from it:
  - every provider, whether it is on, the variables it reads and its guide;
  - the models served from a person's own hardware, `local/...` and
    `ollama/...`, each with its efforts, its prices and whether the
    portfolio holds it, or how to turn them on;
  - what replay did in each workflow whose steps asked a model, from `GET
    {instance}/replays`, which is Azathoth's `runs.replay_summary` (its
    ADR 0155): every kept run read once, unpriced answers counted apart,
    and the totals. Each workflow links to its Replays tab.

## Consequences

- A person sees which providers are on, and what to set for the rest,
  without leaving the editor, and never sees what a variable holds.
- Efforts and replay are set in a step's form, each one edit undo takes
  back, and appear in the document exactly as Azathoth reads them.
- A person editing a workflow's last step re-runs it with "Latest answers",
  and only that step asks its model.
- The Setup page asks Azathoth one call for what replay did, and Azathoth
  reads every kept run once, so it stays quick on a large remote.
- What the editor says a step would run on is what Azathoth's candidate
  generation tries; the two cannot drift apart.
- Remotes are served the three new endpoints as every other, so every page
  works on a remote too (ADR 0016).

## Alternatives Considered

### A Providers page and a Replays page of their own

Each would have been a short page. Setup gathers what a person sets up
once to run models, and the per-workflow detail stays on the workflow.

### Working the variants out in the editor

Azathoth 1.7.0b1's `models.matching` returned models, so the editor first
worked the variants out from each model's efforts. Every client would have
repeated that, and could get it wrong as Azathoth's rule changes. Azathoth
1.7.0b2 names the variants, and the editor reads them.

### Summing replay in the editor

The Setup page first asked for one workflow's report after another, each
reading that workflow's runs, and left out workflows no longer configured.
Azathoth's `runs.replay_summary` reads every run once and includes them.

### Offering replay on every step

A tool step that replayed would skip what the tool does: a message unsent,
a file unwritten. Azathoth refuses a tool step that names `replay`, and the
editor never offers it.
