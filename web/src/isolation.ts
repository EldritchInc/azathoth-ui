/**
 * Where a tool step's child workflows run (ADR 0022).
 *
 * Azathoth runs a composition tool's children in the parent's process when a
 * step names no runtime, and gives each child a process of its own when the
 * step names `process` (Azathoth's ADR 0159). A tool offers the choice when it
 * has an implementation on each runtime.
 */

import type { ToolSummary } from "./api/types";
import { asList, asObject, asText, type JsonObject } from "./editing";

/** The runtime of an implementation that runs its children in the parent's process. */
export const IN_PROCESS_RUNTIME = "workflow";

/** The runtime a step names to give each child a process of its own. */
export const ISOLATED_RUNTIME = "process";

/** Returns the runtimes a tool document's implementations run on, each once, in order. */
export function runtimesOf(document: JsonObject): string[] {
  const runtimes = asList(document.implementations)
    .map((implementation) => asText(asObject(implementation).runtime))
    .filter((runtime): runtime is string => runtime !== null);

  return [...new Set(runtimes)];
}

/** Returns whether a tool with these runtimes lets a step choose where its children run. */
export function offersIsolation(runtimes: readonly string[]): boolean {
  return runtimes.includes(IN_PROCESS_RUNTIME) && runtimes.includes(ISOLATED_RUNTIME);
}

/** Returns whether a step naming this runtime gives each child a process of its own. */
export function isIsolated(runtime: string | null): boolean {
  return runtime === ISOLATED_RUNTIME;
}

/**
 * Orders two versions by each dot-separated part in turn: numbers as
 * numbers, anything else as text.
 */
export function compareVersions(first: string, second: string): number {
  const left = first.split(".");
  const right = second.split(".");

  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const one = left[index] ?? "0";
    const other = right[index] ?? "0";
    const numbers = /^\d+$/.test(one) && /^\d+$/.test(other);
    const order = numbers ? Number(one) - Number(other) : one.localeCompare(other);

    if (order !== 0) {
      return order;
    }
  }

  return 0;
}

/**
 * Returns the version of a tool a step runs, from an instance's tools: the
 * one it names, or the latest when it names none.
 */
export function chosenToolVersion(
  tools: readonly ToolSummary[],
  name: string,
  version: string | null,
): ToolSummary | undefined {
  const named = tools.filter((tool) => tool.name === name);

  if (version !== null) {
    return named.find((tool) => tool.version === version);
  }

  return [...named].sort((first, second) => compareVersions(second.version, first.version))[0];
}
