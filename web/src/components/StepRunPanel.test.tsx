import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { keptStepRun, type StepRun } from "../running";
import { renderAt } from "../test/render";
import { StepRunPanel } from "./StepRunPanel";

const RUN_ID = "2b7e0c4d-9a1f-4e3b-8d6c-5f0a2e7b9c13";
const STEP_ID = "6a1d1f0e-2c51-4b7e-9d0f-3a8e5c2b7d41";

const METRICS = {
  provider: "openrouter",
  model: "acme/large",
  prompt_tokens: null,
  completion_tokens: null,
  total_tokens: null,
  latency_ms: null,
  estimated_cost_usd: 0,
  effort: null,
  replayed_from: null,
};

function executed(metrics: StepRun["metrics"]): StepRun {
  return { ...keptStepRun(undefined), state: "executed", metrics };
}

describe("StepRunPanel", () => {
  it("says where a replayed answer came from, linked to its run on its step, at no cost", () => {
    renderAt(
      <StepRunPanel
        run={executed({ ...METRICS, replayed_from: { run_id: RUN_ID, step_id: STEP_ID } })}
        title="Label it"
      />,
    );

    const panel = screen.getByRole("region", { name: "Label it in this run" });

    expect(panel).toHaveTextContent(
      "Replayed from run 2b7e0c4d, step 6a1d1f0e, at no cost: its model wasn't asked.",
    );
    expect(panel).toHaveTextContent("Cost$0, replayed");
    expect(screen.getByRole("link", { name: "run 2b7e0c4d, step 6a1d1f0e" })).toHaveAttribute(
      "href",
      `/runs/${RUN_ID}?step=${STEP_ID}`,
    );
  });

  it("says nothing of replay when the step asked its model", () => {
    renderAt(<StepRunPanel run={executed(METRICS)} title="Label it" />);

    expect(screen.queryByText(/Replayed from/)).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
