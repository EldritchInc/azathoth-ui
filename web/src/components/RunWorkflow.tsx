import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";

import type { ReplayMode, Sensitivity, WorkflowReadiness } from "../api/types";
import type { JsonObject } from "../editing";
import { givenOf, NEW_DRAFT, type InputDraft } from "../runInput";
import { useDetail, useReadiness, useStartRun } from "../queries";
import { ActionButton } from "./ActionButton";
import buttons from "./Buttons.module.css";
import { usePage } from "../scope";
import { resource } from "../permissions";
import { InstanceLink } from "./InstanceLink";
import { Notice } from "./Notice";
import { ReadinessList } from "./Readiness";
import { ReplayPicker } from "./ReplayPicker";
import { RunInput } from "./RunInput";
import styles from "./RunWorkflow.module.css";
import { SensitivityPicker } from "./SensitivityPicker";

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor" stroke="none">
      <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
    </svg>
  );
}

/** Says whether the workflow could run here now, and on what, as Azathoth answers. */
function Readiness({
  readiness,
  document,
  couldUse,
}: {
  readonly readiness: WorkflowReadiness;
  readonly document: JsonObject;
  readonly couldUse: ReadonlyMap<string, readonly string[]>;
}) {
  return (
    <section
      className={styles.readiness}
      data-ready={readiness.ready}
      aria-labelledby="readiness-heading"
    >
      <h2 id="readiness-heading" className={styles.readinessTitle}>
        {readiness.ready ? "Ready to run here" : "It can’t run here now"}
      </h2>
      <ReadinessList readiness={readiness} document={document} couldUse={couldUse} />
    </section>
  );
}

/**
 * `/workflows/:id/run`: give a workflow its input and run it. The run is a
 * live run of the editor's server (ADR 0007), shown on its own page as it
 * runs; leaving that page never stops it. Azathoth is asked first whether
 * each step could run here now, and the run waits until it could; when it
 * can't be asked, the run is left to try. Its input is labelled as chosen,
 * and readiness is asked for that label; a restricted run that can't run
 * names the models its steps could use once their policy is declared
 * (ADR 0011). It replays its models' recorded answers as its steps say,
 * unless told to give the latest ones or none (Azathoth's ADR 0153).
 */
export function RunWorkflow() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const page = usePage();
  const detail = useDetail("workflows", { id }, null);
  const start = useStartRun();
  const [draft, setDraft] = useState<InputDraft>(NEW_DRAFT);
  const [chosen, setChosen] = useState<Sensitivity | null>(null);
  const [replay, setReplay] = useState<ReplayMode>("slots");
  const { given } = givenOf(draft);
  const sensitivity = draft.mode === "none" ? null : chosen;
  const name = detail.data?.name ?? id;
  const document = (detail.data?.document ?? null) as JsonObject | null;
  const readiness = useReadiness(document, { enabled: document !== null, sensitivity });
  const unrestricted = useReadiness(document, {
    enabled: document !== null && sensitivity === "restricted",
  });
  const couldUse = useMemo(
    () =>
      new Map(
        sensitivity === "restricted"
          ? (unrestricted.data?.steps ?? []).map((step) => [step.step_id, step.models] as const)
          : [],
      ),
    [sensitivity, unrestricted.data],
  );
  const checking = document !== null && readiness.isPending;
  const blocked = readiness.data?.ready === false;

  return (
    <div className={styles.page}>
      <nav className={styles.crumbs} aria-label="Breadcrumb">
        <InstanceLink to="/workflows">Workflows</InstanceLink>
        <span aria-hidden="true">/</span>
        <InstanceLink to={`/workflows/${id}`}>{name}</InstanceLink>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Run</span>
      </nav>
      <header className={styles.header}>
        <h1 className={styles.title}>Run {name}</h1>
        <p className={styles.lead}>
          It runs on your local instance, at its latest revision. You can watch each step as it
          goes, leave and come back, and the finished run is kept.
        </p>
      </header>
      {detail.isError && (
        <Notice title="Couldn't load this workflow">
          <p>{detail.error.message}</p>
        </Notice>
      )}
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();

          if (given !== null && !start.isPending) {
            start.mutate(
              { workflowId: id, given, sensitivity, replay },
              {
                onSuccess: (run) => {
                  void navigate(page(`/live/${run.handle}`));
                },
              },
            );
          }
        }}
      >
        <RunInput draft={draft} onChange={setDraft} />
        <SensitivityPicker
          value={sensitivity}
          onChange={setChosen}
          disabled={draft.mode === "none"}
        />
        <ReplayPicker value={replay} onChange={setReplay} />
        {checking && (
          <p className={styles.checking} role="status">
            Asking Azathoth whether each step could run here…
          </p>
        )}
        {readiness.data !== undefined && document !== null && (
          <Readiness readiness={readiness.data} document={document} couldUse={couldUse} />
        )}
        {readiness.isError && (
          <Notice title="Couldn't ask whether it could run here" tone="note">
            <p>{readiness.error.message} You can still run it; Azathoth will say if it can’t.</p>
          </Notice>
        )}
        {start.isError && (
          <Notice title="The run didn't start">
            <p>{start.error.message}</p>
          </Notice>
        )}
        <div className={styles.actions}>
          <ActionButton
            action="run_workflow"
            subject={resource("workflow", id)}

            type="submit"
            className={buttons.primary}
            disabled={given === null || start.isPending || detail.isError || checking || blocked}
          >
            <PlayIcon />
            {start.isPending ? "Starting…" : "Run"}
          </ActionButton>
          <InstanceLink className={buttons.quiet} to={`/workflows/${id}`}>
            Cancel
          </InstanceLink>
        </div>
      </form>
    </div>
  );
}
