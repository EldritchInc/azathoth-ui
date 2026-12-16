# ADR 0023: Steps That Run on Models of Their Own

## Status

Accepted

## Context

A step of an Azathoth workflow may name, in `distinct_from`, the steps whose
model it must never run on, so a check never runs on the model whose work it
checks. It holds both ways, whichever step names the other, and the same
model at another effort is the same model, while the same model from
another provider is another. A workflow that cannot keep it is refused at
import, saying which steps and which model. A step that ran on a model
other than its first names the models it passed over, `passed_over` (its
[ADR 0171](https://github.com/EldritchInc/azathoth/blob/main/docs/adrs/0171-let-a-step-run-on-a-model-other-than-the-ones-it-checks.md)).

The editor could set none of this but in a step's JSON, showed none of it,
and said a refusal of two steps on one model by their ids, on the workflow
rather than on either step.

## Decision

- **A step that asks a model chooses the steps it runs on a model other
  than.** Its form has a "Run on a model other than" section: the
  workflow's other steps that ask a model, each by its name, checked when
  the step names it. A step that names this one shows checked and locked,
  "it names this step", since it holds both ways and is changed on the step
  that names it. Checking none leaves no `distinct_from`, so the step
  serializes as before. A tool step asks no model, and has no such section.
- **Removing a step forgets it.** No step names a step that was removed.
- **Azathoth judges, and the editor says it by name.** The editor checks
  nothing of its own (ADR 0007). A problem that names a step by its id
  names it by its title, "Workflow step “Check” must run on a model other
  than step “Summarize”'s", and a problem about the whole workflow that
  names a step is shown on the first step it names.
- **The editor shows it both ways.** A step's card and its details in the
  graph say "On a model other than" each step it must differ from, whichever
  named the other, and the details move to each. The Production tab ends
  each prompt step's models with them, as the revision in production names
  them.
- **A run says what a step passed over.** A step's run, kept or tried
  alone, says "Passed over" each model a step it must not share a model
  with took first. An instance before Azathoth 1.8 says nothing of it, and
  the editor shows nothing.

## Consequences

- A person keeps a check off the model it checks with one checkbox, and
  the document says it as Azathoth reads it.
- Each choice is one edit, which undo takes back.
- Against an instance of Azathoth 1.7, a workflow naming `distinct_from` is
  refused when it is imported, saying so; the editor needs Azathoth 1.8 for
  it, as its 1.8 release will require.
- A live run says nothing of models passed over until it is kept: its
  events do not carry them.
- The graph draws no line between steps that must differ: its edges are the
  order steps run in, and this is not one. Their cards and details say it.

## Alternatives Considered

### Checking in the editor before Azathoth does

The editor could refuse two steps on one fixed model as it is chosen. But it
would judge what Azathoth judges, and say it differently when either
changes.

### A dotted line between steps that must differ

It shows the relation at a glance. But the graph lays its steps out by the
order they run in, and a line that is no order either bends that layout or
cuts across it.
