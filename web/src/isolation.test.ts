import { describe, expect, it } from "vitest";

import type { ToolSummary } from "./api/types";
import {
  IN_PROCESS_RUNTIME,
  ISOLATED_RUNTIME,
  chosenToolVersion,
  compareVersions,
  isIsolated,
  offersIsolation,
  runtimesOf,
} from "./isolation";
import { TOOL } from "./test/instances";

/** Returns a version of the fake instance's tool, under another name and version when asked. */
function version(name: string, at: string, id = TOOL.id): ToolSummary {
  return { ...TOOL, id, name, version: at };
}

describe("runtimesOf", () => {
  it("reads the runtime of each of a tool document's implementations, once each", () => {
    expect(
      runtimesOf({
        implementations: [
          { runtime: "process" },
          { runtime: "workflow" },
          { runtime: "process" },
          { runtime: 3 },
          "not an implementation",
        ],
      }),
    ).toEqual(["process", "workflow"]);
  });

  it("reads none from a document without implementations", () => {
    expect(runtimesOf({})).toEqual([]);
    expect(runtimesOf({ implementations: "none" })).toEqual([]);
  });
});

describe("offersIsolation", () => {
  it("is offered by a tool that runs its children in process or in processes of their own", () => {
    expect(IN_PROCESS_RUNTIME).toBe("workflow");
    expect(ISOLATED_RUNTIME).toBe("process");
    expect(offersIsolation(["process", "workflow"])).toBe(true);
    expect(offersIsolation(["workflow", "process", "python"])).toBe(true);
  });

  it("is not offered by a tool with one way to run", () => {
    expect(offersIsolation(["process"])).toBe(false);
    expect(offersIsolation(["workflow"])).toBe(false);
    expect(offersIsolation(["python", "process"])).toBe(false);
    expect(offersIsolation([])).toBe(false);
  });
});

describe("isIsolated", () => {
  it("gives a step's children their own processes only when it names the process runtime", () => {
    expect(isIsolated("process")).toBe(true);
    expect(isIsolated(null)).toBe(false);
    expect(isIsolated("workflow")).toBe(false);
  });
});

describe("compareVersions", () => {
  it("orders versions by each number in turn, not as text", () => {
    expect(compareVersions("1.10.0", "1.9.0")).toBeGreaterThan(0);
    expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
    expect(compareVersions("1.0", "1.0.1")).toBeLessThan(0);
    expect(compareVersions("2.0.0", "10.0.0")).toBeLessThan(0);
  });

  it("orders parts that are not numbers as text", () => {
    expect(compareVersions("1.0.beta", "1.0.alpha")).toBeGreaterThan(0);
  });
});

describe("chosenToolVersion", () => {
  const tools = [
    version("run_workflow", "1.0.0", "r1"),
    version("run_workflow", "1.10.0", "r2"),
    version("run_workflow", "1.9.0", "r3"),
    version("count_words", "2.0.0", "c1"),
  ];

  it("finds the version a step names", () => {
    expect(chosenToolVersion(tools, "run_workflow", "1.9.0")?.id).toBe("r3");
  });

  it("finds the latest version when the step names none", () => {
    expect(chosenToolVersion(tools, "run_workflow", null)?.version).toBe("1.10.0");
  });

  it("finds nothing for a name or version the instance does not have", () => {
    expect(chosenToolVersion(tools, "map_workflow", null)).toBeUndefined();
    expect(chosenToolVersion(tools, "run_workflow", "3.0.0")).toBeUndefined();
    expect(chosenToolVersion([], "run_workflow", null)).toBeUndefined();
  });
});
