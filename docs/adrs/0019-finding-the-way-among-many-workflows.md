# ADR 0019: Finding the Way Among Many Workflows

## Status

Accepted

## Context

A workflow that maps, loops over or runs another names it with the
standard tools `map_workflow`, `loop_workflow` and `run_workflow`, by its
ID, inside the step's settings: `{"workflow_id": "...", "max_items": 10}`.
Each such child is a workflow of its own, so an instance that composes
small workflows into larger ones soon holds many: one early user's two
ideas, with a copy of several of them for each model tried, came to 164.

The Workflows page listed every one alike. Nothing said which workflows
the others call, or which are where a person starts, and the only place a
child was named was a constant in its caller's step.

Azathoth does not record which workflow calls which: a child is named in
a tool's input, which only the tool reads.

## Decision

- **The editor reads which workflows call which from their documents.**
  `GET {instance}/workflow-links` answers each workflow that calls others,
  at its latest revision, with the workflows its steps name: every string
  anywhere in a step that is the ID of a workflow the instance holds, each
  once, in the order the step names it, never the workflow itself.
  Workflows that call none are left out.
- **It reads what any step names, not only the standard tools' settings,**
  so a tool of a person's own that takes a workflow's ID is read the same
  way, and a change to the standard tools' settings changes nothing here.
- **The Workflows page says who calls what.** When any workflow calls
  another, the list gains Calls and Called by columns, each naming the
  workflows, linked to their pages, three at most before counting the rest.
- **It starts from the workflows nothing else calls.** "Only workflows
  nothing else calls" is on when the page opens; turned off, every
  workflow is listed. Typing a filter lists every workflow it matches,
  called or not, so a child is always found by its name.
- When no workflow calls another, the page is as it was.

## Consequences

- The workflows a person starts from are the list, and each child is a
  link away from every workflow that calls it.
- Asking which workflows call which reads every workflow's latest
  revision, once for each time the page is opened: on a remote, one request
  for each workflow.
- An ID written into a step for another reason, such as in a prompt's
  text, counts as a call. A workflow's ID in its own steps never does.

## Alternatives Considered

### Reading only the standard tools' settings

Reading `settings.workflow_id` of `map_workflow`, `loop_workflow` and
`run_workflow` alone would never mistake an ID in a prompt for a call. It
would also miss a person's own tool that runs a workflow, and break with
the tools' settings. A workflow ID in a prompt is rare, and the link it
makes is shown, not acted on.

### Asking Azathoth

Which workflow calls which belongs in Azathoth, beside where a model or a
tool is used. Until Azathoth says it, the editor reads it from the
documents it already shows.
