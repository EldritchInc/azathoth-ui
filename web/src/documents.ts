/**
 * Readable views of the documents Azathoth keeps: a workflow's steps, a
 * tool's fields, implementations and tests, and a benchmark's cases.
 *
 * Documents arrive as JSON the editor did not write, from whatever version
 * of Azathoth made them, so every read here is defensive: anything missing
 * or unexpected is left out, never trusted, and the raw document is always
 * shown beside the view.
 */

import { isSensitivity, type Sensitivity } from "./api/types";
import { isIsolated } from "./isolation";

type Record_ = Readonly<Record<string, unknown>>;

function record(value: unknown): Record_ | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record_)
    : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function list(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function texts(value: unknown): string[] {
  return list(value).filter((item): item is string => typeof item === "string");
}

function wholeNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

const PREVIEW_LENGTH = 200;

/** Returns a value whole: text as it is, anything else as indented JSON. */
export function whole(value: unknown): string {
  return typeof value === "string"
    ? value
    : value === undefined
      ? "nothing"
      : JSON.stringify(value, null, 2);
}

/** Returns a value as a short line: text as it is, anything else as compact JSON. */
export function preview(value: unknown): string {
  const shown =
    typeof value === "string" ? value : value === undefined ? "nothing" : JSON.stringify(value);

  return shown.length > PREVIEW_LENGTH ? `${shown.slice(0, PREVIEW_LENGTH - 1)}…` : shown;
}

/**
 * Where a value a step reads comes from: the workflow's input, an output of
 * a named step, whatever the context holds under a name, or a constant, as
 * a short line and whole (ADR 0020).
 */
export type SourceView =
  | { readonly kind: "input"; readonly field: string }
  | { readonly kind: "step"; readonly step: string; readonly name: string | null }
  | { readonly kind: "context"; readonly name: string }
  | { readonly kind: "constant"; readonly value: string; readonly whole: string }
  | { readonly kind: "unknown" };

/** One input of a step, and where its value comes from, in words and as a source. */
export interface InputView {
  readonly name: string;
  readonly from: string;
  readonly source: SourceView;
}

/** One condition a step runs on: the value it tests, and the test, such as "is true". */
export interface ConditionView {
  readonly source: SourceView;
  readonly test: string;
}

/** One step of a workflow, as a person reads it. */
export interface StepView {
  readonly id: string;
  readonly title: string;
  readonly kind: "prompt" | "tool" | "unknown";
  readonly description: string | null;
  readonly message: string | null;
  readonly tool: string | null;
  readonly toolName: string | null;
  readonly runtime: string | null;
  readonly prompt: string | null;
  readonly answers: string | null;
  readonly needs: readonly string[];
  readonly dependsOn: readonly string[];
  readonly after: readonly string[];
  readonly inputs: readonly InputView[];
  readonly outputs: readonly string[];
  readonly conditions: readonly string[];
  readonly when: readonly ConditionView[];
  readonly attempts: number | null;
  readonly onFailure: string | null;
  readonly calls: readonly CallView[];
  /**
   * The steps whose model it must never run on, by id, in the workflow's
   * order: those it names and those naming it (Azathoth's ADR 0171).
   */
  readonly distinctFrom: readonly string[];
  /** Those steps by their titles, in the same order. */
  readonly distinctTitles: readonly string[];
}

/**
 * A workflow a step runs, the input whose constant names it, and what the
 * step's settings say of how, in words (ADRs 0019 and 0020).
 */
export interface CallView {
  readonly workflow: string;
  readonly input: string;
  readonly settings: readonly string[];
}

/** A workflow, as a person reads it: its ID, its steps, and the output that is its result. */
export interface WorkflowView {
  readonly id?: string | null;
  readonly steps: readonly StepView[];
  readonly result: string | null;
}

function joined(words: readonly string[]): string {
  return words.length <= 1
    ? (words[0] ?? "")
    : `${words.slice(0, -1).join(", ")} and ${words.at(-1) ?? ""}`;
}

function modelNeeds(specification: Record_): string[] {
  const requirements = record(record(specification.model_selection)?.requirements);

  if (requirements === null) {
    return [];
  }

  const needs = texts(requirements.required_capabilities);
  const reads = texts(requirements.required_input_modalities);
  const writes = texts(requirements.required_output_modalities);
  const context = wholeNumber(requirements.minimum_context_window_tokens);
  const output = wholeNumber(requirements.minimum_output_tokens);
  const inputPrice = wholeNumber(requirements.maximum_input_usd_per_million_tokens);
  const outputPrice = wholeNumber(requirements.maximum_output_usd_per_million_tokens);

  if (reads.length > 0 && reads.join() !== "text") {
    needs.push(`Reads ${joined(reads)}`);
  }
  if (writes.length > 0 && writes.join() !== "text") {
    needs.push(`Writes ${joined(writes)}`);
  }
  if (context !== null) {
    needs.push(`At least ${context.toLocaleString("en")} tokens of context`);
  }
  if (output !== null) {
    needs.push(`At least ${output.toLocaleString("en")} output tokens`);
  }
  if (inputPrice !== null) {
    needs.push(`Input at most $${String(inputPrice)} per million tokens`);
  }
  if (outputPrice !== null) {
    needs.push(`Output at most $${String(outputPrice)} per million tokens`);
  }
  if (requirements.require_known_pricing === true) {
    needs.push("Known pricing");
  }

  return needs;
}

const OPERATORS: Readonly<Record<string, string>> = {
  equal: "is",
  not_equal: "is not",
};

/** The standard tools' settings for a workflow they run, in words (ADR 0019). */
const SETTING_WORDS: readonly (readonly [string, (value: number) => string])[] = [
  ["max_items", (value) => `up to ${String(value)} ${value === 1 ? "item" : "items"}`],
  ["max_iterations", (value) => `up to ${String(value)} ${value === 1 ? "round" : "rounds"}`],
  ["max_concurrency", (value) => `${String(value)} at a time`],
  ["child_timeout_seconds", (value) => `${String(value)} s each`],
  ["budget_seconds", (value) => `${String(value)} s in all`],
];

/**
 * What the editor says of steps that must run on models of their own
 * (Azathoth's ADR 0171), wherever it shows them.
 */
export const DISTINCT_HINT =
  "Neither runs on the other's model, whichever names the other. The same model at another effort is the same model.";

/** What a step naming the process runtime says of where each child runs (ADR 0022). */
export const ISOLATED_WORDS = "each in its own process";

/**
 * Returns the workflows a step runs: each `workflow_id` in a constant it is
 * given, as `map_workflow`, `loop_workflow` and `run_workflow` name their
 * child, with the settings beside it in words. A step that names the process
 * runtime gives each child a process of its own, and says so last.
 */
function callsOf(step: Record_): CallView[] {
  const calls: CallView[] = [];
  const runtime = text(record(record(step.specification)?.requirement)?.runtime);
  const where = isIsolated(runtime) ? [ISOLATED_WORDS] : [];
  const visit = (input: string, value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach((item) => {
        visit(input, item);
      });
      return;
    }

    const fields = record(value);

    if (fields === null) {
      return;
    }

    const workflow = text(fields.workflow_id);

    if (workflow !== null && !calls.some((call) => call.workflow === workflow)) {
      calls.push({
        workflow,
        input,
        settings: [
          ...SETTING_WORDS.flatMap(([key, words]) => {
            const setting = wholeNumber(fields[key]);

            return setting === null ? [] : [words(setting)];
          }),
          ...where,
        ],
      });
    }
    Object.values(fields).forEach((field) => {
      visit(input, field);
    });
  };

  for (const input of list(step.inputs)) {
    const fields = record(input);
    const source = record(fields?.source);

    if (source !== null && "value" in source) {
      visit(text(fields?.name) ?? "unnamed", source.value);
    }
  }
  return calls;
}

/** How a standard tool runs the workflow it names, as a verb (ADR 0020). */
const CALL_VERBS: Readonly<Record<string, string>> = {
  map_workflow: "Maps",
  loop_workflow: "Loops",
  run_workflow: "Runs",
};

/** Returns how a step runs the workflows it names: "Maps", "Loops", or "Runs" for any other. */
export function callVerb(step: StepView): string {
  return (step.toolName === null ? undefined : CALL_VERBS[step.toolName]) ?? "Runs";
}

/**
 * Returns a text no longer than a length, its middle given way to an
 * ellipsis when it is longer, so both its start and its end still show
 * (ADR 0020).
 */
export function middleEllipsis(value: string, length: number): string {
  if (value.length <= length) {
    return value;
  }

  const kept = Math.max(length - 1, 0);
  const head = Math.ceil(kept / 2);

  return `${value.slice(0, head)}…${value.slice(value.length - (kept - head))}`;
}

function firstLine(value: string | null): string | null {
  return value === null ? null : text(value.trim().split("\n", 1)[0]?.trim());
}

/**
 * Returns what a step is called: its name, or else the first line of its
 * description, or else the first line of what it says as it runs, or else
 * its tool's name (ADR 0020). A tool step has no name or description of its
 * own, so its message is what says what it is for.
 */
function stepTitle(step: Record_): string {
  const specification = record(step.specification);
  const metadata = record(specification?.metadata);

  return (
    text(metadata?.name) ??
    firstLine(text(metadata?.description)) ??
    firstLine(text(step.message)) ??
    text(record(specification?.requirement)?.name) ??
    "Unnamed step"
  );
}

function sourceOf(value: unknown): SourceView {
  const source = record(value) ?? {};

  if (text(source.event_type) !== null) {
    return { kind: "input", field: text(source.field_name) ?? "input" };
  }
  if ("producer_step_id" in source) {
    const step = text(source.producer_step_id);

    return step === null ? { kind: "unknown" } : { kind: "step", step, name: text(source.name) };
  }
  if ("value" in source) {
    return { kind: "constant", value: preview(source.value), whole: whole(source.value) };
  }

  const name = text(source.name);

  return name === null ? { kind: "unknown" } : { kind: "context", name };
}

/**
 * Returns the ids of the steps a step must run after: those it depends on,
 * and those whose outputs it reads by name, in its inputs or its conditions.
 */
export function precursorsOf(step: StepView): string[] {
  const named = [...step.inputs, ...step.when].flatMap(({ source }) =>
    source.kind === "step" ? [source.step] : [],
  );

  return [...new Set([...step.dependsOn, ...named])];
}

/** Returns a workflow document as a person reads it. */
export function describeWorkflow(document: Record_): WorkflowView {
  const steps = list(document.steps).map((step) => record(step) ?? {});
  const titles = new Map<string, string>();

  for (const step of steps) {
    const id = text(step.id);

    if (id !== null) {
      titles.set(id, stepTitle(step));
    }
  }

  const titleOf = (id: unknown): string => {
    const known = text(id);

    return known === null ? "an unknown step" : (titles.get(known) ?? known);
  };

  const describeSource = (source: SourceView): string => {
    switch (source.kind) {
      case "input":
        return source.field === "input" ? "the workflow's input" : `the workflow's ${source.field}`;
      case "step":
        return `${titleOf(source.step)}: ${source.name ?? "its output"}`;
      case "constant":
        return `the constant ${source.value}`;
      case "context":
        return `the context's ${source.name}`;
      case "unknown":
        return "an unknown source";
    }
  };

  const named = new Map(steps.map((step) => [text(step.id) ?? "", texts(step.distinct_from)]));
  const distinctFrom = (id: string): string[] =>
    [...named.keys()].filter(
      (other) =>
        other !== "" &&
        other !== id &&
        ((named.get(id) ?? []).includes(other) || (named.get(other) ?? []).includes(id)),
    );

  return {
    id: text(record(document.metadata)?.id),
    steps: steps.map((step): StepView => {
      const specification = record(step.specification) ?? {};
      const requirement = record(specification.requirement);
      const prompt =
        text(record(specification.template)?.text) ?? text(record(specification.prompt)?.text);
      const kind = requirement !== null ? "tool" : prompt !== null ? "prompt" : "unknown";
      const failure = text(step.failure_policy);
      const when = list(step.conditions).map((condition): ConditionView => {
        const fields = record(condition) ?? {};
        const operator = text(fields.operator) ?? "matches";
        const test = OPERATORS[operator] ?? operator.replaceAll("_", " ");

        return { source: sourceOf(fields.source), test: `${test} ${preview(fields.expected)}` };
      });

      return {
        id: text(step.id) ?? "",
        title: stepTitle(step),
        kind,
        description: text(record(specification.metadata)?.description),
        message: text(step.message),
        tool:
          requirement === null
            ? null
            : [text(requirement.name), text(requirement.version)].filter(Boolean).join(" "),
        toolName: requirement === null ? null : text(requirement.name),
        runtime: text(requirement?.runtime),
        prompt,
        answers: kind === "prompt" && specification.output_format === "json" ? "JSON" : null,
        needs: kind === "prompt" ? modelNeeds(specification) : [],
        dependsOn: texts(step.depends_on),
        after: list(step.depends_on).map(titleOf),
        inputs: list(step.inputs).map((input) => {
          const fields = record(input) ?? {};
          const source = sourceOf(fields.source);

          return { name: text(fields.name) ?? "unnamed", from: describeSource(source), source };
        }),
        outputs: list(step.outputs)
          .map((output) => text(record(output)?.name))
          .filter((name): name is string => name !== null),
        conditions: when.map(
          (condition) => `${describeSource(condition.source)} ${condition.test}`,
        ),
        when,
        attempts: wholeNumber(record(step.retry_policy)?.max_attempts),
        onFailure:
          failure === null
            ? null
            : failure === "fail_workflow"
              ? "fails the workflow"
              : failure.replaceAll("_", " "),
        calls: callsOf(step),
        distinctFrom: distinctFrom(text(step.id) ?? ""),
        distinctTitles: distinctFrom(text(step.id) ?? "").map(titleOf),
      };
    }),
    result: text(record(document.result)?.name),
  };
}

/**
 * Returns a workflow's steps in layers: each step one layer after the
 * deepest of its precursors, so a layer's steps can run at once, each layer
 * in the document's order.
 *
 * Returns `null` when the steps cannot be layered: a step without an id, two
 * with the same id, a precursor that is not there, or a cycle.
 */
export function layers(view: WorkflowView): StepView[][] | null {
  const byId = new Map<string, StepView>();

  for (const step of view.steps) {
    if (step.id === "" || byId.has(step.id)) {
      return null;
    }
    byId.set(step.id, step);
  }

  const depths = new Map<string, number>();
  const visiting = new Set<string>();

  const depthOf = (step: StepView): number | null => {
    const known = depths.get(step.id);

    if (known !== undefined) {
      return known;
    }
    if (visiting.has(step.id)) {
      return null;
    }
    visiting.add(step.id);

    let depth = 0;

    for (const id of precursorsOf(step)) {
      const dependency = byId.get(id);
      const below = dependency === undefined ? null : depthOf(dependency);

      if (below === null) {
        return null;
      }
      depth = Math.max(depth, below + 1);
    }

    visiting.delete(step.id);
    depths.set(step.id, depth);

    return depth;
  };

  const grouped: StepView[][] = [];

  for (const step of view.steps) {
    const depth = depthOf(step);

    if (depth === null) {
      return null;
    }
    while (grouped.length <= depth) {
      grouped.push([]);
    }
    grouped[depth]?.push(step);
  }

  return grouped;
}

/** One field of a tool's input or output. */
export interface FieldView {
  readonly name: string;
  readonly type: string;
  readonly required: boolean;
  readonly description: string | null;
}

/** One implementation of a tool version. */
export interface ImplementationView {
  readonly id: string;
  readonly version: string | null;
  readonly runtime: string | null;
  readonly entrypoint: string | null;
  readonly source: string | null;
}

/** One test of a tool version. */
export interface ToolTestView {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly inputs: string;
  readonly expected: string;
}

/** A tool version, as a person reads it. */
export interface ToolView {
  readonly inputs: readonly FieldView[];
  readonly outputs: readonly FieldView[];
  readonly implementations: readonly ImplementationView[];
  readonly tests: readonly ToolTestView[];
}

function typeName(schema: Record_): string {
  const choices = list(schema.enum);

  if (choices.length > 0) {
    return `one of ${choices.map(preview).join(", ")}`;
  }

  const types = Array.isArray(schema.type) ? texts(schema.type) : texts([schema.type]);

  if (types.length === 1 && types[0] === "array") {
    const items = record(schema.items);

    return items === null ? "array" : `array of ${typeName(items)}`;
  }

  return types.length === 0 ? "any" : types.join(" or ");
}

function fieldsOf(schemaHolder: unknown): FieldView[] {
  const schema = record(record(schemaHolder)?.json_schema) ?? {};
  const properties = record(schema.properties) ?? {};
  const required = new Set(texts(schema.required));

  return Object.entries(properties).map(([name, value]) => {
    const property = record(value) ?? {};

    return {
      name,
      type: typeName(property),
      required: required.has(name),
      description: text(property.description),
    };
  });
}

/** Returns a tool document as a person reads it. */
export function describeTool(document: Record_): ToolView {
  const definition = record(document.definition) ?? {};

  return {
    inputs: fieldsOf(definition.input_schema),
    outputs: fieldsOf(definition.output_schema),
    implementations: list(document.implementations).map((value) => {
      const implementation = record(value) ?? {};

      return {
        id: text(implementation.id) ?? "",
        version: text(implementation.version),
        runtime: text(implementation.runtime),
        entrypoint: text(implementation.entrypoint),
        source: text(implementation.source),
      };
    }),
    tests: list(document.test_cases).map((value) => {
      const test = record(value) ?? {};

      return {
        id: text(test.id) ?? "",
        name: text(test.name) ?? "Unnamed test",
        description: text(test.description),
        inputs: preview(test.inputs),
        expected: preview(test.expected_output),
      };
    }),
  };
}

/** One benchmark case. */
export interface CaseView {
  readonly id: string;
  readonly input: string;
  readonly expected: string;
  readonly comparison: string | null;
  readonly description: string | null;
  /** Its label, an unlabelled case counting as internal, as Azathoth counts it. */
  readonly sensitivity: Sensitivity;
}

/** A benchmark, as a person reads it. */
export interface BenchmarkView {
  readonly cases: readonly CaseView[];
}

/** Returns a benchmark document as a person reads it. */
export function describeBenchmark(document: Record_): BenchmarkView {
  return {
    cases: list(document.cases).map((value) => {
      const fields = record(value) ?? {};
      const expected = record(fields.expected) ?? {};

      return {
        id: text(fields.id) ?? "",
        input: preview(fields.input),
        expected: preview(expected.value),
        comparison: text(expected.comparison),
        description: text(expected.description),
        sensitivity: isSensitivity(fields.sensitivity) ? fields.sensitivity : "internal",
      };
    }),
  };
}
