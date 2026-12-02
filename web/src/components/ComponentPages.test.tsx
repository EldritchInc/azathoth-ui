import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { App } from "../App";
import { saveDraft } from "../drafts";
import {
  BENCHMARK_DETAIL,
  BENCHMARK_DOCUMENT,
  TOOL_DETAIL,
  WORKFLOW_DETAIL,
  WORKFLOW_HISTORY,
} from "../test/documents";
import { COMMANDS, SERVER, type Answers } from "../test/instances";
import { renderAt } from "../test/render";
import { INTERRUPTED } from "../test/evidence";
import { RUN_SUMMARY } from "../test/runs";

const WORKFLOW_PATH = `/api/workflows/${WORKFLOW_DETAIL.id}`;

const FIRST_REVISION = {
  ...WORKFLOW_DETAIL,
  revision: WORKFLOW_HISTORY[2]?.revision ?? WORKFLOW_DETAIL.revision,
  command: `azathoth workflow show ${WORKFLOW_DETAIL.id} --revision 1`,
};

const ANSWERS: Answers = {
  ...SERVER,
  [WORKFLOW_PATH]: [200, WORKFLOW_DETAIL],
  [`${WORKFLOW_PATH}?revision=1`]: [200, FIRST_REVISION],
  [`${WORKFLOW_PATH}/history?limit=100`]: [200, { items: WORKFLOW_HISTORY }],
  [`${WORKFLOW_PATH}/runs?limit=20`]: [200, { items: [] }],
  [`${WORKFLOW_PATH}/interrupted?limit=20`]: [200, { items: [] }],
  [`/api/tools/${TOOL_DETAIL.id}/versions/1.0.0`]: [200, TOOL_DETAIL],
  [`/api/tools/${TOOL_DETAIL.id}/history?limit=100&version=1.0.0`]: [200, { items: [TOOL_DETAIL] }],
  [`/api/tools/${TOOL_DETAIL.id}/versions`]: [
    200,
    { items: [TOOL_DETAIL, { ...TOOL_DETAIL, version: "1.1.0" }] },
  ],
  [`/api/benchmarks/${BENCHMARK_DETAIL.id}`]: [200, BENCHMARK_DETAIL],
  [`/api/benchmarks/${BENCHMARK_DETAIL.id}/history?limit=100`]: [
    200,
    { items: [BENCHMARK_DETAIL] },
  ],
};

/** Returns one entry of a list, failing the test if there is none at that place. */
function entryOf(entries: readonly HTMLElement[], index: number): HTMLElement {
  const found = entries[index];

  if (found === undefined) {
    throw new Error(`The list has no entry ${String(index)}.`);
  }

  return found;
}

function workflowPage(rest = ""): void {
  renderAt(<App />, { path: `/workflows/${WORKFLOW_DETAIL.id}${rest}`, answers: ANSWERS });
}

describe("a workflow's page", () => {
  it("says what replay did for each step that asks a model, on its Replays tab", async () => {
    const step = {
      step_id: "step-review",
      replay_slots: 9,
      replay_scope: "model",
      asked: 14,
      replayed: 38,
      spent_usd: 0.0042,
      unpriced_asked: 0,
      saved_usd: 0.0189,
      unpriced_replayed: 2,
      compared: 12,
      agreeing: 11,
    };

    renderAt(<App />, {
      path: `/workflows/${WORKFLOW_DETAIL.id}/replays`,
      answers: {
        ...ANSWERS,
        [`${WORKFLOW_PATH}/replays`]: [
          200,
          {
            workflow_id: WORKFLOW_DETAIL.id,
            configured_runs: 12,
            production_runs: 40,
            steps: [
              step,
              { ...step, step_id: "step-gone", replay_slots: null, replay_scope: null },
            ],
            spent_usd: 0.0084,
            saved_usd: 0.0378,
          },
        ],
      },
    });

    const section = await screen.findByRole("region", { name: "Replays" });
    const tabs = screen.getByRole("navigation", { name: "Workflow" });

    expect(tabs.querySelector("[aria-current='page']")).toHaveTextContent("Replays");
    expect(await within(section).findByText("12 configured, 40 production")).toBeVisible();
    expect(within(section).getByText("$0.037800")).toBeVisible();

    const rows = within(section).getAllByRole("row");

    expect(entryOf(rows, 1)).toHaveTextContent(
      "Review security9 slots, scope model1438 (73%)$0.004200$0.018900 (2 unpriced)11 of 12 agree (92%)",
    );
    expect(within(entryOf(rows, 1)).getByRole("link", { name: "Review security" })).toHaveAttribute(
      "href",
      `/workflows/${WORKFLOW_DETAIL.id}?step=step-review`,
    );
    expect(entryOf(rows, 2)).toHaveTextContent("A step it no longer has, step-gonDoesn't replay");
  });

  it("says when no step has asked a model yet", async () => {
    renderAt(<App />, {
      path: `/workflows/${WORKFLOW_DETAIL.id}/replays`,
      answers: {
        ...ANSWERS,
        [`${WORKFLOW_PATH}/replays`]: [
          200,
          {
            workflow_id: WORKFLOW_DETAIL.id,
            configured_runs: 0,
            production_runs: 0,
            steps: [],
            spent_usd: 0,
            saved_usd: 0,
          },
        ],
      },
    });

    expect(await screen.findByText("No step has asked a model in its runs yet.")).toBeVisible();
  });

  it("offers to run it", async () => {
    workflowPage();

    expect(await screen.findByRole("link", { name: "Run" })).toHaveAttribute(
      "href",
      `/workflows/${WORKFLOW_DETAIL.id}/run`,
    );
  });

  it("lists its interrupted runs above its finished ones, on its Runs tab", async () => {
    renderAt(<App />, {
      path: `/workflows/${WORKFLOW_DETAIL.id}/runs`,
      answers: {
        ...ANSWERS,
        [`${WORKFLOW_PATH}/interrupted?limit=20`]: [200, { items: [INTERRUPTED] }],
      },
    });

    const interrupted = await screen.findByRole("heading", { name: "Interrupted runs" });
    const finished = screen.getByRole("heading", { level: 2, name: "Runs" });

    expect(
      interrupted.compareDocumentPosition(finished) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("lists its runs, newest first, each opening the run, on its Runs tab", async () => {
    renderAt(<App />, {
      path: `/workflows/${WORKFLOW_DETAIL.id}/runs`,
      answers: {
        ...ANSWERS,
        [`${WORKFLOW_PATH}/runs?limit=20`]: [
          200,
          {
            items: [
              RUN_SUMMARY,
              {
                ...RUN_SUMMARY,
                run_id: "b1000000-0000-4000-8000-000000000002",
                invocation_id: "f1000000-0000-4000-8000-000000000001",
                succeeded: false,
                error: {
                  code: "workflow_execution_failed",
                  step_id: null,
                  exception_type: "ModelError",
                  message: "The model refused.",
                },
              },
            ],
          },
        ],
      },
    });
    const runs = within(await screen.findByRole("region", { name: "Runs" }));
    const links = await runs.findAllByRole("link");

    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", `/runs/${RUN_SUMMARY.run_id}`);
    expect(links[0]).toHaveTextContent("Succeeded");
    expect(links[0]).toHaveTextContent("2.5 s · revision 3");
    expect(links[1]).toHaveTextContent("Failed");
    expect(links[1]).toHaveTextContent("Production");
    expect(links[1]).toHaveTextContent("The model refused.");
  });

  it("labels each run on its Runs tab", async () => {
    renderAt(<App />, {
      path: `/workflows/${WORKFLOW_DETAIL.id}/runs`,
      answers: {
        ...ANSWERS,
        [`${WORKFLOW_PATH}/runs?limit=20`]: [
          200,
          {
            items: [
              { ...RUN_SUMMARY, sensitivity: "restricted" },
              { ...RUN_SUMMARY, run_id: "b1000000-0000-4000-8000-000000000002" },
            ],
          },
        ],
      },
    });
    const links = await within(await screen.findByRole("region", { name: "Runs" })).findAllByRole(
      "link",
    );

    expect(within(entryOf(links, 0)).getByText("Restricted")).toBeVisible();
    expect(within(entryOf(links, 1)).getByText("Internal")).toBeVisible();
  });

  it("says on its Runs tab when it has no runs yet", async () => {
    workflowPage("/runs");

    expect(
      await screen.findByText(
        "No runs yet. Run it, and each run is kept here with what every step did.",
      ),
    ).toBeVisible();
  });

  it("offers to edit it", async () => {
    workflowPage();

    expect(await screen.findByRole("link", { name: "Edit" })).toHaveAttribute(
      "href",
      `/workflows/${WORKFLOW_DETAIL.id}/edit`,
    );
    expect(screen.queryByText("Your unsaved edits are kept.")).toBeNull();
  });

  it("offers to go on editing it when its edits are kept", async () => {
    saveDraft(window.localStorage, WORKFLOW_DETAIL.id, { document: {}, base: 3 });
    workflowPage();

    expect(await screen.findByRole("link", { name: "Continue editing" })).toHaveAttribute(
      "href",
      `/workflows/${WORKFLOW_DETAIL.id}/edit`,
    );
    expect(screen.getByText("Your unsaved edits are kept.")).toBeVisible();
  });

  it("shows its name, description, version, revision and digest", async () => {
    workflowPage();

    expect(await screen.findByRole("heading", { level: 1, name: "summarize" })).toBeVisible();
    expect(screen.getByText("Summarize a text in one sentence.")).toBeVisible();
    expect(screen.getByText("3 of 3")).toBeVisible();
    const digest = WORKFLOW_DETAIL.revision.content_digest;

    expect(screen.getByText(digest.slice(0, 12))).toHaveAttribute("title", digest);
    expect(screen.queryByText("This is revision 3")).toBeNull();
  });

  it("links back to the list it belongs to", async () => {
    workflowPage();
    const crumbs = await screen.findByRole("navigation", { name: "Breadcrumb" });

    expect(within(crumbs).getByRole("link", { name: "Workflows" })).toHaveAttribute(
      "href",
      "/workflows",
    );
  });

  it("shows the command for exactly this revision, on the editor's database", async () => {
    workflowPage();
    await screen.findByRole("heading", { level: 1, name: "summarize" });

    expect(await screen.findByText(COMMANDS.prefix.trim())).toBeVisible();
    expect(screen.getByText(WORKFLOW_DETAIL.command)).toBeVisible();
  });

  it("shows its steps and its document", async () => {
    workflowPage();

    expect(await screen.findByRole("heading", { level: 2, name: "Steps" })).toBeVisible();
    expect(screen.getByRole("heading", { level: 3, name: "Review security" })).toBeVisible();
    expect(screen.getByRole("heading", { level: 2, name: "Document" })).toBeVisible();
  });

  it("lists every revision, marking the one shown and the latest", async () => {
    workflowPage();
    const history = await screen.findByRole("navigation", { name: "Revisions" });
    const links = within(await within(history).findByRole("list")).getAllByRole("link");

    expect(links.map((link) => link.textContent)).toEqual([
      expect.stringContaining("Revision 3latest"),
      expect.stringContaining("same as 1"),
      expect.stringContaining("Revision 1"),
    ]);
    expect(links[0]).toHaveAttribute("aria-current", "page");
    expect(links[0]).toHaveAttribute("href", `/workflows/${WORKFLOW_DETAIL.id}`);
    expect(links[2]).toHaveAttribute("href", `/workflows/${WORKFLOW_DETAIL.id}?revision=1`);
  });

  it("opens an earlier revision from its address, and says how to get to the latest", async () => {
    workflowPage("?revision=1");

    expect(await screen.findByText("This is revision 1")).toBeVisible();
    expect(screen.getByText("1 of 3")).toBeVisible();
    expect(screen.getByText(FIRST_REVISION.command)).toBeVisible();

    fireEvent.click(screen.getByRole("link", { name: "Show the latest" }));

    expect(await screen.findByText("3 of 3")).toBeVisible();
  });

  it("says when there is no such workflow", async () => {
    renderAt(<App />, {
      path: "/workflows/nope",
      answers: {
        ...SERVER,
        "/api/workflows/nope": [
          422,
          { error: { code: "invalid_argument", message: "'nope' is not a workflow id." } },
        ],
      },
    });

    const alert = await screen.findByRole("alert");

    expect(alert).toHaveTextContent("No workflow at this address");
    expect(alert).toHaveTextContent("'nope' is not a workflow id.");
    expect(within(alert).getByRole("link", { name: "Back to workflows" })).toHaveAttribute(
      "href",
      "/workflows",
    );
  });

  it("says when the server could not load it", async () => {
    renderAt(<App />, {
      path: `/workflows/${WORKFLOW_DETAIL.id}`,
      answers: {
        ...SERVER,
        [WORKFLOW_PATH]: [503, { error: { code: "instance_closed", message: "Closed." } }],
      },
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load this workflow");
  });
});

describe("a component's download", () => {
  it("is Azathoth's export of the revision the page shows", async () => {
    workflowPage("?revision=1");

    expect(await screen.findByRole("link", { name: "Download" })).toHaveAttribute(
      "href",
      `${WORKFLOW_PATH}/export?revision=1`,
    );
  });

  it("is of one exact tool version", async () => {
    renderAt(<App />, { path: `/tools/${TOOL_DETAIL.id}/versions/1.0.0`, answers: ANSWERS });

    expect(await screen.findByRole("link", { name: "Download" })).toHaveAttribute(
      "href",
      `/api/tools/${TOOL_DETAIL.id}/versions/1.0.0/export?revision=1`,
    );
  });

  it("says a restricted benchmark's file holds restricted data", async () => {
    const path = `/api/benchmarks/${BENCHMARK_DETAIL.id}`;

    renderAt(<App />, {
      path: `/benchmarks/${BENCHMARK_DETAIL.id}/document`,
      answers: { ...ANSWERS, [path]: [200, { ...BENCHMARK_DETAIL, sensitivity: "restricted" }] },
    });

    expect(await screen.findByText(/This document holds restricted data/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Download" })).toHaveAttribute(
      "href",
      `${path}/export?revision=${String(BENCHMARK_DETAIL.revision.number)}`,
    );
  });

  it("says nothing of restricted data for a benchmark without any", async () => {
    renderAt(<App />, { path: `/benchmarks/${BENCHMARK_DETAIL.id}/document`, answers: ANSWERS });

    expect(await screen.findByRole("link", { name: "Download" })).toBeVisible();
    expect(screen.queryByText(/holds restricted data/)).toBeNull();
  });
});

describe("a tool version's page", () => {
  it("shows its fields, implementation and tests", async () => {
    renderAt(<App />, {
      path: `/tools/${TOOL_DETAIL.id}/versions/1.0.0`,
      answers: ANSWERS,
    });

    expect(await screen.findByRole("heading", { level: 1, name: "count_words" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Inputs" })).toHaveTextContent("textrequired");
    expect(screen.getByRole("region", { name: "Outputs" })).toHaveTextContent(
      "Its output schema names no fields.",
    );
    expect(screen.getByRole("region", { name: "Implementations" })).toHaveTextContent(
      "Version 1.0.0, python, starts at run",
    );
    expect(screen.getByRole("region", { name: "Tests" })).toHaveTextContent("counts two words");
  });

  it("names every version of the tool, the one shown current", async () => {
    renderAt(<App />, {
      path: `/tools/${TOOL_DETAIL.id}/versions/1.0.0`,
      answers: ANSWERS,
    });

    const versions = await screen.findByRole("navigation", { name: "Versions" });
    const shown = within(versions).getByRole("link", { name: "1.0.0" });
    const other = within(versions).getByRole("link", { name: "1.1.0" });

    expect(shown).toHaveAttribute("aria-current", "page");
    expect(other).not.toHaveAttribute("aria-current");
    expect(other).toHaveAttribute("href", `/tools/${TOOL_DETAIL.id}/versions/1.1.0`);
  });

  it("still shows its own version when its versions can't be read", async () => {
    renderAt(<App />, {
      path: `/tools/${TOOL_DETAIL.id}/versions/1.0.0`,
      answers: {
        ...ANSWERS,
        [`/api/tools/${TOOL_DETAIL.id}/versions`]: [
          503,
          { error: { code: "instance_closed", message: "Closed." } },
        ],
      },
    });

    expect(await screen.findByRole("heading", { level: 1, name: "count_words" })).toBeVisible();
    expect(screen.queryByRole("navigation", { name: "Versions" })).toBeNull();
  });
});

describe("a benchmark's document", () => {
  it("shows its cases", async () => {
    renderAt(<App />, { path: `/benchmarks/${BENCHMARK_DETAIL.id}/document`, answers: ANSWERS });

    const cases = await screen.findByRole("region", { name: "Cases" });

    expect(cases).toHaveTextContent("2 cases");
    expect(cases).toHaveTextContent("that is not dead which can eternal lie");
    expect(cases).toHaveTextContent("semantic");
  });

  it("hides a restricted case's input and expected output until they are shown", async () => {
    const restricted = {
      ...BENCHMARK_DETAIL,
      sensitivity: "restricted",
      document: {
        ...BENCHMARK_DETAIL.document,
        cases: [
          {
            id: "case-3",
            input: "a patient's chart",
            expected: { value: "a summary", comparison: "exact" },
            metadata: {},
            sensitivity: "restricted",
          },
          ...BENCHMARK_DOCUMENT.cases,
        ],
      },
    };

    renderAt(<App />, {
      path: `/benchmarks/${BENCHMARK_DETAIL.id}/document`,
      answers: { ...ANSWERS, [`/api/benchmarks/${BENCHMARK_DETAIL.id}`]: [200, restricted] },
    });

    const cases = within(await screen.findByRole("region", { name: "Cases" }));

    expect(cases.queryByText("a patient's chart")).toBeNull();
    expect(cases.getByText("that is not dead which can eternal lie")).toBeVisible();

    fireEvent.click(cases.getByRole("button", { name: "Show it" }));

    expect(cases.getByText("a patient's chart")).toBeVisible();
    expect(cases.getByText("a summary")).toBeVisible();
  });

  it("labels the benchmark, and each case, an unlabelled one as internal", async () => {
    renderAt(<App />, { path: `/benchmarks/${BENCHMARK_DETAIL.id}/document`, answers: ANSWERS });

    const cases = within(await screen.findByRole("region", { name: "Cases" }));
    const rows = cases.getAllByRole("row");

    expect(cases.getByRole("columnheader", { name: "Label" })).toBeVisible();
    expect(within(entryOf(rows, 1)).getByText("Internal")).toBeVisible();
    expect(within(entryOf(rows, 2)).getByText("Public")).toBeVisible();
    expect(cases.getByText(/The benchmark is labelled/)).toHaveTextContent(
      "The benchmark is labelled Internal, as its most sensitive case is.",
    );
  });
});
