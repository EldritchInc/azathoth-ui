/**
 * What a step that runs a workflow holds, opened in place on the graph: the
 * workflow it runs, drawn small, read-only, its steps named and its edges
 * drawn, each of its own steps that runs a workflow able to open in turn,
 * as deep as `DEEPEST` (ADR 0020).
 */

import { QueryClientContext } from "@tanstack/react-query";
import { use, useMemo, useState, type MouseEvent } from "react";

import { callVerb, describeWorkflow, middleEllipsis, type StepView } from "../documents";
import { edgePath } from "../flow";
import { buildGraph, type Size, type WorkflowGraph } from "../graph";
import { useDetail } from "../queries";
import { DEEPEST, OPEN_SIZE, OPEN_TOP } from "./opening";
import styles from "./StepInside.module.css";
import { WorkflowName } from "./WorkflowName";

/** The most characters of a step's title its small node shows. */
const SMALL_TITLE = 24;

function stop(event: MouseEvent): void {
  event.stopPropagation();
}

/** The button that opens a step in place, or closes it, named for the workflow it runs. */
export function OpenButton({
  step,
  opened,
  onToggle,
}: {
  readonly step: StepView;
  readonly opened: boolean;
  readonly onToggle: () => void;
}) {
  const call = step.calls[0];

  if (call === undefined) {
    return null;
  }
  return (
    <button
      type="button"
      className={`${styles.open ?? ""} nodrag nopan`}
      aria-expanded={opened}
      onClick={(event) => {
        stop(event);
        onToggle();
      }}
    >
      {opened ? "Close" : "Open"}
      <span className="visually-hidden">
        {" "}
        what {step.title} {callVerb(step).toLowerCase()}
      </span>
    </button>
  );
}

function bounds(graph: WorkflowGraph): { x: number; y: number; width: number; height: number } {
  const left = Math.min(...graph.nodes.map((node) => node.x - node.width / 2));
  const top = Math.min(...graph.nodes.map((node) => node.y - node.height / 2));
  const right = Math.max(...graph.nodes.map((node) => node.x + node.width / 2));
  const bottom = Math.max(...graph.nodes.map((node) => node.y + node.height / 2));

  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** One step of a workflow drawn small, opening in turn when it runs a workflow. */
function SmallStep({
  step,
  opened,
  onToggle,
  depth,
  path,
}: {
  readonly step: StepView;
  readonly opened: boolean;
  readonly onToggle: () => void;
  readonly depth: number;
  readonly path: readonly string[];
}) {
  const call = step.calls[0];

  return (
    <div className={styles.step} data-kind={step.kind} data-opened={opened ? "true" : undefined}>
      <div className={styles.stepTop}>
        <span className={styles.kind}>
          {step.kind === "prompt" ? "Prompt" : (step.toolName ?? "Step")}
        </span>
        {depth < DEEPEST && <OpenButton step={step} opened={opened} onToggle={onToggle} />}
      </div>
      <p className={styles.title} title={step.title}>
        {middleEllipsis(step.title, SMALL_TITLE)}
      </p>
      {call !== undefined && !opened && (
        <p className={styles.call}>
          {callVerb(step)} <WorkflowName id={call.workflow} />
        </p>
      )}
      {call !== undefined && opened && (
        <Inside workflow={call.workflow} depth={depth + 1} path={path} />
      )}
    </div>
  );
}

/** A workflow's graph drawn small, to fit the room it is given, its steps opening in turn. */
function SmallGraph({
  document,
  room,
  depth,
  path,
}: {
  readonly document: Record<string, unknown>;
  readonly room: Size;
  readonly depth: number;
  readonly path: readonly string[];
}) {
  const view = useMemo(() => describeWorkflow(document), [document]);
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const graph = useMemo(
    () =>
      buildGraph(view, {
        sizes: new Map([...opened].map((id) => [id, OPEN_SIZE] as const)),
      }),
    [view, opened],
  );

  if (graph === null || graph.nodes.length === 0) {
    return <p className={styles.note}>Its steps can&apos;t be laid out.</p>;
  }

  const box = bounds(graph);
  const scale = Math.min(1, room.width / box.width, room.height / box.height);
  const toggle = (id: string): void => {
    setOpened((current) => {
      const next = new Set(current);

      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
  };
  const at = new Map(graph.nodes.map((node) => [node.id, node]));

  return (
    <div className={styles.room} style={{ width: room.width, height: room.height }}>
      <div
        className={styles.drawn}
        style={{
          width: box.width,
          height: box.height,
          transform: `translate(${String((room.width - box.width * scale) / 2)}px, ${String(
            (room.height - box.height * scale) / 2,
          )}px) scale(${String(scale)})`,
        }}
      >
        <svg
          className={styles.edges}
          width={box.width}
          height={box.height}
          viewBox={`${String(box.x)} ${String(box.y)} ${String(box.width)} ${String(box.height)}`}
          aria-hidden="true"
        >
          {graph.edges.map((edge) => {
            const from = at.get(edge.source);
            const to = at.get(edge.target);

            if (from === undefined || to === undefined) {
              return null;
            }

            const { path: line } = edgePath(
              { x: from.x + from.width / 2, y: from.y },
              edge.points,
              { x: to.x - to.width / 2, y: to.y },
            );

            return <path key={edge.id} d={line} data-kind={edge.kind} />;
          })}
        </svg>
        {graph.nodes.map((node) => (
          <div
            key={node.id}
            className={styles.place}
            style={{
              left: node.x - node.width / 2 - box.x,
              top: node.y - node.height / 2 - box.y,
              width: node.width,
              height: node.height,
            }}
          >
            {node.step === null ? (
              <span className={styles.end}>
                {node.kind === "input" ? "Input" : node.kind === "result" ? "Result" : node.label}
              </span>
            ) : (
              <SmallStep
                step={node.step}
                opened={opened.has(node.id)}
                onToggle={() => {
                  toggle(node.id);
                }}
                depth={depth}
                path={path}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function ReadInside({
  workflow,
  depth,
  path,
}: {
  readonly workflow: string;
  readonly depth: number;
  readonly path: readonly string[];
}) {
  const detail = useDetail("workflows", { id: workflow }, null);
  const name = detail.data?.name ?? workflow;
  const room: Size = {
    width: OPEN_SIZE.width - 32,
    height: OPEN_SIZE.height - OPEN_TOP - 16,
  };

  return (
    <div
      className={`${styles.inside ?? ""} nodrag nopan nowheel`}
      role="group"
      aria-label={`Inside ${name}`}
      onClick={stop}
    >
      {detail.isError ? (
        <p className={styles.note}>{workflow}, which this instance doesn&apos;t hold</p>
      ) : detail.data === undefined ? (
        <p className={styles.note}>Reading {workflow}…</p>
      ) : (
        <SmallGraph
          document={detail.data.document}
          room={room}
          depth={depth}
          path={[...path, workflow]}
        />
      )}
    </div>
  );
}

/**
 * The workflow a step runs, drawn inside it: read from the instance, and
 * never a workflow already open on the way to it, which would open forever.
 */
export function Inside({
  workflow,
  depth,
  path,
}: {
  readonly workflow: string;
  readonly depth: number;
  readonly path: readonly string[];
}) {
  if (path.includes(workflow)) {
    return (
      <p className={styles.note} role="note">
        Runs a workflow already open above, so it opens no further.
      </p>
    );
  }
  if (use(QueryClientContext) === undefined) {
    return <p className={styles.note}>Nothing to read it from here.</p>;
  }
  return <ReadInside workflow={workflow} depth={depth} path={path} />;
}
