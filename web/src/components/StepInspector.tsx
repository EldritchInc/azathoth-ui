import { use, type ReactNode } from "react";

import {
  describeWorkflow,
  DISTINCT_HINT,
  middleEllipsis,
  type CallView,
  type StepView,
} from "../documents";
import { stepNode, type GraphNode, type WorkflowGraph } from "../graph";
import { connections, type Connection } from "../paths";
import { useDetail } from "../queries";
import { keptStepRun } from "../running";
import { ComposingContext } from "./composing";
import { InstanceLink } from "./InstanceLink";
import { RunningContext } from "./runningContext";
import styles from "./StepInspector.module.css";
import { StepForm } from "./StepForm";
import { StepRunPanel } from "./StepRunPanel";

const KIND_NAMES: Record<StepView["kind"], string> = {
  prompt: "Prompt",
  tool: "Tool",
  unknown: "Step",
};

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h4 className={styles.sectionTitle}>{title}</h4>
      {children}
    </section>
  );
}

/** How many of a workflow's steps a step that runs it names before it counts the rest. */
const NAMED_STEPS = 8;

/** The longest value a constant shows whole; a longer one shows its start and end, unfolding. */
const SHORT_VALUE = 40;

/** A value shown whole when it is short, and otherwise in short, unfolding to the whole (ADR 0020). */
function Whole({ value, summary }: { readonly value: string; readonly summary: string }) {
  if (value.length <= SHORT_VALUE && !value.includes("\n")) {
    return <code className={styles.constantValue}>{value}</code>;
  }
  return (
    <details className={styles.raw}>
      <summary>
        <code className={styles.constantValue}>{middleEllipsis(summary, SHORT_VALUE)}</code>
      </summary>
      <pre>{value}</pre>
    </details>
  );
}

/**
 * A workflow a step runs: its name, linked to its page, what the step's
 * settings say of how it runs it, and its steps (ADR 0019).
 */
function CalledWorkflow({ call, raw }: { readonly call: CallView; readonly raw: string | null }) {
  const detail = useDetail("workflows", { id: call.workflow }, null);
  const name = detail.data?.name ?? call.workflow;
  const titles =
    detail.data === undefined
      ? []
      : describeWorkflow(detail.data.document).steps.map((step) => step.title);
  const more = titles.length - NAMED_STEPS;

  return (
    <li className={styles.call}>
      {detail.isError ? (
        <span className={styles.missing}>
          {call.workflow}, which this instance doesn&apos;t hold
        </span>
      ) : (
        <InstanceLink
          className={styles.jump}
          to={`/workflows/${encodeURIComponent(call.workflow)}`}
        >
          {name}
        </InstanceLink>
      )}
      {call.settings.length > 0 && (
        <span className={styles.settings}>{call.settings.join(", ")}</span>
      )}
      {titles.length > 0 && (
        <ol className={styles.childSteps} aria-label={`Steps of ${name}`}>
          {titles.slice(0, NAMED_STEPS).map((title, index) => (
            <li key={`${String(index)}-${title}`}>{title}</li>
          ))}
          {more > 0 && <li className={styles.settings}>and {more} more</li>}
        </ol>
      )}
      {raw !== null && (
        <details className={styles.raw}>
          <summary>
            Its <code>{call.input}</code>, whole
          </summary>
          <pre>{raw}</pre>
        </details>
      )}
    </li>
  );
}

function Calls({ step }: { readonly step: StepView }) {
  if (step.calls.length === 0) {
    return null;
  }

  const rawOf = (call: CallView): string | null => {
    const source = step.inputs.find((input) => input.name === call.input)?.source;

    return source?.kind === "constant" ? source.whole : null;
  };

  return (
    <Section title={step.calls.length === 1 ? "Runs the workflow" : "Runs the workflows"}>
      <ul className={styles.calls}>
        {step.calls.map((call) => (
          <CalledWorkflow key={call.workflow} call={call} raw={rawOf(call)} />
        ))}
      </ul>
    </Section>
  );
}

function NodeName({
  node,
  onSelect,
}: {
  readonly node: GraphNode;
  readonly onSelect: (id: string) => void;
}) {
  if (node.step === null) {
    return (
      <span className={styles.end}>
        {node.kind === "input" ? "The workflow's input" : "The result"}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={styles.jump}
      onClick={() => {
        onSelect(node.id);
      }}
    >
      {node.label}
    </button>
  );
}

function Passes({
  connection,
  leading,
}: {
  readonly connection: Connection;
  readonly leading: boolean;
}) {
  const { edge } = connection;

  return (
    <span className={styles.passes}>
      {edge.names.map((name) => (
        <code key={`name-${name}`} className={styles.value}>
          {name}
        </code>
      ))}
      {edge.conditions.map((condition) => (
        <span key={`condition-${condition}`} className={styles.condition}>
          only when {condition}
        </span>
      ))}
      {edge.kind === "order" && (
        <span className={styles.order}>
          {leading ? "waits for this step" : "this step waits for it"}
        </span>
      )}
    </span>
  );
}

function Joined({
  title,
  joined,
  leading,
  onSelect,
}: {
  readonly title: string;
  readonly joined: readonly Connection[];
  readonly leading: boolean;
  readonly onSelect: (id: string) => void;
}) {
  if (joined.length === 0) {
    return null;
  }
  return (
    <Section title={title}>
      <ul className={styles.joined}>
        {joined.map((connection) => (
          <li key={connection.edge.id}>
            <NodeName node={connection.node} onSelect={onSelect} />
            <Passes connection={connection} leading={leading} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

/**
 * The step chosen on a workflow's graph: what it is, what it reads and from
 * where, what it leads to, and how it runs. Each step it names is a button
 * that moves there. While the workflow is composed, its details are a form
 * that changes it.
 */
export function StepInspector({
  graph,
  id,
  onSelect,
  onClose,
}: {
  readonly graph: WorkflowGraph;
  readonly id: string;
  readonly onSelect: (id: string) => void;
  readonly onClose: () => void;
}) {
  const composing = use(ComposingContext);
  const running = use(RunningContext);
  const node = graph.nodes.find((each) => each.id === id);
  const step = node?.step ?? null;

  if (node === undefined || step === null) {
    return null;
  }

  const { from, to } = connections(graph, id);
  const titles = new Map(graph.nodes.map((each) => [each.id, each]));
  const calling = new Set(step.calls.map((call) => call.input));
  const constants = step.inputs.flatMap((input) =>
    input.source.kind === "constant" && !calling.has(input.name)
      ? [{ name: input.name, value: input.source.value, whole: input.source.whole }]
      : [],
  );
  const failure = [
    step.attempts !== null && step.attempts > 1
      ? `tries up to ${String(step.attempts)} times`
      : null,
    step.onFailure,
  ].filter(Boolean);

  const header = (
    <header className={styles.header}>
      <div className={styles.titles}>
        <span className={styles.kind} data-kind={step.kind}>
          {KIND_NAMES[step.kind]}
          {step.tool !== null && ` · ${step.tool}`}
          {step.runtime !== null && ` · ${step.runtime}`}
        </span>
        <h3 className={styles.title}>{step.title}</h3>
      </div>
      <button
        type="button"
        className={styles.close}
        aria-label="Close the step"
        title="Close (Esc)"
        onClick={onClose}
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        >
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </header>
  );

  if (composing !== null) {
    return (
      <aside className={styles.inspector} aria-label={`Step: ${step.title}`}>
        {header}
        <Calls step={step} />
        <StepForm composing={composing} id={step.id} />
        <Joined title="Leads to" joined={to} leading onSelect={onSelect} />
      </aside>
    );
  }

  return (
    <aside className={styles.inspector} aria-label={`Step: ${step.title}`}>
      {header}
      {step.description !== null && <p className={styles.description}>{step.description}</p>}
      {step.message !== null && <p className={styles.message}>Says “{step.message}” as it runs</p>}
      {running !== null && (
        <StepRunPanel run={running.get(step.id) ?? keptStepRun(undefined)} title={step.title} />
      )}
      <Calls step={step} />
      <Joined title="Comes from" joined={from} leading={false} onSelect={onSelect} />
      {constants.length > 0 && (
        <Section title="Constants">
          <ul className={styles.constants}>
            {constants.map((constant) => (
              <li key={constant.name} className={styles.constant}>
                <code className={styles.constantName}>{constant.name}</code>
                <Whole value={constant.whole} summary={constant.value} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      {node.alsoProducedBy.length > 0 && (
        <Section title="Not read from">
          <ul className={styles.later}>
            {node.alsoProducedBy.map(({ name, steps }) => (
              <li key={name}>
                <code className={styles.value}>{name}</code> is also written by{" "}
                {steps.map((stepId, index) => {
                  const producer = titles.get(stepNode(stepId));

                  return (
                    <span key={stepId}>
                      {index > 0 && ", "}
                      {producer === undefined ? (
                        stepId
                      ) : (
                        <NodeName node={producer} onSelect={onSelect} />
                      )}
                    </span>
                  );
                })}
                , which it does not depend on, so it never reads it from there.
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Joined title="Leads to" joined={to} leading onSelect={onSelect} />
      {step.distinctFrom.length > 0 && (
        <Section title="On a model other than">
          <ul className={styles.chips}>
            {step.distinctFrom.map((other) => {
              const differs = titles.get(stepNode(other));

              return (
                <li key={other}>
                  {differs === undefined ? other : <NodeName node={differs} onSelect={onSelect} />}
                </li>
              );
            })}
          </ul>
          <p className={styles.hint}>{DISTINCT_HINT}</p>
        </Section>
      )}
      {step.needs.length > 0 && (
        <Section title="Its model needs">
          <ul className={styles.chips}>
            {step.needs.map((need) => (
              <li key={need} className={styles.need}>
                {need}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {step.answers !== null && (
        <Section title="Answers in">
          <p>{step.answers}</p>
        </Section>
      )}
      {failure.length > 0 && (
        <Section title="If it fails">
          <p>{failure.join(", then ")}</p>
        </Section>
      )}
      {step.prompt !== null && (
        <details className={styles.prompt}>
          <summary>Prompt</summary>
          <pre>{step.prompt}</pre>
        </details>
      )}
    </aside>
  );
}
