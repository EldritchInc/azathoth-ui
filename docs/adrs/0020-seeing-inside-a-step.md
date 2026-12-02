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
meant opening another workflow.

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

## Consequences

- A workflow of many steps that run others reads as what each step does,
  and which workflow it runs, without opening any.
- A tool step whose message says what it is doing as it runs, "Counting
  words", is titled by it in the graph, the outline and the compact list.
- Each workflow a graph's steps run is read once from the instance, when the
  graph is drawn, as the step's details already read it.

## Alternatives Considered

### Naming tool steps in the editor

The editor could keep a name for each tool step of its own. Azathoth would
not keep it, so a workflow would read differently in the editor than
everywhere else, and a name kept apart from the document is lost with it.
The message is the document's own word for what a step is doing.

### Showing the settings in full on the node

A node is 216 points wide. Settings in full do not fit, and a workflow's ID
says nothing to a person; its name does.
