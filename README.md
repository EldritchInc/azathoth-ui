# Azathoth UI

A local editor for [Azathoth](https://github.com/EldritchInc/azathoth)
workflows, served on your own computer and opened in your browser.

The editor keeps an Azathoth instance of its own, and drives it only through
Azathoth's public service API, `azathoth.api`, and needs Azathoth 1.7.

## Installing it

Install it into a venv of its own, as
[Installing Azathoth](https://github.com/EldritchInc/azathoth/blob/main/docs/install.md)
shows for Azathoth, with Python 3.11 or newer:

```bash
python -m pip install azathoth-ui
```

pip brings Azathoth 1.7 with it, from PyPI. It brings Azathoth's support for
tools that MCP servers serve too, so the editor makes and calls them with
nothing more to install.

Or run it with [uv](https://docs.astral.sh/uv/), installing nothing first:

```bash
uvx azathoth-ui
```

uv keeps the editor and Azathoth in an environment of its own, and runs the
latest release each time.

## Running it

```bash
azathoth-ui
```

The command creates the editor's own Azathoth instance the first time,
serves the editor on `127.0.0.1`, and opens it in your browser. It prints the
address it opened, with a key for this launch; only a browser that has opened
that address can use the editor. Press Ctrl+C to stop it.

- `--database` edits another Azathoth database, an SQLite file or a
  PostgreSQL URL. `AZATHOTH_DATABASE` does the same.
- `--port` listens on one port rather than any free one.
- `--no-browser` prints the address without opening it.

Providers are configured as they are for Azathoth's own command line, through
the environment: set `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`,
`OPENAI_API_KEY`, `AZATHOTH_OLLAMA=1` or any other provider's variables
before launching it. The Setup page, in the rail, names every provider,
whether it is on and the variables it reads. The Models page then lists what
they serve, and keeps the editor's local portfolio, the models its workflows may
use; a shared server keeps its own
([ADR 0006](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0006-local-models-and-the-portfolio.md)).
A workflow's Run button runs it on text, JSON or a file, a PDF, an image or
text, and shows the run as it goes: each step lit on the graph as it starts
and ends, every event in words, and how it ended. A run goes on if you leave
its page, and the editor's rail points to the runs still running. Every run
is kept and listed on its workflow's page, with what each step did. While
you edit, the editor asks Azathoth what it would refuse and whether the
workflow could run here, and a step's details try that one step alone, on
the values you give its inputs, keeping nothing
([ADR 0007](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0007-running-and-watching-workflows.md)).
The Remotes page names the shared instances your workflows ship to, each
with the environment variable its token is read from; set it before
launching the editor, which never sees the token itself. A remote's page
says where everything stands there, and pulls what it holds that you lack.
Ship, on every workflow, tool and benchmark, pushes it to a remote after
saying where it stands, and reports Azathoth's warnings of what would stop
it running there
([ADR 0008](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0008-shipping-to-a-remote.md)).
The rail always says which instance you are acting on, in its colour: your
own local one, or a remote, each with a colour drawn from its name, the same
on every computer. Its switcher lists your instance and every remote you
name, and every button that changes something names what it would do, so a
remote that may refuse it can disable it and say why
([ADR 0009](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0009-one-editor-any-instance.md)).
A workflow's page has three tabs: its revisions, its runs, and its
production. The Production tab says what production runs now, on which
models, and who put it there; lists every production revision, with "Roll
back to this" on each earlier one; and lists the workflow's invocations,
each with its outcome, its caller and its label. Promoting and rolling back
each ask first, naming the instance they change. Invoke runs the workflow
through production as a live run, with an idempotency key if you name one,
and every invocation has a page of its own, where one left incomplete can
be resumed
([ADR 0010](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0010-production-in-the-editor.md)).
Run, Invoke and a step's trial label what they are given public, internal
or restricted, and every run, invocation, benchmark and case shows its
label. A restricted run needs models declared to neither retain nor train
on data; when none of a step's models is, the run page says which ones
could be, and a model's page declares its policy, saying who declared it
and when. Restricted data stays hidden until you choose to show it, every
time a page is opened
([ADR 0011](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0011-sensitivity-and-model-policy-in-the-editor.md)).
The Judges page keeps the models that judge a benchmark's semantic cases,
in the order they are tried. A run's page records your judgment of it,
good or bad, with why and what it should have produced, and shows what its
steps cited and the runs they started. A run that stopped part way, from a
crash or a closed editor, is listed on its workflow's Runs tab, and Resume
finishes it from where it stopped
([ADR 0012](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0012-judges-and-a-runs-evidence-in-the-editor.md)).
A benchmark's page lists its cases and adds them from text, JSON or a
file, and a run judged bad becomes a case from its own page, expecting its
correction. Each case's page edits or removes it. Run and Compare run one
workflow against a benchmark, or score several against latency and cost
targets, showing each case as it finishes; Cancel stops between cases.
Every run and comparison is kept on the benchmark's Executions tab, its
workflows ranked and each case's result linked to its run
([ADR 0012](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0012-judges-and-a-runs-evidence-in-the-editor.md)).
Optimize, on a workflow's page, scores candidate models for its steps
against a benchmark and latency and cost targets, generation by
generation, showing each candidate's score as it finishes; Cancel stops
between candidates. Each generation is kept on the workflow's Experiments
tab. An experiment's page ranks its candidates, compares the winner with
what production runs, step by step and case by case, says what it saves
per run and projects that over production's last 30 days, labelled as a
projection, and promotes the winner once you confirm, if it can still be
promoted
([ADR 0013](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0013-optimization-in-the-editor.md)).
Spend, in the rail, shows what the instance spent on models, by day, week
or month in your browser's time zone or another, and by workflow, model,
provider or source: billed dollars, what a provider charged, and estimated
ones, what Azathoth priced, always apart, with calls that had no price
counted and never taken as free. Download CSV takes the report to a
spreadsheet. Each workflow has a Spend tab, and each model's page says what
was spent on it. Where a team's policy does not let you read spend, it is
not shown at all
([ADR 0014](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0014-spend-in-the-editor.md)).
A tool's page names every version of the tool. Download, on every
workflow, tool and benchmark, saves a revision exactly as `azathoth …
export` prints it, so importing it again changes nothing, and Compare,
beside a revision's list, shows what changed since the revision before it:
each value added, removed or changed, by where it is in the document, with
a restricted case's values withheld where they may not be read. A model's
page and a tool's page say where it is used: the workflows that name it,
the production that runs it, and the runs that used it. Goals, in the
rail, keeps the goals strategies are measured against, and imports goal
documents. From an MCP server, on the Tools page, asks a server for one of
its tools and shows the document Azathoth makes of it, to read before you
import it
([ADR 0015](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0015-the-catalog-in-the-editor.md)).
Every page works on a remote too. The switcher opens a remote on its
overview, at `/remotes/<name>`, which says where its data is kept, the
edition it runs and how its jobs stand, above where everything either side
holds stands; every page below it, such as `/remotes/<name>/workflows`, is
that remote's. Each request reaches the remote with the token its variable
holds then, and nothing the remote sends is kept. A button there asks the
remote's policy first, and says why when you may not, and every command
shown ends with `--remote <name>`
([ADR 0016](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0016-working-on-a-remote.md)).
A remote behind single sign-on can be named, from a terminal, with the
command that prints its token, such as
`azathoth remote add team <URL> --token-command "gcloud auth print-identity-token"`;
the editor then reaches it as Azathoth does, running that command when it
needs a fresh token, and the Remotes page shows the command instead of a
variable
([ADR 0017](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0017-a-remotes-token-from-its-command.md)).
A workflow's graph calls each step by what it does: its name, its
description, or the message it gives as it runs, with its tool beside it.
A step that runs another workflow, as `map_workflow` does, names that
workflow on its node, "Maps count one", and Open draws that workflow inside
the step, read-only, its own steps opening in turn three workflows deep. A
step's details never run off their panel: a long constant shows in short
and unfolds to the whole of it
([ADR 0020](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0020-seeing-inside-a-step.md)).
A step whose tool can run its children in its own process or each in a
process of its own, as Azathoth 1.8's `run_workflow`, `loop_workflow` and
`map_workflow` can, asks "Run each child in its own process". Cleared, the
default, the step names no runtime and its children run in process, quick
to start and reaching every provider; checked, it names `process`, and
each child is kept apart, so one that fails badly can't take the workflow
down with it. A step that keeps them apart says so after its call's
settings, "each in its own process"
([ADR 0022](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0022-where-a-steps-child-workflows-run.md)).
A step that asks a model can be kept off the models of others, as a check
should be kept off the model whose work it checks: under "Run on a model
other than", check the steps it must never share a model with. It holds
both ways, so a step that names this one shows checked and locked, "it
names this step", and the same model at another effort is the same model.
Its card and details say "On a model other than" those steps, the
Production tab names them beside its models, and a step that ran on a
model other than its first says which it "Passed over"
([ADR 0023](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0023-steps-that-run-on-models-of-their-own.md)).
Setup names every provider Azathoth knows, whether it is on, the variables
it reads, never what they hold, and its guide; it lists the models served
from your own hardware, `local/...` and `ollama/...`, with their efforts and
prices, and says what replaying answers saved in each workflow. A model may
take an effort: "Always use" offers it at each, as "Acme Large, low effort",
and a step chosen by its needs may ask for efforts and run on each matching
model at those it takes. A step that asks a model may replay its model's
recorded answers, keeping from 0 to 999 of them. Run replays as its steps
say, or gives every step the latest answer found, so editing a workflow's
last step re-runs only it, or asks every model. A replayed step names the
run its answer came from, at no cost, and a workflow's Replays tab says how
each step's answers came, what they spent and saved, and how often its
model agreed with itself
([ADR 0021](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0021-providers-efforts-and-replay-in-the-editor.md)).
[ADR 0001](https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0001-local-server-security.md) explains how the server
keeps other sites and other users out.

## Development

The editor is built against released Azathoth from PyPI: `make install`
takes the release `pyproject.toml` requires, and never Azathoth's own
checkout.

The web app needs Node `^20.19.0 || >=22.12.0`, and npm.

```bash
python -m venv .venv
source .venv/bin/activate
make install
make install-web
make build-web
make check
```

`make build-web` builds the web app into the package, where `azathoth-ui`
serves it. `make check` lints, type-checks and tests both halves: the Python
package, and the web app with ESLint, Prettier, TypeScript and Vitest. It
never runs Azathoth's own test suite.

`make wheel` builds the web app, then the wheel with it, into `dist/`.
Building a wheel refuses until the web app is built.

To work on the web app with hot reloading, start the server on a fixed port,
open the address it prints once, then start Vite and open
<http://127.0.0.1:5173>:

```bash
azathoth-ui --port 8765 --no-browser
cd web && npm run dev
```

## License

MIT. See [LICENSE](https://github.com/EldritchInc/azathoth-ui/blob/main/LICENSE).
