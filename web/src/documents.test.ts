import { describe, expect, it } from "vitest";

import {
  callVerb,
  describeBenchmark,
  describeTool,
  describeWorkflow,
  ISOLATED_WORDS,
  layers,
  middleEllipsis,
  preview,
  whole,
} from "./documents";
import { asList, asObject } from "./editing";
import {
  BENCHMARK_DOCUMENT,
  CHILD_ID,
  DISTINCT_REVIEW_DOCUMENT,
  LAYERED_DOCUMENT,
  MAPPING_DOCUMENT,
  REVIEW_DOCUMENT,
  TOOL_DOCUMENT,
  uuid,
} from "./test/documents";

describe("describeWorkflow", () => {
  const view = describeWorkflow(REVIEW_DOCUMENT);

  it("names the steps each must run on a model other than, both ways and by title", () => {
    const [review, merge, summary] = describeWorkflow(DISTINCT_REVIEW_DOCUMENT).steps;

    expect(review?.distinctFrom).toEqual(["step-summary"]);
    expect(review?.distinctTitles).toEqual(["Summarize review"]);
    expect(summary?.distinctFrom).toEqual(["step-review"]);
    expect(summary?.distinctTitles).toEqual(["Review security"]);
    expect(merge?.distinctFrom).toEqual([]);
    expect(view.steps.every((step) => step.distinctFrom.length === 0)).toBe(true);
  });

  it("names the workflow a step runs, the input naming it, and its settings in words", () => {
    const [mapper] = describeWorkflow(MAPPING_DOCUMENT).steps;

    expect(mapper?.calls).toEqual([
      {
        workflow: CHILD_ID,
        input: "settings",
        settings: [
          "up to 10 items",
          "6 at a time",
          "60 s each",
          "90 s in all",
          "each in its own process",
        ],
      },
    ]);
    expect(view.steps.every((step) => step.calls.length === 0)).toBe(true);
  });

  it("says a child gets its own process only when the step names the process runtime", () => {
    const named = (runtime: string | null) =>
      describeWorkflow({
        ...MAPPING_DOCUMENT,
        steps: asList(MAPPING_DOCUMENT.steps).map((step) => {
          const fields = asObject(step);
          const specification = asObject(fields.specification);

          return {
            ...fields,
            specification: {
              ...specification,
              requirement: { ...asObject(specification.requirement), runtime },
            },
          };
        }),
      }).steps[0]?.calls[0]?.settings;

    expect(named("process")?.at(-1)).toBe(ISOLATED_WORDS);
    expect(named(null)).not.toContain(ISOLATED_WORDS);
    expect(named("workflow")).not.toContain(ISOLATED_WORDS);
    expect(ISOLATED_WORDS).toBe("each in its own process");
  });

  it("knows the workflow by the ID its metadata gives", () => {
    expect(describeWorkflow(MAPPING_DOCUMENT).id).toBe(uuid(71));
  });

  it("names a step by its name, its description, its message, then its tool", () => {
    const tool = { requirement: { name: "map_workflow", version: "1.0.0" } };
    const titles = describeWorkflow({
      steps: [
        { specification: { metadata: { name: "Named", description: "Described" } } },
        { specification: { metadata: { description: "  Described\nat length" } } },
        { specification: tool, message: "Mapping each chunk\nwith care" },
        { specification: tool, message: "" },
        {},
      ],
    }).steps.map((step) => step.title);

    expect(titles).toEqual([
      "Named",
      "Described",
      "Mapping each chunk",
      "map_workflow",
      "Unnamed step",
    ]);
  });

  it("keeps a tool step's tool by name beside its title", () => {
    const [mapper] = describeWorkflow(MAPPING_DOCUMENT).steps;

    expect(mapper?.toolName).toBe("map_workflow");
    expect(view.steps.map((step) => step.toolName)).toEqual([null, "merge_reviews", null]);
  });

  it("says how a step runs the workflows it names", () => {
    const run = (name: string): string => {
      const [step] = describeWorkflow({
        steps: [{ specification: { requirement: { name, version: "1.0.0" } } }],
      }).steps;

      return step === undefined ? "" : callVerb(step);
    };

    expect(["map_workflow", "loop_workflow", "run_workflow", "my_runner"].map(run)).toEqual([
      "Maps",
      "Loops",
      "Runs",
      "Runs",
    ]);
  });

  it("lists every step in the document's order, with what it is", () => {
    expect(view.steps.map((step) => [step.title, step.kind])).toEqual([
      ["Review security", "prompt"],
      ["merge_reviews", "tool"],
      ["Summarize review", "prompt"],
    ]);
    expect(view.result).toBe("summary");
  });

  it("describes a prompt step: its prompt, its answer, and what its model needs", () => {
    const [review] = view.steps;

    expect(review?.description).toBe("Review a change for security problems.");
    expect(review?.message).toBe("Reviewing security");
    expect(review?.prompt).toBe("You review code changes for security.\n{change}");
    expect(review?.answers).toBe("JSON");
    expect(review?.needs).toEqual([
      "json_mode",
      "Reads text and image",
      "At least 128,000 tokens of context",
      "Input at most $3 per million tokens",
      "Known pricing",
    ]);
    expect(review?.tool).toBeNull();
  });

  it("says nothing of a model's needs that a plain text model meets", () => {
    expect(view.steps[2]?.needs).toEqual([]);
    expect(view.steps[2]?.prompt).toBe("Write the review comment.");
    expect(view.steps[2]?.answers).toBeNull();
  });

  it("describes a tool step by the tool it runs", () => {
    const merge = view.steps[1];

    expect(merge?.tool).toBe("merge_reviews 1.0.0");
    expect(merge?.runtime).toBe("python");
    expect(merge?.prompt).toBeNull();
    expect(merge?.needs).toEqual([]);
  });

  it("says where each input comes from", () => {
    expect(view.steps[0]?.inputs).toEqual([
      {
        name: "change",
        from: "the workflow's input",
        source: { kind: "input", field: "input" },
      },
    ]);
    expect(view.steps[1]?.inputs).toEqual([
      {
        name: "security",
        from: "Review security: security",
        source: { kind: "step", step: "step-review", name: "security" },
      },
      {
        name: "limit",
        from: "the constant 10",
        source: { kind: "constant", value: "10", whole: "10" },
      },
      { name: "notes", from: "the context's notes", source: { kind: "context", name: "notes" } },
    ]);
  });

  it("tells the sources it cannot follow from those it can", () => {
    const inputs = describeWorkflow({
      steps: [
        {
          inputs: [
            { name: "a", source: { event_type: "workflow.input.received", field_name: "topic" } },
            { name: "b", source: { producer_step_id: 7, name: "x" } },
            { name: "c", source: { producer_step_id: "gone" } },
            { name: "d", source: {} },
            { name: "e" },
          ],
        },
      ],
    }).steps[0]?.inputs;

    expect(inputs).toEqual([
      { name: "a", from: "the workflow's topic", source: { kind: "input", field: "topic" } },
      { name: "b", from: "an unknown source", source: { kind: "unknown" } },
      {
        name: "c",
        from: "gone: its output",
        source: { kind: "step", step: "gone", name: null },
      },
      { name: "d", from: "an unknown source", source: { kind: "unknown" } },
      { name: "e", from: "an unknown source", source: { kind: "unknown" } },
    ]);
  });

  it("names the steps a step runs after, and keeps an unknown one by its id", () => {
    expect(view.steps[2]?.dependsOn).toEqual(["step-merge", "step-gone"]);
    expect(view.steps[0]?.after).toEqual([]);
    expect(view.steps[2]?.after).toEqual(["merge_reviews", "step-gone"]);
  });

  it("says when a step runs only on a condition", () => {
    expect(view.steps[2]?.conditions).toEqual(["merge_reviews: has_findings is true"]);
    expect(view.steps[2]?.when).toEqual([
      { source: { kind: "step", step: "step-merge", name: "has_findings" }, test: "is true" },
    ]);
    expect(view.steps[0]?.conditions).toEqual([]);
    expect(view.steps[0]?.when).toEqual([]);
  });

  it("names an operator it does not know in words", () => {
    const step = describeWorkflow({
      steps: [
        {
          conditions: [
            { source: { name: "score" }, operator: "greater_than", expected: 3 },
            { source: { name: "flag" }, operator: "not_equal", expected: "no" },
            { source: { name: "any" }, expected: [1] },
          ],
        },
      ],
    }).steps[0];

    expect(step?.conditions).toEqual([
      "the context's score greater than 3",
      "the context's flag is not no",
      "the context's any matches [1]",
    ]);
    expect(step?.when.map((condition) => condition.test)).toEqual([
      "greater than 3",
      "is not no",
      "matches [1]",
    ]);
  });

  it("names outputs, and how a step retries and fails", () => {
    expect(view.steps[1]?.outputs).toEqual(["review", "has_findings"]);
    expect(view.steps[0]?.attempts).toBe(2);
    expect(view.steps[0]?.onFailure).toBe("fails the workflow");
    expect(view.steps[1]?.onFailure).toBe("continue workflow");
  });

  it("makes the best of a document it does not understand", () => {
    expect(describeWorkflow({})).toEqual({ id: null, steps: [], result: null });

    const odd = describeWorkflow({ steps: [42, { id: 7, specification: "x" }] });

    expect(odd.steps.map((step) => [step.title, step.kind])).toEqual([
      ["Unnamed step", "unknown"],
      ["Unnamed step", "unknown"],
    ]);
  });
});

describe("layers", () => {
  function ids(document: Record<string, unknown>): string[][] | null {
    return layers(describeWorkflow(document))?.map((layer) => layer.map((step) => step.id)) ?? null;
  }

  it("puts the steps that can run at once side by side, in the document's order", () => {
    expect(ids(LAYERED_DOCUMENT)).toEqual([
      ["security", "correctness", "readability"],
      ["merge"],
      ["summary"],
    ]);
  });

  it("puts a step one layer after the deepest step it depends on", () => {
    const steps = [
      { id: "a", depends_on: [] },
      { id: "b", depends_on: ["a"] },
      { id: "c", depends_on: ["a", "b"] },
      { id: "d", depends_on: ["a"] },
    ];

    expect(ids({ steps })).toEqual([["a"], ["b", "d"], ["c"]]);
  });

  it("puts a step after every step it reads from, named as a dependency or not", () => {
    const steps = [
      { id: "a", outputs: [{ name: "x" }] },
      { id: "b", inputs: [{ name: "x", source: { producer_step_id: "a", name: "x" } }] },
      {
        id: "c",
        conditions: [{ source: { producer_step_id: "b", name: "y" }, expected: true }],
      },
      { id: "d", inputs: [{ name: "x", source: { name: "x" } }] },
    ];

    expect(ids({ steps })).toEqual([["a", "d"], ["b"], ["c"]]);
  });

  it("gives up on a step that reads from a step that is not there", () => {
    const steps = [{ id: "a", inputs: [{ name: "x", source: { producer_step_id: "gone" } }] }];

    expect(ids({ steps })).toBeNull();
    expect(
      ids({ steps: [{ id: "a", conditions: [{ source: { producer_step_id: "a" } }] }] }),
    ).toBeNull();
  });

  it("has no layers for a workflow with no steps", () => {
    expect(ids({ steps: [] })).toEqual([]);
  });

  it("gives up on a step that depends on one that is not there", () => {
    expect(ids(REVIEW_DOCUMENT)).toBeNull();
  });

  it("gives up on steps that depend on each other", () => {
    const steps = [
      { id: "a", depends_on: ["b"] },
      { id: "b", depends_on: ["a"] },
    ];

    expect(ids({ steps })).toBeNull();
    expect(ids({ steps: [{ id: "a", depends_on: ["a"] }] })).toBeNull();
  });

  it("gives up on steps it cannot tell apart", () => {
    expect(ids({ steps: [{ id: "a" }, { id: "a" }] })).toBeNull();
    expect(ids({ steps: [{ depends_on: [] }] })).toBeNull();
  });
});

describe("describeTool", () => {
  const view = describeTool(TOOL_DOCUMENT);

  it("lists the tool's inputs from its schema, saying which are required", () => {
    expect(view.inputs).toEqual([
      { name: "text", type: "string", required: true, description: "The text to count." },
      { name: "separators", type: "array of string", required: false, description: null },
      { name: "mode", type: "one of words, lines", required: false, description: null },
      { name: "strict", type: "boolean or null", required: false, description: null },
    ]);
  });

  it("says when a schema names no fields", () => {
    expect(view.outputs).toEqual([]);
    expect(describeTool({}).inputs).toEqual([]);
  });

  it("lists implementations with their source, and tests with what they expect", () => {
    expect(view.implementations).toEqual([
      {
        id: "implementation",
        version: "1.0.0",
        runtime: "python",
        entrypoint: "run",
        source: 'def run(text):\n    return {"count": len(text.split())}\n',
      },
    ]);
    expect(view.tests).toEqual([
      {
        id: "test",
        name: "counts two words",
        description: "Verify a two-word input.",
        inputs: '{"text":"hello world"}',
        expected: '{"count":2}',
      },
    ]);
  });
});

describe("describeBenchmark", () => {
  it("lists each case's input, expectation and comparison", () => {
    expect(describeBenchmark(BENCHMARK_DOCUMENT).cases).toEqual([
      {
        id: "case-1",
        input: "that is not dead which can eternal lie",
        expected: "8",
        comparison: "exact",
        description: "Eight words.",
        sensitivity: "internal",
      },
      {
        id: "case-2",
        input: '{"text":"strange aeons"}',
        expected: '{"count":2}',
        comparison: "semantic",
        description: null,
        sensitivity: "public",
      },
    ]);
    expect(describeBenchmark({ cases: "none" }).cases).toEqual([]);
  });

  it("counts a case with no label, or one Azathoth doesn't give, as internal", () => {
    expect(
      describeBenchmark({ cases: [{ input: "a", sensitivity: "secret" }] }).cases[0]?.sensitivity,
    ).toBe("internal");
  });
});

describe("middleEllipsis", () => {
  it("leaves a short text as it is", () => {
    expect(middleEllipsis("wf-c5-diagnose", 14)).toBe("wf-c5-diagnose");
  });

  it("gives a long text's middle way, keeping its start and its end", () => {
    expect(middleEllipsis("wf-write-code-v2-diagnose", 13)).toBe("wf-wri…agnose");
    expect(middleEllipsis("wf-write-code-v2-diagnose", 13)).toHaveLength(13);
    expect(middleEllipsis("abcdef", 4)).toBe("ab…f");
    expect(middleEllipsis("abcdef", 1)).toBe("…");
  });
});

describe("whole", () => {
  it("shows text as it is and anything else as indented JSON, however long", () => {
    expect(whole("x".repeat(300))).toBe("x".repeat(300));
    expect(whole({ a: [1] })).toBe('{\n  "a": [\n    1\n  ]\n}');
    expect(whole(undefined)).toBe("nothing");
  });

  it("keeps a constant's whole value beside its short line", () => {
    const [mapper] = describeWorkflow(MAPPING_DOCUMENT).steps;
    const settings = mapper?.inputs.find((input) => input.name === "settings")?.source;

    expect(settings?.kind === "constant" && JSON.parse(settings.whole)).toMatchObject({
      workflow_id: CHILD_ID,
      max_items: 10,
    });
  });
});

describe("preview", () => {
  it("shows text as it is and anything else as compact JSON, cut short when long", () => {
    expect(preview("hello")).toBe("hello");
    expect(preview({ a: [1, 2] })).toBe('{"a":[1,2]}');
    expect(preview(null)).toBe("null");
    expect(preview(undefined)).toBe("nothing");
    expect(preview("x".repeat(300))).toBe(`${"x".repeat(199)}…`);
  });
});
