import { describe, expect, it } from "vitest";

import type { ReplayedStep, ReplayReport } from "./api/types";
import {
  originPath,
  replayedOf,
  replaySettingOf,
  runsRead,
  savedOf,
  shortId,
  spentOf,
  stabilityOf,
} from "./replays";

const STEP: ReplayedStep = {
  step_id: "6a1d1f0e-2c51-4b7e-9d0f-3a8e5c2b7d41",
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

const REPORT: ReplayReport = {
  workflow_id: "9d1f5a3e-7b2c-4e8d-a1f0-6c3b2e9d7a15",
  configured_runs: 12,
  production_runs: 40,
  steps: [STEP],
  spent_usd: 0.0042,
  saved_usd: 0.0189,
};

describe("replays", () => {
  it("say a step's answers as the command does", () => {
    expect(runsRead(REPORT)).toBe("12 configured, 40 production");
    expect(replaySettingOf(STEP)).toBe("9 slots, scope model");
    expect(replayedOf(STEP)).toBe("38 (73%)");
    expect(spentOf(STEP)).toBe("$0.004200");
    expect(savedOf(STEP)).toBe("$0.018900 (2 unpriced)");
    expect(stabilityOf(STEP)).toBe("11 of 12 agree (92%)");
  });

  it("say what a step that no longer replays, or was never asked twice, did", () => {
    const step = {
      ...STEP,
      replay_slots: null,
      replay_scope: null,
      asked: 0,
      replayed: 0,
      unpriced_asked: 1,
      compared: 0,
      agreeing: 0,
    };

    expect(replaySettingOf(step)).toBe("Doesn't replay");
    expect(replaySettingOf({ ...STEP, replay_slots: 1, replay_scope: "step" })).toBe(
      "1 slot, scope step",
    );
    expect(replayedOf(step)).toBe("0");
    expect(spentOf(step)).toBe("$0.004200 (1 unpriced)");
    expect(stabilityOf(step)).toBe("Not asked the same twice yet");
  });

  it("open the run a replayed answer came from on its step", () => {
    expect(originPath({ run_id: "2b7e0c4d-9a1f", step_id: "6a1d1f0e-2c51" })).toBe(
      "/runs/2b7e0c4d-9a1f?step=6a1d1f0e-2c51",
    );
    expect(shortId("2b7e0c4d-9a1f-4e3b")).toBe("2b7e0c4d");
  });
});
