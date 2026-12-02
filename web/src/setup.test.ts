import { describe, expect, it } from "vitest";

import type { ProviderStatus } from "./api/types";
import { effortsOf, localModelsOf, localProvidersOf, providersOn } from "./setup";
import { LARGE_MODEL } from "./test/instances";

const OLLAMA = {
  ...LARGE_MODEL,
  identifier: "ollama/qwen3",
  provider: "ollama",
  model: "qwen3",
  efforts: ["low", "high"],
};
const STUDIO = {
  ...LARGE_MODEL,
  identifier: "local/studio/qwen3-32b",
  provider: "local",
  model: "studio/qwen3-32b",
};

function status(name: string, enabled: boolean): ProviderStatus {
  return { name, enabled, variables: [], guide: null };
}

describe("setup", () => {
  it("finds the models served from a person's own hardware, by identifier", () => {
    expect(localModelsOf([OLLAMA, LARGE_MODEL, STUDIO])).toEqual([STUDIO, OLLAMA]);
  });

  it("finds the providers of a person's own hardware", () => {
    expect(
      localProvidersOf([
        status("openrouter", true),
        status("local", false),
        status("ollama", true),
      ]),
    ).toEqual([status("local", false), status("ollama", true)]);
  });

  it("says a model's efforts, or none", () => {
    expect(effortsOf(OLLAMA)).toBe("low, high");
    expect(effortsOf(STUDIO)).toBe("None");
  });

  it("counts the providers that are on", () => {
    expect(providersOn([status("openrouter", true), status("local", false)])).toBe("On: 1 of 2");
    expect(providersOn([])).toBe("On: 0 of 0");
  });
});
