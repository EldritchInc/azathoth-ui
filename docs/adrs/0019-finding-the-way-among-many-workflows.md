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
child was named was a constant in its caller's step. Nor did anything say
which workflows were the same steps on other models: comparing models
meant copying a workflow for each, and each copy was one more row.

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
- **Workflows with the same steps are variants, listed once.** Two
  workflows are variants when their steps are the same but for the models
  they always use, the ids of their steps and prompts, their prompts'
  versions and what their steps say as they run; a step is known by its
  place, so the ids that wire steps together do not tell them apart. Their
  names, descriptions and versions are not compared. The same answer gives
  each group of two or more, ordered by name, with the models each always
  uses.
- The page lists a group once, at the first of it it would list, saying
  under each variant's name the models it always uses, and on the first how
  many more have the same steps, with a button that shows them under it or
  hides them again. Typing a filter lists every workflow it matches, each
  on its own row.
- When no workflow calls another and none has variants, the page is as it
  was.
- **A step that runs a workflow says which, and how.** Its details name
  each workflow it is given as a `workflow_id` in a constant, as the
  standard tools' settings give it, linked to that workflow's page, with its
  steps listed, eight at most before counting the rest, and the step's
  settings in words: "up to 10 items, 6 at a time, 60 s each, 90 s in all".
  A workflow the instance does not hold is named by its ID, saying so.
- **The graph zooms out as far as a workflow needs.** It zooms out to a
  fifth as a rule, and further when that is not enough to see the whole
  graph on the canvas, so Fit View shows any workflow whole: a chain of 34
  steps is some 12,000 points wide. It still opens at the workflow's
  start, at a zoom its steps can be read at.
- **Steps can be listed one to a line.** Beside the graph and the outline,
  "Compact" lists every step in its layers' order, one line each, its name
  and what it is, opening to its details when chosen; it is remembered as
  the other two are.

## Consequences

- The workflows a person starts from are the list, and each child is a
  link away from every workflow that calls it. Copies made to try other
  models take one row, which says which models they try.
- Asking which workflows call which reads every workflow's latest
  revision, once for each time the page is opened: on a remote, one request
  for each workflow.
- An ID written into a step for another reason, such as in a prompt's
  text, counts as a call. A workflow's ID in its own steps never does.

## Alternatives Considered

### Grouping workflows by their names

Copies are often named for their models, such as `explore-luna` and
`explore-sol`. Names are a person's, though, and a workflow named for a
model may do something else entirely; the steps say what a workflow does.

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
