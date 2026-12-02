# ADR 0020: Seeing Inside a Step

## Status

Accepted

## Context

ADR 0019 named the workflow a step runs in the step's details. Its node
still said only `map_workflow`, the tool, as did every other step that runs
a workflow, and the compact list said `map_workflow map_workflow 1.0.0`
once for each. The workflow it runs showed on the node only as a constant,
`settings = {"workflow_id": ...`, cut off after a few characters.

A tool step has no name or description of its own: Azathoth gives only a
prompt step metadata. What a person writes to say what a tool step is for
goes in its message, what it says as it runs, such as "Counting words".

One early user, composing a workflow from many that map others, found it
opaque: to learn what any step did meant opening it, and each step it ran
meant opening another workflow. Opened, a step's details ran off their
panel's side: a constant was one line of JSON that nothing could wrap.

## Decision

- **A step is called by what it does.** Its title is its name, or else the
  first line of its description, or else the first line of its message, or
  else its tool's name. Its tool is named beside the title on its node,
  "Tool · map_workflow", where the title is something else; a step still
  called by its tool names its runtime there, as before.
- **A long title's middle gives way, not its end.** A node shows 26
  characters of a title at most, keeping its start and its end, as
  `D1: Cheap Tri…r signatures`, since names that differ often differ at
  their ends. The whole title shows on hover and in the step's details.
- **A step that runs a workflow names it on its node.** The constant naming
  it is replaced by a tag saying how and what: "Maps count one", "Loops ...",
  "Runs ...", by `map_workflow`, `loop_workflow` and any other tool, with
  the step's settings in words on hover. The name is read from the
  instance; until it is, or where the instance does not hold that workflow,
  the tag shows its ID.
- **The compact list says it too.** Each line names the step, its tool, and
  each workflow it runs: "map_workflow 1.0.0 · maps count one".
- **A step's details never run off their panel.** The panel beside the graph
  is 24 rem wide, scrolls down and never across, and breaks any value too
  long for a line wherever it must.
- **A constant shows whole when it is short, and in short when it is not.**
  Its name is beside a value of 40 characters at most, else that much of it,
  its middle given way, unfolding to the whole of it, JSON indented.
- **The settings naming a workflow are told, not shown.** They are said in
  words under "Runs the workflow", and not again among the constants; the
  settings whole unfold beneath, as "Its settings, whole".
- **A step's node can be larger than the rest, and the graph makes room.**
  Its column is wider and its row taller by as much as it is larger, so the
  columns after it and the rows around it move clear of it, and the edges
  passing its column keep to their lanes. The order of every column, and so
  every crossing, is what it would be were it not larger. The canvas grows
  as tall, zooms out as far, and opens on as many columns as the larger
  graph needs.
- **A step that runs a workflow opens in place.** "Open" on its node makes
  it 640 by 400 points and draws inside it the workflow it runs, read from
  the instance: its input, its steps named and its edges, small enough to
  fit, read-only. Zooming in reads it as the graph itself is read. "Close"
  makes it a step again. A step that runs more than one workflow opens on
  the first; its details name the rest.
- **Steps inside open in turn, three workflows deep.** A step drawn inside
  that runs a workflow opens the same way, to a depth of three workflows
  below the canvas's own; at the third, its steps name what they run but do
  not open.
- **A workflow already open on the way is never opened again.** A step that
  runs its own workflow, or one open above it, says "Runs a workflow
  already open above, so it opens no further."
- Which steps are open lasts while the graph is shown; opening one never
  chooses it, and choosing one never opens it.

## Consequences

- A workflow of many steps that run others reads as what each step does,
  and which workflow it runs, without opening any.
- A tool step whose message says what it is doing as it runs, "Counting
  words", is titled by it in the graph, the outline and the compact list.
- Each workflow a graph's steps run is read once from the instance, when the
  graph is drawn, as the step's details already read it.
- The details beside the graph cover 408 points of it, not 344, and a step
  opened on the graph is placed clear of them.
- What a workflow does can be read down three levels of the workflows it
  runs without leaving its graph, each level read from the instance when it
  is opened. Steps drawn inside have no details of their own; a person
  follows the workflow's link from the step's details to see one whole.

## Alternatives Considered

### Naming tool steps in the editor

The editor could keep a name for each tool step of its own. Azathoth would
not keep it, so a workflow would read differently in the editor than
everywhere else, and a name kept apart from the document is lost with it.
The message is the document's own word for what a step is doing.

### A map of every workflow at once

A canvas that holds every workflow, zooming from all of them to one step,
answers more than how one workflow runs others. It is a larger piece of
work, and better once Azathoth 1.8 gives it more to show; opening a step in
place answers what is inside it now.

### Showing the settings in full on the node

A node is 216 points wide. Settings in full do not fit, and a workflow's ID
says nothing to a person; its name does.
