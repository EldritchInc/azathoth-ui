# ADR 0018: Choosing a Step's Model

## Status

Accepted

## Context

A prompt step's specification says how its model is chosen, in its
`model_selection`, one of two ways Azathoth knows:

- by what the step needs, `{"requirements": {...}}`, from which Azathoth
  chooses a model of the instance's portfolio when the step runs; or
- one exact model, `{"provider": "...", "model": "..."}`, which the step
  always runs on.

The editor edited a step's needs and said which models of the local
portfolio meet them, but could only show a step that always runs on one
model. Making a step do so, or making it choose by its needs again, meant
editing the step's JSON, or exporting the workflow and editing the file,
as the core's getting-started guide does with an optimizer's winner.

## Decision

- **A step choosing by its needs can be made to always use one of the
  models that meet them.** Under the models of the local portfolio that
  meet its needs, "Or always use one of them" lists every one of them, not
  only those named; choosing one replaces the step's needs with that
  model, by its provider and model as Azathoth names them.
- **A step that always uses one model can be changed to another.** "Always
  use" lists the models of the local portfolio, with the one the step runs
  on now first when the portfolio does not hold it, as a step that always
  runs on one model need not be in it.
- **A step that always uses one model can choose by its needs again.**
  "Choose by needs instead" gives it the needs a new step has: text in,
  text out, nothing more. The needs it had before are not kept: the
  document holds only one way of choosing.
- Each is one edit of the document, so undo takes it back, as every change
  the form makes is.
- Only models of the local portfolio are offered. A model the instance has
  not been allowed to use is approved on its model page first, as it is
  for a step choosing by its needs.

## Consequences

- A step's model is chosen without its JSON, and an optimizer's winner can
  be made what a step always runs on from the editor.
- A step made to always use one model no longer follows the portfolio:
  when that model is retired, the step must be changed, as it must had its
  JSON been edited.
- Going back to choosing by needs starts from a new step's needs, so needs
  that were set by hand are set again.

## Alternatives Considered

### Keeping the needs a step had while it uses one model

The editor could keep a step's needs aside while it uses one model, and
give them back. They would live only in the editor, not in the document
Azathoth reads, and a draft opened elsewhere, or a revision saved and
opened again, would lose them.

### Offering every model the providers serve

A step that always uses one model need not choose from the portfolio, so
the editor could offer every model served. The portfolio is the
instance's list of models it may use; offering only those keeps the
choice where the rest of the editor makes it, and approving a model stays
a step of its own.
