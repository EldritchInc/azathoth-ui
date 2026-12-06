# ADR 0022: Where a Step's Child Workflows Run

## Status

Accepted

## Context

Azathoth's composition tools, `run_workflow`, `loop_workflow` and
`map_workflow`, run each child workflow in its parent's process, or in a
process of its own. Each tool has an implementation on the `workflow`
runtime, which runs its children in process, and one on the `process`
runtime, which starts a process for each. A step that names no runtime runs
its children in process, and one that names `process` gives each child a
process of its own (its
[ADR 0159](https://github.com/EldritchInc/azathoth/blob/main/docs/adrs/0159-run-child-workflows-in-their-parents-process.md)).

A child in process starts at once and reaches every provider its parent
does, but shares its parent's interpreter: a child that brings it down
brings its parent and its siblings down too. A child in its own process is
kept apart, but starts slower and reaches only what its tool grants it.

The editor offered a step's runtime only as free text, "Any" when empty. A
person had to know the runtimes' names, and that leaving it empty now means
in process.

## Decision

- **A tool step whose tool offers both asks where its children run.** When
  the chosen tool version's document has an implementation on the
  `workflow` runtime and one on the `process` runtime, the step shows "Run
  each child in its own process" in place of the free-text runtime, with
  what each choice costs beneath it. Checked, the step names `process`;
  cleared, it names no runtime. A step that names `workflow` shows it
  cleared.
- **The choice is read from the tool, not from its name.** The editor reads
  the chosen version's document, the latest when the step names no version,
  as it reads any tool's. Any tool with both runtimes offers the choice, and
  no other does: a tool with one runtime, a tool the instance does not have,
  or one whose document cannot be read keeps the free-text runtime. Against
  an instance of Azathoth 1.7, whose tools have no `workflow`
  implementation, the editor looks as it did.
- **A call says when its children are kept apart.** Where the editor
  describes a step's call in words, in the step's details and on its node
  in the graph, a step that names `process` ends them "each in its own
  process". A step that names no runtime says nothing more: in process is
  Azathoth's default.

## Consequences

- A person chooses isolation with one checkbox, and the document says it
  exactly as Azathoth reads it: `"runtime": "process"`, or no runtime.
- Each choice is one edit, which undo takes back.
- A step written before 1.8, naming no runtime, shows the box cleared, as
  Azathoth now runs it.
- The editor asks for one tool version's document per tool step it shows,
  each kept and shared as every query is.

## Alternatives Considered

### Recognising the composition tools by name

The editor would offer the choice for three names. A tool of anyone's that
runs its children both ways would not get it, and a tool of those names
without the in-process implementation, on Azathoth 1.7, would offer a
choice that does nothing.

### A choice of runtime from a list

A list of every runtime a tool has would serve any tool, but asks a person
to know what `workflow` and `process` mean. The question a person has is
whether each child is kept apart.
