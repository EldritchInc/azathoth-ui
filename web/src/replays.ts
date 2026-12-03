/**
 * How the editor says what replay did (Azathoth's ADR 0153): where a
 * replayed answer came from, and, for each step that asks a model, how its
 * answers came, what they spent and saved, and how often its model agreed
 * with itself, as `azathoth workflow replays` says them.
 */

import type { ReplayedStep, ReplayOrigin, ReplayReport } from "./api/types";
import { spendDollars } from "./spending";

/** Returns the first eight characters of an ID, as the editor shows one it can't name. */
export function shortId(id: string): string {
  return id.slice(0, 8);
}

/** Returns the page of the run a replayed answer came from, opened on its step. */
export function originPath(origin: ReplayOrigin): string {
  return `/runs/${encodeURIComponent(origin.run_id)}?step=${encodeURIComponent(origin.step_id)}`;
}

function percent(part: number, whole: number): string {
  return `${String(Math.round((part / whole) * 100))}%`;
}

/** Returns how many runs a report read: "12 configured, 40 production". */
export function runsRead(
  report: Pick<ReplayReport, "configured_runs" | "production_runs">,
): string {
  return `${String(report.configured_runs)} configured, ${String(report.production_runs)} production`;
}

/** Returns how a step replays in the workflow's latest revision: "9 slots, scope model". */
export function replaySettingOf(step: ReplayedStep): string {
  if (step.replay_slots === null) {
    return "Doesn't replay";
  }

  const slots = `${String(step.replay_slots)} slot${step.replay_slots === 1 ? "" : "s"}`;

  return step.replay_scope === null ? slots : `${slots}, scope ${step.replay_scope}`;
}

/** Returns how many of the answers were replayed, and what share: "38 (73%)". */
export function replayedOf(step: Pick<ReplayedStep, "asked" | "replayed">): string {
  const answers = step.asked + step.replayed;

  return answers === 0
    ? String(step.replayed)
    : `${String(step.replayed)} (${percent(step.replayed, answers)})`;
}

function withUnpriced(usd: number, unpriced: number): string {
  return unpriced === 0 ? spendDollars(usd) : `${spendDollars(usd)} (${String(unpriced)} unpriced)`;
}

/** Returns what a step's asked answers spent, and how many have no known cost. */
export function spentOf(step: Pick<ReplayedStep, "spent_usd" | "unpriced_asked">): string {
  return withUnpriced(step.spent_usd, step.unpriced_asked);
}

/** Returns what a step's replayed answers saved, and how many saved an unknown amount. */
export function savedOf(step: Pick<ReplayedStep, "saved_usd" | "unpriced_replayed">): string {
  return withUnpriced(step.saved_usd, step.unpriced_replayed);
}

/** Returns how often a step's model gave the same answer: "11 of 12 agree (92%)". */
export function stabilityOf(step: ReplayedStep): string {
  return step.compared === 0
    ? "Not asked the same twice yet"
    : `${String(step.agreeing)} of ${String(step.compared)} agree (${percent(step.agreeing, step.compared)})`;
}
