import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ProviderStatus, ReplaySummary, WorkflowReplaySummary } from "../api/types";
import { remoteScope } from "../scope";
import { LARGE_MODEL, LISTED_AT, SERVER, type Answers } from "../test/instances";
import { ORIGIN_ANSWERS } from "../test/remotes";
import { renderAt } from "../test/render";
import { SetupPage } from "./SetupPage";

const GUIDES = "https://github.com/EldritchInc/azathoth/blob/main/docs/";

const PROVIDERS: ProviderStatus[] = [
  {
    name: "openrouter",
    enabled: true,
    variables: ["OPENROUTER_API_KEY"],
    guide: `${GUIDES}openrouter.md`,
  },
  {
    name: "local",
    enabled: false,
    variables: ["AZATHOTH_LOCAL_MODELS"],
    guide: `${GUIDES}local-models.md`,
  },
  {
    name: "ollama",
    enabled: true,
    variables: ["AZATHOTH_OLLAMA"],
    guide: `${GUIDES}local-models.md`,
  },
];

const OLLAMA_MODEL = {
  ...LARGE_MODEL,
  identifier: "ollama/qwen3",
  provider: "ollama",
  model: "qwen3",
  display_name: "Qwen3",
  input_usd_per_million_tokens: 0,
  output_usd_per_million_tokens: 0,
  efforts: ["low", "high"],
  authorized: false,
  command: "azathoth model show ollama/qwen3",
};

const ASKING: WorkflowReplaySummary = {
  workflow_id: "9d1f5a3e-7b2c-4e8d-a1f0-6c3b2e9d7a15",
  name: "label tickets",
  configured_runs: 12,
  production_runs: 40,
  steps: 1,
  asked: 14,
  replayed: 38,
  spent_usd: 0.0042,
  unpriced_asked: 0,
  saved_usd: 0.0189,
  unpriced_replayed: 2,
};

/** Azathoth's summary of the workflows given, its totals summed from them. */
function summary(...workflows: WorkflowReplaySummary[]): ReplaySummary {
  return {
    workflows,
    spent_usd: workflows.reduce((total, each) => total + each.spent_usd, 0),
    saved_usd: workflows.reduce((total, each) => total + each.saved_usd, 0),
  };
}

const ANSWERS: Answers = {
  ...SERVER,
  "/api/providers": [200, { items: PROVIDERS }],
  "/api/models": [200, { items: [LARGE_MODEL, OLLAMA_MODEL], listed_at: LISTED_AT }],
  "/api/replays": [
    200,
    summary(ASKING, {
      ...ASKING,
      workflow_id: "w2",
      name: "count words",
      steps: 0,
      asked: 0,
      replayed: 0,
      spent_usd: 0,
      saved_usd: 0,
      unpriced_replayed: 0,
    }),
  ],
};

function section(name: string): HTMLElement {
  return screen.getByRole("region", { name });
}

describe("SetupPage", () => {
  it("names each provider, whether it is on, the variables it reads, and its guide", async () => {
    renderAt(<SetupPage />, { answers: ANSWERS });

    expect(await within(section("Providers")).findByText("On: 2 of 3")).toBeVisible();

    const rows = within(section("Providers")).getAllByRole("row");

    expect(rows[1]).toHaveTextContent("openrouterOnOPENROUTER_API_KEYHow to set up openrouter");
    expect(rows[2]).toHaveTextContent("localOffAZATHOTH_LOCAL_MODELS");
    expect(
      within(section("Providers")).getByRole("link", { name: "How to set up openrouter" }),
    ).toHaveAttribute("href", `${GUIDES}openrouter.md`);
  });

  it("lists the models served from your own hardware, with their efforts and prices", async () => {
    renderAt(<SetupPage />, { answers: ANSWERS });

    const local = section("Local models");
    const model = await within(local).findByRole("link", { name: "Qwen3" });

    expect(model).toHaveAttribute("href", "/models/ollama/qwen3");
    expect(within(local).getAllByRole("row")[1]).toHaveTextContent(
      "Qwen3 ollama/qwen3low, highfreefreeNot authorized",
    );
    expect(within(local).queryByText("Acme Large")).toBeNull();
  });

  it("says when neither a local models document nor Ollama is on", async () => {
    renderAt(<SetupPage />, {
      answers: {
        ...ANSWERS,
        "/api/providers": [
          200,
          { items: PROVIDERS.map((provider) => ({ ...provider, enabled: false })) },
        ],
        "/api/models": [200, { items: [LARGE_MODEL], listed_at: LISTED_AT }],
      },
    });

    const local = section("Local models");

    expect(
      await within(local).findByText(/Neither a local models document nor Ollama is on/),
    ).toBeVisible();
    expect(within(local).getByRole("link", { name: "How to turn them on" })).toHaveAttribute(
      "href",
      `${GUIDES}local-models.md`,
    );
  });

  it("says what replay did in each workflow whose steps asked a model", async () => {
    renderAt(<SetupPage />, { answers: ANSWERS });

    const replay = section("Replay");
    const workflow = await within(replay).findByRole("link", { name: "label tickets" });

    expect(workflow).toHaveAttribute("href", `/workflows/${ASKING.workflow_id}/replays`);
    expect(within(replay).getAllByRole("row")[1]).toHaveTextContent(
      "label tickets12 configured, 40 production1438 (73%)$0.004200$0.018900 (2 unpriced)",
    );
    expect(within(replay).queryByText("count words")).toBeNull();
    expect(within(replay).getByRole("list", { name: "Replay totals" })).toHaveTextContent(
      "Spent$0.004200Saved$0.018900",
    );
  });

  it("totals what Azathoth totals, and counts asked answers of unknown cost apart", async () => {
    renderAt(<SetupPage />, {
      answers: {
        ...ANSWERS,
        "/api/replays": [
          200,
          { ...summary({ ...ASKING, unpriced_asked: 3 }), spent_usd: 0.5, saved_usd: 0.25 },
        ],
      },
    });

    const replay = section("Replay");

    await within(replay).findByRole("link", { name: "label tickets" });

    expect(within(replay).getAllByRole("row")[1]).toHaveTextContent("$0.004200 (3 unpriced)");
    expect(within(replay).getByRole("list", { name: "Replay totals" })).toHaveTextContent(
      "Spent$0.500000Saved$0.250000",
    );
  });

  it("says when no workflow's steps have asked a model", async () => {
    renderAt(<SetupPage />, { answers: { ...ANSWERS, "/api/replays": [200, summary()] } });

    expect(
      await screen.findByText(/No workflow's steps have asked a model in its runs yet/),
    ).toBeVisible();
  });

  it("reads a remote's own setup from it", async () => {
    renderAt(<SetupPage />, {
      scope: remoteScope("origin"),
      answers: {
        ...ORIGIN_ANSWERS,
        "/api/remotes/origin/providers": [200, { items: PROVIDERS.slice(0, 1) }],
        "/api/remotes/origin/models": [200, { items: [OLLAMA_MODEL], listed_at: LISTED_AT }],
        "/api/remotes/origin/replays": [200, summary(ASKING)],
      },
    });

    expect(screen.getByRole("heading", { level: 1, name: "Setup" })).toBeVisible();
    expect(screen.getByText(/How origin is set up to run models/)).toBeVisible();
    expect(await within(section("Providers")).findByText("On: 1 of 1")).toBeVisible();
    expect(
      await within(section("Local models")).findByRole("link", { name: "Qwen3" }),
    ).toHaveAttribute("href", "/remotes/origin/models/ollama/qwen3");
    expect(
      await within(section("Replay")).findByRole("link", { name: "label tickets" }),
    ).toHaveAttribute("href", `/remotes/origin/workflows/${ASKING.workflow_id}/replays`);
  });
});
