import { idOf, stepsOf, type JsonObject } from "../editing";
import { titleOf } from "../problems";
import { useReplays } from "../queries";
import {
  replayedOf,
  replaySettingOf,
  runsRead,
  savedOf,
  shortId,
  spentOf,
  stabilityOf,
} from "../replays";
import { spendDollars } from "../spending";
import { InstanceLink } from "./InstanceLink";
import { Notice } from "./Notice";
import styles from "./Spend.module.css";
import structure from "./Structure.module.css";

/**
 * `/workflows/:id/replays`: how each of a workflow's steps that asks a model
 * was answered across its configured and production runs, asked of its
 * model or replayed from an earlier run, what that spent and saved, and how
 * often its model agreed with itself (Azathoth's ADR 0153). It never shows
 * an answer.
 */
export function ReplaysTab({
  workflowId,
  document,
}: {
  readonly workflowId: string;
  readonly document: Readonly<Record<string, unknown>>;
}) {
  const replays = useReplays(workflowId);
  const titles = new Map(
    stepsOf(document as JsonObject).map((step) => [idOf(step), titleOf(step)] as const),
  );
  const base = `/workflows/${encodeURIComponent(workflowId)}`;

  return (
    <section className={styles.section} aria-label="Replays">
      <h2 className={styles.heading}>Replays</h2>
      <p className={styles.quiet}>
        How each step that asks a model was answered in this workflow&apos;s runs and production:
        asked of its model, or replayed from an earlier run. Benchmarks and experiments always ask,
        so they aren&apos;t read.
      </p>
      {replays.isPending && (
        <p className={styles.quiet} role="status">
          Reading its runs…
        </p>
      )}
      {replays.isError && (
        <Notice title="Couldn't read what replay did">
          <p>{replays.error.message}</p>
        </Notice>
      )}
      {replays.data !== undefined && (
        <>
          <ul className={styles.totals} aria-label="Totals">
            <li className={styles.tile}>
              <span className={styles.tileLabel}>Runs read</span>
              <strong className={styles.tileValue}>{runsRead(replays.data)}</strong>
            </li>
            <li className={styles.tile} data-kind="estimated">
              <span className={styles.tileLabel}>Spent</span>
              <strong className={styles.tileValue}>{spendDollars(replays.data.spent_usd)}</strong>
            </li>
            <li className={styles.tile} data-kind="billed">
              <span className={styles.tileLabel}>Saved</span>
              <strong className={styles.tileValue}>{spendDollars(replays.data.saved_usd)}</strong>
            </li>
          </ul>
          {replays.data.steps.length === 0 ? (
            <p className={styles.quiet}>No step has asked a model in its runs yet.</p>
          ) : (
            <table className={structure.table}>
              <thead>
                <tr>
                  <th scope="col">Step</th>
                  <th scope="col">Replay</th>
                  <th scope="col">Asked</th>
                  <th scope="col">Replayed</th>
                  <th scope="col">Spent</th>
                  <th scope="col">Saved</th>
                  <th scope="col">Stability</th>
                </tr>
              </thead>
              <tbody>
                {replays.data.steps.map((step) => {
                  const title = titles.get(step.step_id);

                  return (
                    <tr key={step.step_id}>
                      <th scope="row">
                        {title === undefined ? (
                          `A step it no longer has, ${shortId(step.step_id)}`
                        ) : (
                          <InstanceLink
                            className={styles.link}
                            to={`${base}?step=${encodeURIComponent(step.step_id)}`}
                          >
                            {title}
                          </InstanceLink>
                        )}
                      </th>
                      <td>{replaySettingOf(step)}</td>
                      <td>{step.asked}</td>
                      <td>{replayedOf(step)}</td>
                      <td>{spentOf(step)}</td>
                      <td>{savedOf(step)}</td>
                      <td>{stabilityOf(step)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p className={styles.quiet}>
            Saved is what the replayed answers cost when they were asked. One of unknown cost, or
            whose run is no longer kept, saved an amount nobody knows, so it is counted apart, never
            as free. Stability is how often a model gave the same answer to the same question: one
            that nearly always agrees is safe to replay with many slots.
          </p>
        </>
      )}
    </section>
  );
}
