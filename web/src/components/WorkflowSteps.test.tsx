import { fireEvent, render, screen, within, type RenderResult } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { describeWorkflow } from "../documents";
import { stepsOf, type JsonObject } from "../editing";
import { NARROW_QUERY, STEPS_VIEW_KEY } from "../stepsView";
import {
  CHILD_ID,
  LAYERED_DOCUMENT,
  MAPPING_DOCUMENT,
  DISTINCT_REVIEW_DOCUMENT,
  DISTINCT_TRIAGE_DOCUMENT,
  REVIEW_DOCUMENT,
  TRIAGE_DOCUMENT,
  uuid,
  VALID_DOCUMENT,
  WORKFLOW_DETAIL,
} from "../test/documents";
import { SERVER } from "../test/instances";
import { renderAt } from "../test/render";
import type { Composing, Edit } from "./composing";
import { WorkflowSteps } from "./WorkflowSteps";

const GRAPH = "The workflow's steps as a graph";

function Address() {
  const { search } = useLocation();

  return <output aria-label="Address">{search}</output>;
}

function show(document: Record<string, unknown>, path = "/"): RenderResult {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <WorkflowSteps document={document} />
      <Address />
    </MemoryRouter>,
  );
}

function step(name: string): HTMLElement {
  const item = screen.getByRole("heading", { level: 3, name }).closest("li");

  if (item === null) {
    throw new Error(`no step ${name}`);
  }
  return item;
}

describe("WorkflowSteps", () => {
  it("lists the steps one to a line when compact, and remembers the choice", () => {
    show(TRIAGE_DOCUMENT);

    fireEvent.click(screen.getByRole("radio", { name: "Compact" }));

    const lines = screen.getByRole("list", { name: "The steps, one to a line" });
    const titles = [...lines.children].map(
      (line) => line.querySelector("summary span")?.textContent ?? null,
    );

    expect(titles.toSorted()).toEqual(
      describeWorkflow(TRIAGE_DOCUMENT)
        .steps.map((step) => step.title)
        .toSorted(),
    );
    expect(screen.queryByLabelText(GRAPH)).toBeNull();
    expect(window.localStorage.getItem(STEPS_VIEW_KEY)).toBe("compact");
  });

  it("names the workflow a step runs, links to it, and lists its steps", async () => {
    renderAt(<WorkflowSteps document={MAPPING_DOCUMENT} />, {
      path: "/?step=mapper",
      answers: {
        ...SERVER,
        [`/api/workflows/${CHILD_ID}`]: [
          200,
          { ...WORKFLOW_DETAIL, id: CHILD_ID, name: "count one", document: VALID_DOCUMENT },
        ],
      },
    });
    const inspector = screen.getByRole("complementary", { name: "Step: map_workflow" });

    expect(await within(inspector).findByRole("link", { name: "count one" })).toHaveAttribute(
      "href",
      `/workflows/${CHILD_ID}`,
    );
    expect(inspector).toHaveTextContent(
      "up to 10 items, 6 at a time, 60 s each, 90 s in all, each in its own process",
    );
    expect(within(inspector).queryByRole("heading", { name: "Constants" })).toBeNull();
    expect(
      JSON.parse(
        within(inspector).getByText("settings").closest("details")?.querySelector("pre")
          ?.textContent ?? "",
      ),
    ).toMatchObject({ workflow_id: CHILD_ID, max_items: 10 });
    expect(
      within(within(inspector).getByRole("list", { name: "Steps of count one" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(describeWorkflow(VALID_DOCUMENT).steps.map((step) => step.title));
  });

  it("names the workflow a step runs on its node and on its line", async () => {
    const answers = {
      ...SERVER,
      [`/api/workflows/${CHILD_ID}`]: [
        200,
        { ...WORKFLOW_DETAIL, id: CHILD_ID, name: "count one", document: VALID_DOCUMENT },
      ],
    } as const;

    renderAt(<WorkflowSteps document={MAPPING_DOCUMENT} />, { answers });

    expect(await screen.findByText("Maps count one")).toHaveAttribute("data-kind", "call");

    fireEvent.click(screen.getByRole("radio", { name: "Compact" }));

    const line = within(screen.getByRole("list", { name: "The steps, one to a line" }))
      .getAllByRole("listitem")
      .at(0);

    expect(line?.querySelector("summary")).toHaveTextContent(
      "map_workflowmap_workflow 1.0.0 · maps count one",
    );
  });

  describe("opening a step in place", () => {
    /** A workflow whose one step maps another, as MAPPING_DOCUMENT does. */
    function mapping(id: string, child: string): JsonObject {
      return {
        metadata: { id, name: `maps ${id}`, version: "1.0.0" },
        steps: [
          {
            id: "mapper",
            specification: {
              requirement: { name: "map_workflow", version: "1.0.0", runtime: "process" },
            },
            inputs: [
              { name: "settings", source: { value: { workflow_id: child, max_items: 10 } } },
              {
                name: "items",
                source: { event_type: "workflow.input.received", field_name: "input" },
              },
            ],
            outputs: [{ name: "results", path: ["results"] }],
          },
        ],
        result: { producer_step_id: "mapper", name: "results" },
      };
    }

    function detail(id: string, name: string, document: JsonObject) {
      return [`/api/workflows/${id}`, [200, { ...WORKFLOW_DETAIL, id, name, document }]] as const;
    }

    it("shows the steps of the workflow a step runs inside it, and closes", async () => {
      renderAt(<WorkflowSteps document={MAPPING_DOCUMENT} />, {
        answers: {
          ...SERVER,
          ...Object.fromEntries([detail(CHILD_ID, "count one", VALID_DOCUMENT)]),
        },
      });
      const open = screen.getByRole("button", { name: "Open what map_workflow maps" });

      expect(open).toHaveAttribute("aria-expanded", "false");
      fireEvent.click(open);

      const inside = await screen.findByRole("group", { name: "Inside count one" });

      for (const title of describeWorkflow(VALID_DOCUMENT).steps.map((step) => step.title)) {
        expect(within(inside).getByText(title, { selector: "p" })).toBeInTheDocument();
      }
      expect(within(inside).getByText("Input")).toBeInTheDocument();
      expect(inside.closest("[data-opened]")).toHaveAttribute("data-opened", "true");
      expect(screen.queryByRole("complementary")).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "Close what map_workflow maps" }));

      expect(screen.queryByRole("group", { name: "Inside count one" })).toBeNull();
    });

    it("never opens a workflow already open on the way to it", async () => {
      renderAt(<WorkflowSteps document={MAPPING_DOCUMENT} />, {
        answers: {
          ...SERVER,
          ...Object.fromEntries([detail(CHILD_ID, "itself", mapping(CHILD_ID, CHILD_ID))]),
        },
      });

      fireEvent.click(screen.getByRole("button", { name: "Open what map_workflow maps" }));

      const inside = await screen.findByRole("group", { name: "Inside itself" });

      fireEvent.click(within(inside).getByRole("button", { name: "Open what map_workflow maps" }));

      expect(within(inside).getByRole("note")).toHaveTextContent(
        "Runs a workflow already open above, so it opens no further.",
      );
    });

    it("opens three workflows deep, and no deeper", async () => {
      const [first, second, third, fourth] = [80, 81, 82, 83].map(uuid);

      if (
        first === undefined ||
        second === undefined ||
        third === undefined ||
        fourth === undefined
      ) {
        throw new Error("no ids");
      }
      renderAt(<WorkflowSteps document={mapping(first, second)} />, {
        answers: {
          ...SERVER,
          ...Object.fromEntries([
            detail(second, "second", mapping(second, third)),
            detail(third, "third", mapping(third, fourth)),
            detail(fourth, "fourth", mapping(fourth, uuid(84))),
          ]),
        },
      });

      fireEvent.click(screen.getByRole("button", { name: "Open what map_workflow maps" }));
      fireEvent.click(
        within(await screen.findByRole("group", { name: "Inside second" })).getByRole("button", {
          name: "Open what map_workflow maps",
        }),
      );
      fireEvent.click(
        within(await screen.findByRole("group", { name: "Inside third" })).getByRole("button", {
          name: "Open what map_workflow maps",
        }),
      );

      const deepest = await screen.findByRole("group", { name: "Inside fourth" });

      expect(within(deepest).getByText(`maps ${uuid(84)}`, { exact: false })).toBeInTheDocument();
      expect(within(deepest).queryByRole("button")).toBeNull();
    });

    it("says when the workflow is not one this instance holds", async () => {
      renderAt(<WorkflowSteps document={MAPPING_DOCUMENT} />);

      fireEvent.click(screen.getByRole("button", { name: "Open what map_workflow maps" }));

      expect(
        await within(await screen.findByRole("group", { name: `Inside ${CHILD_ID}` })).findByText(
          `${CHILD_ID}, which this instance doesn't hold`,
        ),
      ).toBeInTheDocument();
    });
  });

  it("says when the workflow a step runs is not one this instance holds", async () => {
    renderAt(<WorkflowSteps document={MAPPING_DOCUMENT} />, { path: "/?step=mapper" });

    expect(
      await screen.findByText(`${CHILD_ID}, which this instance doesn't hold`),
    ).toBeInTheDocument();
  });

  it("counts the steps and names the result", () => {
    show(REVIEW_DOCUMENT);

    expect(screen.getByText(/^3 steps, with/)).toHaveTextContent(
      "3 steps, with summary as the result",
    );
  });

  it("shows a prompt step's inputs, outputs, needs and prompt", () => {
    show(REVIEW_DOCUMENT);
    const review = step("Review security");

    expect(review).toHaveTextContent("Prompt");
    expect(review).toHaveTextContent("changefrom the workflow's input");
    expect(review).toHaveTextContent("At least 128,000 tokens of context");
    expect(review).toHaveTextContent("Answers inJSON");
    expect(review).toHaveTextContent("tries up to 2 times, then fails the workflow");
    expect(within(review).getByText("Prompt", { selector: "summary" })).toBeVisible();
  });

  it("shows a tool step by its tool, and what it runs after", () => {
    show(REVIEW_DOCUMENT);
    const merge = step("merge_reviews");

    expect(merge).toHaveTextContent("Tool merge_reviews 1.0.0 (python)");
    expect(merge).toHaveTextContent("Runs afterReview security");
    expect(merge).toHaveTextContent("continue workflow");
    expect(within(merge).queryByText("Prompt", { selector: "summary" })).toBeNull();
  });

  it("shows the steps each must run on a model other than, both ways", () => {
    show(DISTINCT_REVIEW_DOCUMENT);

    expect(step("Summarize review")).toHaveTextContent("On a model other thanReview security");
    expect(step("Review security")).toHaveTextContent("On a model other thanSummarize review");
    expect(step("merge_reviews")).not.toHaveTextContent("On a model other than");
  });

  it("shows when a step runs only on a condition, and marks the result", () => {
    show(REVIEW_DOCUMENT);
    const summary = step("Summarize review");

    expect(summary).toHaveTextContent("Runs only whenmerge_reviews: has_findings is true");
    expect(summary).toHaveTextContent("summaryresult");
  });

  it("says when it can read no steps", () => {
    show({});

    expect(screen.getByText("This workflow has no steps the editor can read.")).toBeVisible();
  });
});

describe("WorkflowSteps in layers", () => {
  beforeEach(() => {
    window.localStorage.setItem(STEPS_VIEW_KEY, "outline");
  });

  function layer(name: string): HTMLElement {
    return screen.getByRole("listitem", { name });
  }

  function titles(element: HTMLElement): string[] {
    return within(element)
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent);
  }

  it("sets the steps that can run at once side by side, layer after layer", () => {
    show(LAYERED_DOCUMENT);

    expect(titles(layer("Layer 1: 3 steps that can run at once"))).toEqual([
      "Security",
      "Correctness",
      "Readability",
    ]);
    expect(titles(layer("Layer 2"))).toEqual(["merge_reviews"]);
    expect(titles(layer("Layer 3"))).toEqual(["Summary"]);
  });

  it("says how many layers there are", () => {
    show(LAYERED_DOCUMENT);

    expect(screen.getByText(/^5 steps in 3 layers/)).toHaveTextContent(
      "5 steps in 3 layers, with summary as the result",
    );
  });

  it("still names what each step runs after", () => {
    show(LAYERED_DOCUMENT);

    expect(step("merge_reviews")).toHaveTextContent("Runs afterSecurityCorrectnessReadability");
  });

  it("lists the steps in order when they cannot be layered", () => {
    show(REVIEW_DOCUMENT);

    expect(screen.queryByRole("listitem", { name: /^Layer/ })).toBeNull();
    expect(screen.getByText(/^3 steps, with/)).toBeVisible();
    expect(screen.getByText(/can’t be drawn as a graph or set out in layers/)).toBeVisible();
  });
});

describe("WorkflowSteps and the chosen step", () => {
  it("opens the graph on the step its address names", () => {
    show(TRIAGE_DOCUMENT, "/?revision=2&step=merge");

    expect(screen.getByRole("complementary", { name: "Step: merge_replies" })).toBeInTheDocument();
  });

  it("names the step chosen on the graph in its address, beside what was there", () => {
    show(TRIAGE_DOCUMENT, "/?revision=2&step=merge");

    fireEvent.click(screen.getByRole("button", { name: "Polish answer" }));

    expect(screen.getByRole("complementary", { name: "Step: Polish answer" })).toBeInTheDocument();
    expect(screen.getByLabelText("Address")).toHaveTextContent("?revision=2&step=polish");

    fireEvent.click(screen.getByRole("button", { name: "Close the step" }));

    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.getByLabelText("Address")).toHaveTextContent(/^\?revision=2$/);
  });

  it("names in the inspector the steps it must run on a model other than, each moving there", () => {
    show(DISTINCT_TRIAGE_DOCUMENT, "/?step=polish");

    const inspector = screen.getByRole("complementary", { name: "Step: Polish answer" });

    expect(inspector).toHaveTextContent("On a model other thanDraft bug reply");
    expect(inspector).toHaveTextContent("Neither runs on the other's model");

    fireEvent.click(within(inspector).getByRole("button", { name: "Draft bug reply" }));

    expect(screen.getByRole("complementary", { name: "Step: Draft bug reply" })).toHaveTextContent(
      "On a model other thanPolish answer",
    );
  });

  it("ignores a step its workflow does not have", () => {
    show(TRIAGE_DOCUMENT, "/?step=gone");

    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("marks the chosen step in the outline", () => {
    window.localStorage.setItem(STEPS_VIEW_KEY, "outline");
    show(TRIAGE_DOCUMENT, "/?step=draft-bug");

    expect(step("Draft bug reply")).toHaveAttribute("aria-current", "step");
    expect(step("Draft feature reply")).not.toHaveAttribute("aria-current");
  });
});

describe("WorkflowSteps as a graph or an outline", () => {
  it("draws the steps as a graph on a wide window", () => {
    show(TRIAGE_DOCUMENT);

    expect(screen.getByLabelText(GRAPH)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Graph" })).toBeChecked();
    expect(screen.queryByRole("listitem", { name: /^Layer/ })).toBeNull();
  });

  it("sets the steps out as an outline on a phone-narrow window", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === NARROW_QUERY }));
    show(TRIAGE_DOCUMENT);

    expect(screen.queryByLabelText(GRAPH)).toBeNull();
    expect(screen.getByRole("radio", { name: "Outline" })).toBeChecked();
    expect(screen.getByRole("listitem", { name: /^Layer 2: 4 steps/ })).toBeInTheDocument();
  });

  it("switches between the two, and remembers the choice", () => {
    const { unmount } = show(TRIAGE_DOCUMENT);

    fireEvent.click(screen.getByRole("radio", { name: "Outline" }));

    expect(screen.queryByLabelText(GRAPH)).toBeNull();
    expect(screen.getByRole("listitem", { name: /^Layer 1/ })).toBeInTheDocument();
    expect(window.localStorage.getItem(STEPS_VIEW_KEY)).toBe("outline");

    unmount();
    show(TRIAGE_DOCUMENT);

    expect(screen.getByRole("radio", { name: "Outline" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Graph" }));
    expect(screen.getByLabelText(GRAPH)).toBeInTheDocument();
    expect(window.localStorage.getItem(STEPS_VIEW_KEY)).toBe("graph");
  });

  it("offers no graph for steps it cannot layer", () => {
    window.localStorage.setItem(STEPS_VIEW_KEY, "graph");
    show(REVIEW_DOCUMENT);

    expect(screen.queryByLabelText(GRAPH)).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: "Show the steps as" })).toBeNull();
  });

  it("offers no choice for a workflow without steps", () => {
    show({});

    expect(screen.queryByRole("radiogroup", { name: "Show the steps as" })).toBeNull();
  });
});

describe("WorkflowSteps while composing", () => {
  function composing(document: JsonObject, edits: Edit[]): Composing {
    let next = 0;

    return {
      problems: new Map(),
      change: (edit) => {
        edits.push(edit);
      },
      newId: () => {
        next += 1;
        return uuid(next);
      },
      document,
    };
  }

  it("starts a workflow without steps with one, and chooses it", () => {
    const edits: Edit[] = [];
    const empty: JsonObject = { metadata: { name: "empty" }, steps: [] };

    render(
      <MemoryRouter>
        <WorkflowSteps document={empty} composing={composing(empty, edits)} />
        <Address />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "+ Tool step" }));

    expect(
      stepsOf(edits.reduce<JsonObject>((document, edit) => edit(document), empty)),
    ).toMatchObject([{ id: uuid(1), specification: { requirement: { name: "" } } }]);
    expect(screen.getByLabelText("Address")).toHaveTextContent(`?step=${uuid(1)}`);
  });

  it("says the outline is for reading while composing", () => {
    window.localStorage.setItem(STEPS_VIEW_KEY, "outline");
    render(
      <MemoryRouter>
        <WorkflowSteps document={TRIAGE_DOCUMENT} composing={composing({}, [])} />
      </MemoryRouter>,
    );

    expect(
      screen.getByText("The outline is for reading; switch to the graph to compose."),
    ).toBeInTheDocument();
  });

  it("says nothing of composing when only showing", () => {
    window.localStorage.setItem(STEPS_VIEW_KEY, "outline");
    show(TRIAGE_DOCUMENT);

    expect(screen.queryByText(/switch to the graph to compose/)).toBeNull();
  });
});
