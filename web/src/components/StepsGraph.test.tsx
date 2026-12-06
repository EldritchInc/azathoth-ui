import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { describeWorkflow, type WorkflowView } from "../documents";
import { stepsOf, type JsonObject } from "../editing";
import {
  CHILD_ID,
  MAPPING_DOCUMENT,
  TRIAGE_DOCUMENT,
  uuid,
  VALID_DOCUMENT,
} from "../test/documents";
import { SERVER, serving } from "../test/instances";
import { keptStepRun, type StepRun } from "../running";
import { ComposingContext, type Composing, type Edit } from "./composing";
import { RunningContext } from "./runningContext";
import { StepsGraph } from "./StepsGraph";

function triage(): WorkflowView {
  return describeWorkflow(TRIAGE_DOCUMENT);
}

function node(title: string): HTMLElement {
  const element = screen.getByText(title, { selector: "p" }).closest("[data-kind]");

  if (!(element instanceof HTMLElement)) {
    throw new Error(`no node ${title}`);
  }
  return element;
}

describe("StepsGraph", () => {
  it("draws a node for every step, and the input and the result", () => {
    render(<StepsGraph view={triage()} />);

    expect(screen.getByLabelText("The workflow's steps as a graph")).toBeInTheDocument();
    for (const title of [
      "Classify ticket",
      "Record triage",
      "Draft bug reply",
      "Draft feature reply",
      "Draft question reply",
      "merge_replies",
      "Polish answer",
    ]) {
      expect(node(title)).toBeInTheDocument();
    }
    expect(screen.getByText("Input")).toBeInTheDocument();
    expect(screen.getByText("Result")).toBeInTheDocument();
  });

  it("shows what a step is, what it writes, and the constants it reads", () => {
    render(<StepsGraph view={triage()} />);
    const merge = node("merge_replies");

    expect(merge).toHaveAttribute("data-kind", "tool");
    expect(merge).toHaveTextContent("Tool · python");
    expect(within(merge).getByText("limit = 3")).toHaveAttribute("data-kind", "constant");
    expect(within(merge).getByText("answer")).toHaveAttribute("data-kind", "result");
    expect(within(node("Classify ticket")).getByText("category")).toHaveAttribute(
      "data-kind",
      "output",
    );
    expect(node("Classify ticket")).toHaveTextContent("Prompt");
  });

  it("shows the workflow a step runs in place of the settings naming it", () => {
    const [step] = stepsOf(MAPPING_DOCUMENT);
    const view = describeWorkflow({
      ...MAPPING_DOCUMENT,
      steps: [{ ...step, message: "Count each text" }],
    });

    render(<StepsGraph view={view} />);
    const mapper = node("Count each text");
    const call = within(mapper).getByText(`Maps ${CHILD_ID}`);

    expect(mapper).toHaveTextContent("Tool · map_workflow");
    expect(call).toHaveAttribute("data-kind", "call");
    expect(call).toHaveAttribute(
      "title",
      "up to 10 items, 6 at a time, 60 s each, 90 s in all, each in its own process",
    );
    expect(within(mapper).queryByText(/^settings = /)).toBeNull();
    expect(within(mapper).getByText("results")).toHaveAttribute("data-kind", "result");
  });

  it("opens a step in place, larger, and says when nothing can be read for it", () => {
    render(<StepsGraph view={describeWorkflow(MAPPING_DOCUMENT)} />);
    const wrapper = node("map_workflow").closest<HTMLElement>(".react-flow__node");

    expect(wrapper?.style.width).toBe("216px");

    fireEvent.click(screen.getByRole("button", { name: "Open what map_workflow maps" }));

    expect(node("map_workflow")).toHaveAttribute("data-opened", "true");
    expect(node("map_workflow")).toHaveTextContent("Nothing to read it from here.");
    expect(node("map_workflow").closest<HTMLElement>(".react-flow__node")?.style.width).toBe(
      "640px",
    );
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("offers no opening for a step that runs no workflow", () => {
    render(<StepsGraph view={triage()} />);

    expect(screen.queryByRole("button", { name: /^Open what/ })).toBeNull();
  });

  it("names a tool step's runtime when the step is called by its tool", () => {
    render(<StepsGraph view={describeWorkflow(MAPPING_DOCUMENT)} />);

    expect(node("map_workflow")).toHaveTextContent("Tool · process");
  });

  it("gives a long title's middle way on its node, and shows it whole on hover", () => {
    const title = "D1: Cheap Triage of the suspects from their signatures";
    const view = describeWorkflow({
      steps: [{ id: "a", specification: { metadata: { name: title } } }],
    });

    render(<StepsGraph view={view} />);
    const shown = screen.getByTitle(title);

    expect(shown).toHaveTextContent("D1: Cheap Tri…r signatures");
    expect(shown.textContent).toHaveLength(26);
  });

  it("marks a step that runs only on a condition", () => {
    render(<StepsGraph view={triage()} />);

    expect(
      within(node("Draft bug reply")).getByText("Runs only on a condition"),
    ).toBeInTheDocument();
    expect(within(node("Classify ticket")).queryByText("Runs only on a condition")).toBeNull();
  });

  it("shows a few of a step's values, and counts the rest", () => {
    const view = describeWorkflow({
      steps: [{ id: "a", outputs: ["w", "x", "y", "z", "v"].map((name) => ({ name })) }],
    });

    render(<StepsGraph view={view} />);

    expect(
      within(node("Unnamed step"))
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["w", "x", "y", "+2"]);
  });

  it("names each kind of edge in its legend", () => {
    render(<StepsGraph view={triage()} />);

    expect(screen.getByText("passes a value")).toBeInTheDocument();
    expect(screen.getByText("decides whether it runs")).toBeInTheDocument();
    expect(screen.getByText("runs after")).toBeInTheDocument();
  });
});

function wrapper(title: string): HTMLElement {
  const element = node(title).closest(".react-flow__node");

  if (!(element instanceof HTMLElement)) {
    throw new Error(`no node ${title}`);
  }
  return element;
}

function inspector(): HTMLElement {
  return screen.getByRole("complementary");
}

describe("StepsGraph with a chosen step", () => {
  it("shows the chosen step's details: what it comes from, and what it leads to", () => {
    render(<StepsGraph view={triage()} selected="draft-bug" />);
    const details = inspector();

    expect(details).toHaveAccessibleName("Step: Draft bug reply");
    expect(within(details).getByRole("heading", { level: 3 })).toHaveTextContent("Draft bug reply");
    expect(within(details).getByText("The workflow's input")).toBeInTheDocument();
    expect(within(details).getByText("only when category is bug")).toBeInTheDocument();
    expect(within(details).getByRole("button", { name: "merge_replies" })).toBeInTheDocument();
  });

  it("says which writers of a name it reads it never reads from", () => {
    render(<StepsGraph view={triage()} selected="draft-bug" />);

    expect(within(inspector()).getByText(/is also written by/)).toHaveTextContent(
      "notes is also written by Draft question reply, which it does not depend on, " +
        "so it never reads it from there.",
    );
  });

  it("names the constants a step reads, and the steps that only wait for one another", () => {
    render(<StepsGraph view={triage()} selected="merge" />);
    const details = inspector();

    expect(within(details).getByText("limit").closest("li")).toHaveTextContent("limit3");
    expect(within(details).getByText("this step waits for it")).toBeInTheDocument();
  });

  it("shows a long constant in short, unfolding to the whole of it", () => {
    const rules = { keep: ["names", "numbers"], drop: "everything else", within: 12 };
    const view = describeWorkflow({
      steps: [
        {
          id: "a",
          specification: { metadata: { name: "Filter" } },
          inputs: [
            { name: "rules", source: { value: rules } },
            { name: "limit", source: { value: 3 } },
          ],
        },
      ],
    });

    render(<StepsGraph view={view} selected="a" />);
    const details = inspector();
    const folded = within(details).getByText("rules").closest("li")?.querySelector("details");

    expect(within(details).getByText("3").tagName).toBe("CODE");
    expect(folded).not.toBeNull();
    expect(folded?.open).toBe(false);
    expect(folded?.querySelector("summary")?.textContent).toHaveLength(40);
    expect(JSON.parse(folded?.querySelector("pre")?.textContent ?? "")).toEqual(rules);
  });

  it("dims what is not on a path through the chosen step, and marks the step", () => {
    render(<StepsGraph view={triage()} selected="draft-bug" />);

    expect(wrapper("Record triage").className).toMatch(/dimmed/);
    expect(wrapper("Draft feature reply").className).toMatch(/dimmed/);
    expect(wrapper("Classify ticket").className).not.toMatch(/dimmed/);
    expect(wrapper("Polish answer").className).not.toMatch(/dimmed/);
    expect(node("Draft bug reply")).toHaveAttribute("data-selected", "true");
  });

  it("dims nothing and shows no details when no step is chosen", () => {
    render(<StepsGraph view={triage()} selected="gone" />);

    expect(screen.queryByRole("complementary")).toBeNull();
    expect(wrapper("Record triage").className).not.toMatch(/dimmed/);
  });

  it("moves to a step the details name, and lets the step go", () => {
    const onSelect = vi.fn();

    render(<StepsGraph view={triage()} selected="draft-bug" onSelect={onSelect} />);
    fireEvent.click(within(inspector()).getByRole("button", { name: "Classify ticket" }));
    fireEvent.click(within(inspector()).getByRole("button", { name: "Close the step" }));

    expect(onSelect.mock.calls).toEqual([["classify"], [null]]);
  });

  it("chooses a step that is clicked, and not the input or the result", () => {
    const onSelect = vi.fn();

    render(<StepsGraph view={triage()} onSelect={onSelect} />);
    fireEvent.click(wrapper("Polish answer"));
    fireEvent.click(screen.getByText("Input"));

    expect(onSelect.mock.calls).toEqual([["polish"]]);
  });

  it("moves between steps with the arrow keys, and lets go with Escape", () => {
    const onSelect = vi.fn();

    render(<StepsGraph view={triage()} selected="draft-bug" onSelect={onSelect} />);
    const graph = screen.getByLabelText("The workflow's steps as a graph");

    fireEvent.keyDown(graph, { key: "ArrowLeft" });
    fireEvent.keyDown(graph, { key: "ArrowRight" });
    fireEvent.keyDown(graph, { key: "ArrowUp" });
    fireEvent.keyDown(graph, { key: "ArrowDown" });
    fireEvent.keyDown(graph, { key: "Escape" });

    expect(onSelect.mock.calls).toEqual([
      ["classify"],
      ["merge"],
      ["log"],
      ["draft-feature"],
      [null],
    ]);
  });

  it("chooses the step in focus with Enter, and starts at the first step without one", () => {
    const onSelect = vi.fn();

    render(<StepsGraph view={triage()} onSelect={onSelect} />);
    fireEvent.keyDown(wrapper("merge_replies"), { key: "Enter" });
    fireEvent.keyDown(screen.getByLabelText("The workflow's steps as a graph"), {
      key: "ArrowRight",
    });
    fireEvent.keyDown(screen.getByLabelText("The workflow's steps as a graph"), { key: "Escape" });

    expect(onSelect.mock.calls).toEqual([["merge"], ["classify"]]);
  });

  it("leaves the keys alone when there is nowhere to go", () => {
    const onSelect = vi.fn();

    render(<StepsGraph view={triage()} selected="classify" onSelect={onSelect} />);
    const graph = screen.getByLabelText("The workflow's steps as a graph");

    fireEvent.keyDown(graph, { key: "ArrowLeft" });
    fireEvent.keyDown(graph, { key: "ArrowUp" });
    fireEvent.keyDown(graph, { key: "a" });

    expect(onSelect).not.toHaveBeenCalled();
  });
});

/** A workflow that starts one step, branches into eight at once, and joins them. */
const WIDE = describeWorkflow({
  steps: [
    { id: "start", specification: { metadata: { name: "Start" } } },
    ...Array.from({ length: 8 }, (_, index) => ({
      id: `branch-${String(index)}`,
      specification: { metadata: { name: `Branch ${String(index)}` } },
      depends_on: ["start"],
    })),
    {
      id: "join",
      specification: { metadata: { name: "Join" } },
      depends_on: Array.from({ length: 8 }, (_, index) => `branch-${String(index)}`),
    },
  ],
});

describe("StepsGraph with a wide layer", () => {
  it("offers to fold a wide layer, and folds none until asked", () => {
    render(<StepsGraph view={WIDE} />);

    expect(screen.getByRole("button", { name: "Fold layer 2" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(node("Branch 0")).toBeInTheDocument();
    expect(screen.queryByText("8 steps at once")).toBeNull();
  });

  it("folds the layer into one node naming a few of its steps, and unfolds it", () => {
    render(<StepsGraph view={WIDE} />);

    fireEvent.click(screen.getByRole("button", { name: "Fold layer 2" }));

    const fold = screen.getByText("8 steps at once").closest("[data-detail]");

    expect(fold).toHaveTextContent("Layer 2 · folded");
    expect(fold).toHaveTextContent("Branch 0, Branch 1, Branch 2, +5");
    expect(screen.queryByText("Branch 0", { selector: "p" })).toBeNull();
    expect(screen.getByRole("button", { name: "Unfold layer 2" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    fireEvent.click(screen.getByRole("button", { name: "Unfold layer 2" }));

    expect(node("Branch 0")).toBeInTheDocument();
  });

  it("unfolds a layer when its node is clicked", () => {
    render(<StepsGraph view={WIDE} />);

    fireEvent.click(screen.getByRole("button", { name: "Fold layer 2" }));
    fireEvent.click(screen.getByText("8 steps at once"));

    expect(node("Branch 3")).toBeInTheDocument();
  });

  it("keeps the layer of the chosen step open", () => {
    render(<StepsGraph view={WIDE} selected="branch-4" />);

    const button = screen.getByRole("button", { name: "Fold layer 2" });

    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(node("Branch 4")).toBeInTheDocument();
  });

  it("offers no folding when no layer is wide", () => {
    render(<StepsGraph view={triage()} />);

    expect(screen.queryByText("Wide layers")).toBeNull();
  });
});

describe("StepsGraph composing a workflow", () => {
  const SUMMARIZE = uuid(12);

  function compose(selected: string | null = null, problems = new Map<string, string[]>()) {
    const edits: Edit[] = [];
    const onSelect = vi.fn();
    let next = 50;
    const composing: Composing = {
      problems,
      change: (edit) => {
        edits.push(edit);
      },
      newId: () => {
        next += 1;
        return uuid(next);
      },
      document: VALID_DOCUMENT,
    };

    vi.stubGlobal("fetch", serving(SERVER));
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <ComposingContext value={composing}>
            <StepsGraph
              view={describeWorkflow(VALID_DOCUMENT)}
              selected={selected}
              onSelect={onSelect}
            />
          </ComposingContext>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const applied = (): JsonObject =>
      edits.reduce<JsonObject>((document, edit) => edit(document), VALID_DOCUMENT);

    return { edits, onSelect, applied };
  }

  it("adds a step at the start, and chooses it", () => {
    const { onSelect, applied } = compose();

    fireEvent.click(screen.getByRole("button", { name: "+ Prompt step" }));

    expect(stepsOf(applied()).map((step) => step.id)).toEqual([uuid(11), SUMMARIZE, uuid(51)]);
    expect(stepsOf(applied())[2]).toMatchObject({
      depends_on: [],
      specification: { metadata: { id: uuid(52) } },
    });
    expect(onSelect).toHaveBeenCalledWith(uuid(51));
  });

  it("adds a step after the chosen one", () => {
    const { applied } = compose(SUMMARIZE);

    fireEvent.click(screen.getByRole("button", { name: "+ Tool step" }));

    expect(stepsOf(applied())[2]).toMatchObject({
      depends_on: [SUMMARIZE],
      specification: { requirement: { name: "" } },
    });
  });

  it("removes the chosen step from the bar or with Delete, and lets it go", () => {
    const { onSelect, applied, edits } = compose(SUMMARIZE);

    fireEvent.click(screen.getByRole("button", { name: "Remove step" }));
    fireEvent.keyDown(screen.getByLabelText("The workflow's steps as a graph"), { key: "Delete" });

    expect(edits).toHaveLength(2);
    expect(stepsOf(applied()).map((step) => step.id)).toEqual([uuid(11)]);
    expect(onSelect.mock.calls).toEqual([[null], [null]]);
  });

  it("changes the chosen step in its details, where Delete and the arrows edit the text", () => {
    const wide = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200);
    const { applied, onSelect } = compose(SUMMARIZE);
    const field = screen.getByRole("textbox", { name: "Its name" });

    wide.mockRestore();

    fireEvent.keyDown(field, { key: "Backspace" });
    fireEvent.keyDown(field, { key: "ArrowLeft" });
    fireEvent.keyDown(screen.getByRole("button", { name: "+ Input" }), { key: "Delete" });
    fireEvent.change(field, { target: { value: "Sum" } });

    expect(stepsOf(applied())).toHaveLength(2);
    expect(stepsOf(applied())[1]).toMatchObject({ specification: { metadata: { name: "Sum" } } });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("marks a step with what is wrong with it", () => {
    compose(null, new Map([[SUMMARIZE, ["It needs a prompt.", "It needs a description."]]]));

    const badge = within(node("Summarize")).getByText("2", { exact: false });

    expect(badge).toHaveAttribute("title", "It needs a prompt.\nIt needs a description.");
    expect(badge).toHaveTextContent("2 things to fix");
  });

  it("lets a step be joined only while composing", () => {
    compose();

    expect(node("Summarize").querySelector(".connectable")).not.toBeNull();
  });

  it("neither composes nor joins a graph that is only shown", () => {
    render(<StepsGraph view={describeWorkflow(VALID_DOCUMENT)} />);

    expect(screen.queryByRole("group", { name: "Compose" })).toBeNull();
    expect(node("Summarize").querySelector(".connectable")).toBeNull();
  });
});

function ran(state: StepRun["state"], more: Partial<StepRun> = {}): StepRun {
  return { ...keptStepRun(undefined), state, ...more };
}

describe("StepsGraph showing a run", () => {
  it("says on each step where the run is, in place of its values", () => {
    render(
      <RunningContext
        value={
          new Map([
            ["classify", ran("executed")],
            ["draft-bug", ran("running")],
            ["merge", ran("failed")],
          ])
        }
      >
        <StepsGraph view={triage()} />
      </RunningContext>,
    );

    expect(node("Classify ticket")).toHaveAttribute("data-run", "executed");
    expect(node("Classify ticket")).toHaveTextContent("Done");
    expect(node("Draft bug reply")).toHaveAttribute("data-run", "running");
    expect(node("Draft bug reply")).toHaveTextContent("Running");
    expect(node("merge_replies")).toHaveTextContent("Failed");
    expect(within(node("merge_replies")).queryByText("limit = 3")).toBeNull();
    expect(node("Record triage")).toHaveAttribute("data-run", "waiting");
  });

  it("shows what the run did with the chosen step", () => {
    render(
      <RunningContext
        value={
          new Map([
            [
              "merge",
              ran("executed", {
                attempts: 2,
                startedAt: "2026-11-10T10:00:00Z",
                completedAt: "2026-11-10T10:00:01.500Z",
                strategy: "merge_replies",
                metrics: {
                  provider: "openrouter",
                  model: "acme/large",
                  prompt_tokens: 1200,
                  completion_tokens: 80,
                  total_tokens: 1280,
                  latency_ms: 840,
                  estimated_cost_usd: 0.0042,
                  effort: null,
                  replayed_from: null,
                },
                hasOutput: true,
                output: { answer: "Merged." },
                values: { answer: "Merged." },
                failures: [
                  { attempt: 1, exception_type: "ToolExecutionError", message: "Timed out." },
                ],
              }),
            ],
          ])
        }
      >
        <StepsGraph view={triage()} selected="merge" />
      </RunningContext>,
    );
    const panel = within(inspector()).getByRole("region", { name: "merge_replies in this run" });

    expect(panel).toHaveTextContent("Done");
    expect(panel).toHaveTextContent("2 attempts · 1.5 s");
    expect(panel).toHaveTextContent("Ranmerge_replies");
    expect(panel).toHaveTextContent("Modelopenrouter/acme/large");
    expect(panel).toHaveTextContent("Tokens1,200 in, 80 out");
    expect(panel).toHaveTextContent("Latency840 ms");
    expect(panel).toHaveTextContent("Cost$0.0042");
    expect(within(panel).getByRole("list", { name: "Failed attempts" })).toHaveTextContent(
      "Attempt 1ToolExecutionErrorTimed out.",
    );
    expect(within(panel).getByLabelText("What merge_replies returned, as JSON")).toHaveTextContent(
      '"answer": "Merged."',
    );
    expect(within(panel).getByLabelText("What merge_replies added, as JSON")).toBeInTheDocument();
  });

  it("shows no run when none is shown", () => {
    render(<StepsGraph view={triage()} selected="merge" />);

    expect(within(inspector()).queryByRole("region")).toBeNull();
    expect(node("merge_replies")).not.toHaveAttribute("data-run");
  });
});
