import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import {
  addOutput,
  addStep,
  asList,
  asObject,
  DEFAULT_REQUIREMENTS,
  setStepName,
  stepsOf,
  type JsonObject,
  type JsonValue,
} from "../editing";
import type { ComponentDetail, ModelSummary, ToolSummary } from "../api/types";
import type { Problem } from "../problems";
import { uuid, VALID_DOCUMENT } from "../test/documents";
import { answering, LARGE_MODEL, LISTED_AT, SERVER, serving, TOOL, urlOf } from "../test/instances";
import { renderAt } from "../test/render";
import { problemsByStep, type Composing } from "./composing";
import { StepForm } from "./StepForm";

const SELECT = uuid(11);
const SUMMARIZE = uuid(12);

/**
 * A server that answers as the fake one does, and matches the local
 * portfolio's one model, the large one, to requirements that ask for no
 * capability, as Azathoth would.
 */
const matching: typeof fetch = (input, init) => {
  if (urlOf(input).pathname !== "/api/models/matching") {
    return serving(SERVER)(input, init);
  }

  const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as {
    readonly requirements?: { readonly required_capabilities?: readonly string[] };
  };
  const asked = body.requirements?.required_capabilities ?? [];

  return answering(200, { items: asked.length === 0 ? [LARGE_MODEL] : [] })(input, init);
};

/** Opens one step's form on a document the form changes, recording each change's group. */
function open(
  id: string,
  start: JsonObject = VALID_DOCUMENT,
  found: readonly Problem[] = [],
  fetcher: typeof fetch = matching,
) {
  let latest = start;
  const groups: (string | null)[] = [];

  function Harness() {
    const [document, setDocument] = useState(start);
    const composing: Composing = {
      problems: problemsByStep(found),
      change: (edit, group) => {
        groups.push(group ?? null);
        setDocument((current) => edit(current));
      },
      newId: () => uuid(99),
      document,
    };

    latest = document;
    return <StepForm composing={composing} id={id} />;
  }

  renderAt(<Harness />, { fetcher });

  const step = (at = id): JsonObject => stepsOf(latest).find((each) => each.id === at) ?? {};

  return { document: () => latest, step, groups };
}

/** Returns the document with the prompt step always running on one model, at an effort if given. */
function fixedTo(provider: string, model: string, effort?: string): JsonObject {
  return {
    ...VALID_DOCUMENT,
    steps: stepsOf(VALID_DOCUMENT).map((each) =>
      each.id === SUMMARIZE
        ? {
            ...each,
            specification: {
              ...asObject(each.specification),
              model_selection: { provider, model, ...(effort === undefined ? {} : { effort }) },
            },
          }
        : each,
    ),
  };
}

/** The large model, taking a low and a high effort. */
const THINKING = { ...LARGE_MODEL, efforts: ["low", "high"] };

/**
 * Returns what Azathoth matches for requirements: the large model itself, or,
 * when they ask for efforts, its variants at those it takes (ADR 0155).
 */
function matchedBy(body: JsonObject): ModelSummary[] {
  const requirements = asObject(body.requirements);
  const asked = asList(requirements.efforts);

  return asked.length === 0
    ? [THINKING]
    : THINKING.efforts
        .filter((effort) => asked.includes(effort))
        .map((effort) => ({ ...THINKING, identifier: `${THINKING.identifier}@${effort}`, effort }));
}

/** A server whose providers serve the large model at its efforts, and matches it as Azathoth does. */
const thinking: typeof fetch = (input, init) => {
  const path = urlOf(input).pathname;

  if (path === "/api/models") {
    return answering(200, { items: [THINKING], listed_at: LISTED_AT })(input, init);
  }
  if (path === "/api/models/matching") {
    const body = asObject(
      JSON.parse(typeof init?.body === "string" ? init.body : "{}") as JsonValue,
    );

    return answering(200, { items: matchedBy(body) })(input, init);
  }
  return serving(SERVER)(input, init);
};

function textbox(name: string): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>("textbox", { name });
}

function choice(name: string): HTMLSelectElement {
  return screen.getByRole<HTMLSelectElement>("combobox", { name });
}

function type(field: HTMLElement, value: string): void {
  fireEvent.change(field, { target: { value } });
}

describe("StepForm for a prompt step", () => {
  it("names and describes the step, and what it says as it runs, each field undone as one", () => {
    const { step, groups } = open(SUMMARIZE);

    type(textbox("Its name"), "Summarize it");
    type(textbox("Its name"), "Summarize it all");
    type(textbox("What it does"), "In one line.");
    type(textbox("Says as it runs"), "");

    expect(step()).toMatchObject({
      specification: { metadata: { name: "Summarize it all", description: "In one line." } },
    });
    expect(step()).not.toHaveProperty("message");
    expect(groups).toEqual([
      `${SUMMARIZE}.name`,
      `${SUMMARIZE}.name`,
      `${SUMMARIZE}.description`,
      `${SUMMARIZE}.message`,
    ]);
  });

  it("lights the prompt's variables, and binds one to a new input", () => {
    const { step } = open(SUMMARIZE);

    type(textbox("Asks"), "Summarize {ticket} for {reader}.");

    const variables = screen.getByRole("list", { name: "Its variables" });

    expect(within(variables).getByText("an input")).toBeInTheDocument();
    expect(document.querySelector('mark[data-bound="true"]')).toHaveTextContent("{ticket}");
    expect(document.querySelector('mark[data-bound="false"]')).toHaveTextContent("{reader}");

    fireEvent.click(within(variables).getByRole("button", { name: "+ reader as an input" }));

    expect(step()).toMatchObject({
      inputs: [
        { name: "ticket" },
        {
          name: "reader",
          source: { event_type: "workflow.input.received", field_name: "input" },
        },
      ],
      specification: {
        template: {
          bindings: [
            { variable_name: "ticket", input_name: "ticket" },
            { variable_name: "reader", input_name: "reader" },
          ],
        },
      },
    });
    expect(document.querySelector('mark[data-bound="false"]')).toBeNull();
  });

  it("reads a new input from a step's output of the variable's name, when one writes it", () => {
    const { step } = open(SUMMARIZE);

    type(textbox("Asks"), "{ticket} is {length} long.");
    fireEvent.click(screen.getByRole("button", { name: "+ length as an input" }));

    expect(step().inputs).toContainEqual({
      name: "length",
      source: { producer_step_id: SELECT, name: "length" },
    });
  });

  it("answers in text or in JSON", () => {
    const { step } = open(SUMMARIZE);
    const json = screen.getByRole("button", { name: "JSON" });

    expect(screen.getByRole("button", { name: "Text" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(json);

    expect(step()).toMatchObject({ specification: { output_format: "json" } });
    expect(json).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Text" }));

    expect(asObject(step().specification)).not.toHaveProperty("output_format");
  });

  it("changes what its model needs", () => {
    const { step } = open(SUMMARIZE);
    const context = screen.getByRole("spinbutton", { name: "Context of at least" });

    fireEvent.click(screen.getByRole("checkbox", { name: "Vision" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Tool use" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Vision" }));
    type(context, "128000");
    type(screen.getByRole("spinbutton", { name: "Output at most" }), "2.5");
    fireEvent.click(screen.getByRole("checkbox", { name: "Only models whose prices are known" }));

    expect(step()).toMatchObject({
      specification: {
        model_selection: {
          requirements: {
            required_capabilities: ["tool_use"],
            minimum_context_window_tokens: 128000,
            maximum_output_usd_per_million_tokens: 2.5,
            require_known_pricing: true,
          },
        },
      },
    });

    type(context, "");

    expect(step()).toMatchObject({
      specification: { model_selection: { requirements: { minimum_context_window_tokens: null } } },
    });
  });

  it("says which model a step always runs on", () => {
    open(SUMMARIZE, fixedTo("openrouter", "acme/large"));

    expect(screen.getByText("Always acme/large, from openrouter.")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Vision" })).toBeNull();
  });

  it("names the models of the local portfolio that meet its needs, and counts the rest", async () => {
    open(SUMMARIZE);

    expect(
      await screen.findByText("1 model in your local portfolio meets these needs:"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Acme Large" })).toHaveAttribute(
      "href",
      "/models/openrouter/acme/large",
    );
    expect(screen.getByRole("link", { name: "2 more your providers serve" })).toHaveAttribute(
      "href",
      "/models",
    );

    fireEvent.click(screen.getByRole("checkbox", { name: "Streaming" }));

    expect(
      await screen.findByText(
        "No model in your local portfolio meets these needs, so it can't run here yet.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "1 more your providers serve" })).toHaveAttribute(
      "href",
      "/models?can=streaming",
    );

    fireEvent.click(screen.getByRole("checkbox", { name: "Vision" }));

    expect(
      await screen.findByText("Nor does any model your providers serve now."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /more your providers serve/ })).toBeNull();
  });

  it("says whether the one model a step always runs on is served, and held locally", async () => {
    open(SUMMARIZE, fixedTo("openrouter", "acme/small:free"));

    expect(await screen.findByRole("link", { name: "Acme Small (free)" })).toHaveAttribute(
      "href",
      "/models/openrouter/acme/small%3Afree",
    );
    expect(
      screen.getByText(/is served now\. It isn't in your local portfolio/),
    ).toBeInTheDocument();
  });

  it("always uses one model of the portfolio that meets its needs, once it is chosen", async () => {
    const { step } = open(SUMMARIZE);

    type(
      await screen.findByRole("combobox", { name: "Or always use one of them" }),
      LARGE_MODEL.identifier,
    );

    expect(asObject(step().specification).model_selection).toEqual({
      provider: "openrouter",
      model: "acme/large",
    });
    expect(screen.getByText("Always acme/large, from openrouter.")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Vision" })).toBeNull();
  });

  it("changes the one model a step always uses to another in the local portfolio", async () => {
    const { step } = open(SUMMARIZE, fixedTo("openrouter", "acme/gone"));
    expect(await screen.findByRole("option", { name: "Acme Large" })).toBeInTheDocument();

    const always = screen.getByRole<HTMLSelectElement>("combobox", { name: "Always use" });

    expect(always).toHaveValue("openrouter/acme/gone");
    expect([...always.options].map((option) => option.textContent)).toEqual([
      "openrouter/acme/gone",
      "Acme Large",
    ]);

    type(always, LARGE_MODEL.identifier);

    expect(asObject(step().specification).model_selection).toEqual({
      provider: "openrouter",
      model: "acme/large",
    });
  });

  it("goes back to choosing its model by needs, from the needs a new step has", () => {
    const { step } = open(SUMMARIZE, fixedTo("openrouter", "acme/large"));

    fireEvent.click(screen.getByRole("button", { name: "Choose by needs instead" }));

    expect(asObject(step().specification).model_selection).toEqual({
      requirements: DEFAULT_REQUIREMENTS,
    });
    expect(screen.getByRole("checkbox", { name: "Vision" })).not.toBeChecked();
  });

  it("offers each effort a model takes, and always uses the model at the one chosen", async () => {
    const { step } = open(SUMMARIZE, fixedTo("openrouter", "acme/large"), [], thinking);
    const always = choice("Always use");

    expect(await screen.findByRole("option", { name: "Acme Large, low effort" })).toBeVisible();
    expect([...always.options].map((option) => option.textContent)).toEqual([
      "Acme Large",
      "Acme Large, low effort",
      "Acme Large, high effort",
    ]);

    type(always, "openrouter/acme/large@high");

    expect(asObject(step().specification).model_selection).toEqual({
      provider: "openrouter",
      model: "acme/large",
      effort: "high",
    });
    expect(screen.getByText("Always acme/large, from openrouter, at high effort.")).toBeVisible();
    expect(always).toHaveValue("openrouter/acme/large@high");

    type(always, LARGE_MODEL.identifier);

    expect(asObject(step().specification).model_selection).toEqual({
      provider: "openrouter",
      model: "acme/large",
    });
  });

  it("fixes a step on a model that meets its needs at the effort chosen", async () => {
    const { step } = open(SUMMARIZE, VALID_DOCUMENT, [], thinking);

    type(
      await screen.findByRole("combobox", { name: "Or always use one of them" }),
      "openrouter/acme/large@low",
    );

    expect(asObject(step().specification).model_selection).toEqual({
      provider: "openrouter",
      model: "acme/large",
      effort: "low",
    });
  });

  it("replays its model's recorded answers, keeping as many as asked, and stops", () => {
    const { step } = open(SUMMARIZE);
    const replays = screen.getByRole("checkbox", { name: "Replay its model's recorded answers" });

    expect(replays).not.toBeChecked();
    expect(screen.getByText("It asks its model every time it runs.")).toBeVisible();

    fireEvent.click(replays);

    expect(step().replay).toEqual({ slots: 9, scope: "model" });
    expect(screen.getByRole("spinbutton", { name: "Answers it keeps" })).toHaveValue(9);
    expect(
      screen.getByText(/Once it holds 9, it replays 9 times in 10, and otherwise asks its model/),
    ).toBeVisible();

    type(screen.getByRole("spinbutton", { name: "Answers it keeps" }), "4");
    type(choice("Whose answers"), "step");

    expect(step().replay).toEqual({ slots: 4, scope: "step" });

    type(screen.getByRole("spinbutton", { name: "Answers it keeps" }), "1500");

    expect(step().replay).toEqual({ slots: 999, scope: "step" });

    type(screen.getByRole("spinbutton", { name: "Answers it keeps" }), "0");

    expect(screen.getByText(/With 0 it never replays/)).toBeVisible();

    fireEvent.click(replays);

    expect(step()).not.toHaveProperty("replay");
  });

  it("asks its model for efforts, and for none once none is checked", () => {
    const { step } = open(SUMMARIZE);
    const requirements = () =>
      asObject(asObject(asObject(step().specification).model_selection).requirements);

    fireEvent.click(screen.getByRole("checkbox", { name: "High" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Low" }));

    expect(requirements().efforts).toEqual(["low", "high"]);
    expect(screen.getByRole("group", { name: "Efforts" })).toBeVisible();

    fireEvent.click(screen.getByRole("checkbox", { name: "High" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Low" }));

    expect(requirements()).not.toHaveProperty("efforts");
  });

  it("lists the models that meet its needs at each effort asked, and fixes one", async () => {
    const { step } = open(SUMMARIZE, VALID_DOCUMENT, [], thinking);

    fireEvent.click(screen.getByRole("checkbox", { name: "Low" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Medium" }));

    const low = await screen.findByRole("link", { name: "Acme Large, low effort" });

    expect(low).toHaveAttribute("href", "/models/openrouter/acme/large");
    expect(screen.getByText("1 model in your local portfolio meets these needs:")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Acme Large" })).toBeNull();

    const one = choice("Or always use one of them");

    expect([...one.options].map((option) => option.textContent)).toEqual([
      "Whichever meets these needs",
      "Acme Large, low effort",
    ]);

    type(one, "openrouter/acme/large@low");

    expect(asObject(step().specification).model_selection).toEqual({
      provider: "openrouter",
      model: "acme/large",
      effort: "low",
    });
  });

  it("says when the model a step always runs on doesn't take the effort it asks for", async () => {
    open(SUMMARIZE, fixedTo("openrouter", "acme/large", "medium"), [], thinking);

    expect(
      await screen.findByText(/It doesn't take medium effort, so the step can't run on it\./),
    ).toBeVisible();
    expect(choice("Always use")).toHaveValue("openrouter/acme/large@medium");
    expect(screen.getByRole("option", { name: "openrouter/acme/large@medium" })).toBeVisible();
  });

  it("says when the one model a step always runs on is not served", async () => {
    open(SUMMARIZE, fixedTo("openrouter", "acme/gone"));

    expect(await screen.findByText("Your providers don't serve it now.")).toBeInTheDocument();
  });

  it("lists what is wrong with the step", () => {
    open(SUMMARIZE, VALID_DOCUMENT, [
      { step: SUMMARIZE, message: "Prompt › text can’t be empty." },
      { step: SELECT, message: "Not this step's." },
    ]);

    expect(screen.getByRole("list", { name: "What to fix" })).toHaveTextContent(
      "Prompt › text can’t be empty.",
    );
    expect(screen.getByRole("list", { name: "What to fix" })).not.toHaveTextContent(
      "Not this step's.",
    );
  });

  it("edits the step as JSON under Advanced, keeping its id", () => {
    const { step, groups } = open(SUMMARIZE);
    const json = screen.getByLabelText<HTMLTextAreaElement>("This step as JSON");
    const written = JSON.parse(json.value) as JsonObject;

    expect(written).toEqual(step());

    type(json, JSON.stringify({ ...written, id: uuid(98), confidence: "summary" }));

    expect(step()).toMatchObject({ id: SUMMARIZE, confidence: "summary" });
    expect(groups).toEqual([`${SUMMARIZE}.json`]);
  });

  it("shows its ids under Advanced", () => {
    open(SUMMARIZE);

    expect(screen.getByText(SUMMARIZE)).toBeInTheDocument();
    expect(screen.getByText(uuid(22))).toBeInTheDocument();
  });
});

describe("StepForm for a tool step", () => {
  it("offers no replay: a tool may send, write or delete", () => {
    open(SELECT);

    expect(
      screen.queryByRole("checkbox", { name: "Replay its model's recorded answers" }),
    ).toBeNull();
  });

  it("chooses the tool from the instance's tools, and says when it has none of the name", async () => {
    const { step } = open(SELECT);

    expect(screen.getByRole("combobox", { name: "Tool" })).toHaveValue("json_select");
    expect(await screen.findByText("Your instance has no tool of this name.")).toBeInTheDocument();
    expect(document.querySelector("datalist option[value='count_words']")).not.toBeNull();

    type(screen.getByRole("combobox", { name: "Tool" }), "count_words");
    type(screen.getByRole("combobox", { name: "Version" }), "");

    expect(step()).toMatchObject({
      specification: { requirement: { name: "count_words", version: null, runtime: "process" } },
    });
    expect(screen.queryByText("Your instance has no tool of this name.")).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Its name" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Asks" })).toBeNull();
  });
});

// Where a composition tool's children run (ADR 0022)

const ISOLATION = "Run each child in its own process";

/** Returns a version of `run_workflow`, which may run its children in process. */
function runWorkflow(version: string): ToolSummary {
  return {
    ...TOOL,
    id: "c1000000-0000-4000-8000-000000000001",
    name: "run_workflow",
    version,
    implementation_count: 2,
    test_case_count: 0,
    command: `azathoth tool show c1000000-0000-4000-8000-000000000001 --version ${version}`,
  };
}

/** Returns a tool version's detail, its implementations on the given runtimes. */
function detailOf(tool: ToolSummary, runtimes: readonly string[]): ComponentDetail {
  return {
    ...tool,
    latest_number: 1,
    document: {
      definition: { id: tool.id, name: tool.name, version: tool.version },
      implementations: runtimes.map((runtime) => ({ runtime })),
      test_cases: [],
    },
  };
}

/** Returns where the editor's server serves one tool version's detail. */
function detailPathOf(tool: ToolSummary): string {
  return `/api/tools/${tool.id}/versions/${tool.version}`;
}

/**
 * A server whose instance holds these tool versions, each serving its detail
 * with the given runtimes, or refusing it when given none. Every path asked
 * for is recorded.
 */
function toolServer(
  versions: readonly (readonly [ToolSummary, readonly string[] | null])[],
  asked: string[] = [],
): typeof fetch {
  const answers: Record<string, readonly [number, unknown]> = {
    ...SERVER,
    "/api/tools": [200, { items: [TOOL, ...versions.map(([tool]) => tool)] }],
  };

  for (const [tool, runtimes] of versions) {
    answers[detailPathOf(tool)] =
      runtimes === null
        ? [500, { error: { code: "internal", message: "The tool could not be read." } }]
        : [200, detailOf(tool, runtimes)];
  }

  const answer = serving(answers);

  return (input, init) => {
    asked.push(urlOf(input).pathname);

    return answer(input, init);
  };
}

/** Returns the document with the tool step running a tool at a version and runtime. */
function runningTool(name: string, version: string | null, runtime: string | null): JsonObject {
  return {
    ...VALID_DOCUMENT,
    steps: stepsOf(VALID_DOCUMENT).map((each) =>
      each.id === SELECT
        ? { ...each, specification: { requirement: { name, version, runtime } } }
        : each,
    ),
  };
}

/** The runtime the tool step names. */
function runtimeOf(step: JsonObject): JsonValue | undefined {
  return asObject(asObject(step.specification).requirement).runtime;
}

describe("StepForm for a tool that can run its children in process", () => {
  const BOTH = ["process", "workflow"];

  it("asks whether each child gets its own process, in place of the runtime", async () => {
    open(
      SELECT,
      runningTool("run_workflow", "1.0.0", null),
      [],
      toolServer([[runWorkflow("1.0.0"), BOTH]]),
    );

    const isolation = await screen.findByRole("checkbox", { name: ISOLATION });

    expect(isolation).not.toBeChecked();
    expect(screen.queryByRole("textbox", { name: "Runtime" })).toBeNull();
    expect(
      screen.getByText(
        "A child in its own process can't take this workflow down with it, but it starts " +
          "slower and reaches only what its tool grants it.",
      ),
    ).toBeInTheDocument();
  });

  it("names the process runtime when checked, and no runtime when cleared", async () => {
    const { step, groups } = open(
      SELECT,
      runningTool("run_workflow", "1.0.0", "process"),
      [],
      toolServer([[runWorkflow("1.0.0"), BOTH]]),
    );

    const isolation = await screen.findByRole("checkbox", { name: ISOLATION });

    expect(isolation).toBeChecked();

    fireEvent.click(isolation);

    expect(runtimeOf(step())).toBeNull();
    expect(isolation).not.toBeChecked();

    fireEvent.click(isolation);

    expect(runtimeOf(step())).toBe("process");
    expect(groups).toEqual([`${SELECT}.runtime`, `${SELECT}.runtime`]);
  });

  it("shows a step naming the in-process runtime cleared, and clears it to none", async () => {
    const { step } = open(
      SELECT,
      runningTool("run_workflow", "1.0.0", "workflow"),
      [],
      toolServer([[runWorkflow("1.0.0"), BOTH]]),
    );

    const isolation = await screen.findByRole("checkbox", { name: ISOLATION });

    expect(isolation).not.toBeChecked();

    fireEvent.click(isolation);

    expect(runtimeOf(step())).toBe("process");

    fireEvent.click(isolation);

    expect(runtimeOf(step())).toBeNull();
  });

  it("asks by the latest version when the step names none", async () => {
    const asked: string[] = [];

    open(
      SELECT,
      runningTool("run_workflow", null, null),
      [],
      toolServer(
        [
          [runWorkflow("1.9.0"), ["process"]],
          [runWorkflow("1.10.0"), BOTH],
        ],
        asked,
      ),
    );

    expect(await screen.findByRole("checkbox", { name: ISOLATION })).not.toBeChecked();
    expect(asked).toContain(detailPathOf(runWorkflow("1.10.0")));
    expect(asked).not.toContain(detailPathOf(runWorkflow("1.9.0")));
  });

  it("keeps the runtime for a tool with one way to run", async () => {
    const asked: string[] = [];
    const tool = runWorkflow("1.0.0");

    open(
      SELECT,
      runningTool("run_workflow", "1.0.0", "process"),
      [],
      toolServer([[tool, ["process"]]], asked),
    );

    await waitFor(() => {
      expect(asked).toContain(detailPathOf(tool));
    });

    expect(await screen.findByRole("textbox", { name: "Runtime" })).toHaveValue("process");
    expect(screen.queryByRole("checkbox", { name: ISOLATION })).toBeNull();
  });

  it("keeps the runtime when the tool's detail cannot be read", async () => {
    const asked: string[] = [];
    const tool = runWorkflow("1.0.0");

    open(SELECT, runningTool("run_workflow", "1.0.0", null), [], toolServer([[tool, null]], asked));

    await waitFor(() => {
      expect(asked).toContain(detailPathOf(tool));
    });

    expect(screen.getByRole("textbox", { name: "Runtime" })).toHaveValue("");
    expect(screen.queryByRole("checkbox", { name: ISOLATION })).toBeNull();
  });

  it("asks nothing for a tool the instance does not have", () => {
    open(SELECT, runningTool("map_workflow", null, null), [], toolServer([]));

    expect(screen.getByRole("textbox", { name: "Runtime" })).toHaveValue("");
    expect(screen.queryByRole("checkbox", { name: ISOLATION })).toBeNull();
  });
});

describe("StepForm's inputs", () => {
  it("renames an input, and the prompt's binding with it", () => {
    const { step } = open(SUMMARIZE);

    type(textbox("Input name"), "tickets");

    expect(step()).toMatchObject({
      inputs: [{ name: "tickets", source: { producer_step_id: SELECT, name: "text" } }],
      specification: {
        template: { bindings: [{ variable_name: "ticket", input_name: "tickets" }] },
      },
    });
  });

  it("reads an input from wherever it is chosen to come from", () => {
    const { step } = open(SUMMARIZE);
    const source = (): JsonObject => asObject(asList(step().inputs)[0]);

    expect(choice("Where ticket comes from")).toHaveValue("step");
    expect(choice("The output ticket reads")).toHaveValue(`${SELECT}\ntext`);

    fireEvent.change(choice("The output ticket reads"), { target: { value: `${SELECT}\nlength` } });
    expect(source().source).toEqual({ producer_step_id: SELECT, name: "length" });

    fireEvent.change(choice("Where ticket comes from"), { target: { value: "input" } });
    expect(source().source).toEqual({
      event_type: "workflow.input.received",
      field_name: "input",
    });

    fireEvent.change(choice("Where ticket comes from"), { target: { value: "context" } });
    expect(source().source).toEqual({ name: "text" });

    fireEvent.change(choice("Where ticket comes from"), { target: { value: "constant" } });
    expect(source().source).toEqual({ value: "" });

    type(textbox("The value of ticket"), '["a"]');
    expect(source().source).toEqual({ value: ["a"] });
    expect(screen.getByText("a list")).toBeInTheDocument();
  });

  it("keeps a constant as it is typed, and shows it as it reads once left", () => {
    const { step } = open(SUMMARIZE);

    fireEvent.change(choice("Where ticket comes from"), { target: { value: "constant" } });

    const field = textbox("The value of ticket");

    type(field, '"quoted"');

    expect(step().inputs).toEqual([{ name: "ticket", source: { value: "quoted" } }]);
    expect(field).toHaveValue('"quoted"');

    fireEvent.blur(field);

    expect(field).toHaveValue("quoted");
  });

  it("runs the step after one it is to read from, when it does not yet", () => {
    const other = uuid(13);
    const start = addOutput(
      setStepName(addStep(VALID_DOCUMENT, "prompt", { step: other }), other, "Other"),
      other,
      "note",
    );
    const { step } = open(SUMMARIZE, start);

    expect(
      within(choice("The output ticket reads")).getByRole("option", {
        name: "Other · note (runs it after)",
      }),
    ).toBeInTheDocument();

    fireEvent.change(choice("The output ticket reads"), { target: { value: `${other}\nnote` } });

    expect(step()).toMatchObject({
      depends_on: [SELECT, other],
      inputs: [{ name: "ticket", source: { producer_step_id: other, name: "note" } }],
    });
  });

  it("adds an input that reads the workflow's input, and removes one", () => {
    const { step } = open(SUMMARIZE);

    fireEvent.click(screen.getByRole("button", { name: "Remove the input ticket" }));

    expect(step()).toMatchObject({ inputs: [], specification: { template: { bindings: [] } } });
    expect(screen.getByText("It takes nothing.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "+ Input" }));

    expect(step()).toMatchObject({
      inputs: [
        { name: "input", source: { event_type: "workflow.input.received", field_name: "input" } },
      ],
    });
  });
});

describe("StepForm's outputs", () => {
  it("renames an output, finds it at a path, and makes it the result", () => {
    const { step, document: current } = open(SELECT);
    const path = textbox("Where text is in the reply");

    expect(path).toHaveValue("value");

    type(path, "choices.0.");

    expect(path).toHaveValue("choices.0.");
    expect(asList(step().outputs)[0]).toEqual({ name: "text", path: ["choices", 0, ""] });

    fireEvent.click(screen.getByRole("button", { name: "Make text the result" }));

    expect(current().result).toEqual({ producer_step_id: SELECT, name: "text" });
    expect(screen.getByText("The workflow's result")).toBeInTheDocument();

    type(screen.getByDisplayValue("text"), "body");

    expect(current().result).toEqual({ producer_step_id: SELECT, name: "body" });
  });

  it("adds an output, and removes one", () => {
    const { step } = open(SUMMARIZE);

    expect(screen.getByText("The workflow's result")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "+ Output" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove the output summary" }));

    expect(step()).toMatchObject({ outputs: [{ name: "output", path: [] }] });
  });
});

describe("StepForm's conditions", () => {
  it("changes what a condition tests, and how", () => {
    const { step } = open(SUMMARIZE);

    expect(choice("The output it tests")).toHaveValue(`${SELECT}\nlength`);
    expect(choice("The test")).toHaveValue("greater_than");

    fireEvent.change(choice("The test"), { target: { value: "less_than_or_equal" } });
    type(textbox("The value it is tested against"), "5");
    fireEvent.change(choice("The output it tests"), { target: { value: `${SELECT}\ntext` } });

    expect(step()).toMatchObject({
      conditions: [
        {
          source: { producer_step_id: SELECT, name: "text" },
          operator: "less_than_or_equal",
          expected: 5,
        },
      ],
    });
  });

  it("adds a condition on the first output it can read, and removes one", () => {
    const { step } = open(SUMMARIZE);

    fireEvent.click(screen.getByRole("button", { name: "Remove the condition on length" }));

    expect(screen.getByText("It always runs.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "+ Condition" }));

    expect(step()).toMatchObject({
      conditions: [
        { source: { producer_step_id: SELECT, name: "text" }, operator: "equal", expected: true },
      ],
    });
  });

  it("offers no condition when no step it could run after writes anything", () => {
    open(SELECT);

    expect(screen.getByRole("button", { name: "+ Condition" })).toBeDisabled();
  });
});

describe("StepForm's failing", () => {
  it("changes how often it tries, how long it waits, and what then", () => {
    const { step } = open(SUMMARIZE);

    type(screen.getByRole("spinbutton", { name: "Tries" }), "3");
    type(screen.getByRole("spinbutton", { name: "First wait" }), "0.5");
    type(screen.getByRole("spinbutton", { name: "At most" }), "");
    fireEvent.change(choice("Once it has failed"), { target: { value: "skip_dependents" } });

    expect(step()).toMatchObject({
      retry_policy: {
        max_attempts: 3,
        initial_delay_seconds: 0.5,
        backoff_multiplier: 2,
        maximum_delay_seconds: null,
      },
      failure_policy: "skip_dependents",
    });
  });

  it("keeps the tries when they are cleared, and asks nothing of waits for one try", () => {
    const { step } = open(SELECT);
    const tries = screen.getByRole("spinbutton", { name: "Tries" });

    expect(screen.queryByRole("spinbutton", { name: "First wait" })).toBeNull();

    type(tries, "");

    expect(step()).toMatchObject({ retry_policy: { max_attempts: 1 } });
  });
});

describe("StepForm's distinct models", () => {
  const CHECK = uuid(13);
  const CHECKING = setStepName(
    addStep(VALID_DOCUMENT, "prompt", { step: CHECK }, [SUMMARIZE]),
    CHECK,
    "Check",
  );

  it("names the other steps that ask a model, and runs on a model other than those checked", () => {
    const { step } = open(CHECK, CHECKING);
    const summarize = screen.getByRole("checkbox", { name: "Summarize" });

    expect(screen.queryByRole("checkbox", { name: "json_select" })).toBeNull();
    expect(summarize).not.toBeChecked();
    expect(
      screen.getByText(/Neither runs on the other's model, whichever names the other/),
    ).toBeVisible();

    fireEvent.click(summarize);

    expect(step().distinct_from).toEqual([SUMMARIZE]);
    expect(summarize).toBeChecked();

    fireEvent.click(summarize);

    expect(step()).not.toHaveProperty("distinct_from");
  });

  it("shows a step that names this one checked and locked, as it holds both ways", () => {
    open(SUMMARIZE, {
      ...CHECKING,
      steps: stepsOf(CHECKING).map((each) =>
        each.id === CHECK ? { ...each, distinct_from: [SUMMARIZE] } : each,
      ),
    });

    const check = screen.getByRole("checkbox", { name: /^Check/ });

    expect(check).toBeChecked();
    expect(check).toBeDisabled();
    expect(screen.getByText("it names this step")).toBeVisible();
  });

  it("says when no other step asks a model", () => {
    open(SUMMARIZE);

    expect(screen.getByText("No other step asks a model.")).toBeVisible();
  });

  it("offers nothing to a tool step, which asks no model", () => {
    open(SELECT, CHECKING);

    expect(screen.queryByText("Run on a model other than")).toBeNull();
  });
});
