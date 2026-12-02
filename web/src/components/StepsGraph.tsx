import "@xyflow/react/dist/style.css";

import {
  Background,
  BackgroundVariant,
  Controls,
  EdgeLabelRenderer,
  Handle,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
  useReactFlow,
  useStore,
  type EdgeProps,
  type Connection,
  type EdgeTypes,
  type Node,
  type NodeProps,
  type NodeTypes,
  type ReactFlowState,
} from "@xyflow/react";
import {
  createContext,
  use,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { callVerb, layers, middleEllipsis, type StepView, type WorkflowView } from "../documents";
import { addInput, addStep, removeStep, setResult, type StepKind } from "../editing";
import {
  canvasHeight,
  detailAt,
  edgePath,
  flowEdges,
  flowNodes,
  minimumZoom,
  openingNodes,
  viewportOn,
  type Detail,
  type EndFlowNode,
  type FlowEdge,
  type FoldFlowNode,
  type StepFlowNode,
} from "../flow";
import {
  buildGraph,
  layerOfFold,
  stepNode,
  wideLayers,
  type EdgeKind,
  type WorkflowGraph,
} from "../graph";
import { highlight, neighbour, nodeOfStep, stepOfNode, type Direction } from "../paths";
import { STEP_STATE_NAMES, type StepState } from "../running";
import { ComposerBar } from "./ComposerBar";
import { ComposingContext, joining, unjoining, type Offer } from "./composing";
import { OPEN_SIZE, OpeningContext, type Opening } from "./opening";
import { RunningContext } from "./runningContext";
import { Inside, OpenButton } from "./StepInside";
import { StepInspector } from "./StepInspector";
import styles from "./StepsGraph.module.css";
import { WorkflowName } from "./WorkflowName";

const EDGE_KINDS: readonly EdgeKind[] = ["data", "condition", "order"];

const MAXIMUM_TAGS = 3;

/** The most characters of a step's title its node shows, its middle given way past it. */
const TITLE_LENGTH = 26;

/** How many names of a folded layer's steps its node lists. */
const FOLD_TITLES = 3;

/** The most nodes a graph has before the canvas draws only those in view. */
const VISIBLE_ONLY_AFTER = 150;

const NO_GRAPH: WorkflowGraph = { nodes: [], edges: [], columns: 0 };

function detailOf(state: ReactFlowState): Detail {
  return detailAt(state.transform[2]);
}

const ICONS: Record<StepView["kind"], ReactNode> = {
  prompt: <path d="M4 5.5h16v10H9l-5 4v-14Z" />,
  tool: <path d="M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.5a4 4 0 0 0 5-5L16 12l-4-4 2.5-2.5Z" />,
  unknown: <circle cx="12" cy="12" r="6" />,
};

const KIND_NAMES: Record<StepView["kind"], string> = {
  prompt: "Prompt",
  tool: "Tool",
  unknown: "Step",
};

/** The id prefix of this graph's arrowheads, so two graphs on a page keep their own. */
const Markers = createContext("azathoth-arrow");

function Icon({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

/**
 * Returns what a step is, in a line: a tool step called by something other
 * than its tool names the tool, and otherwise its runtime (ADR 0020).
 */
function kindLine(step: StepView): string {
  const extra =
    step.kind === "tool"
      ? step.toolName !== null && step.toolName !== step.title
        ? step.toolName
        : step.runtime
      : step.answers;

  return extra === null ? KIND_NAMES[step.kind] : `${KIND_NAMES[step.kind]} · ${extra}`;
}

/** A value a step's node shows under its title: what it is, and how it reads. */
interface Tag {
  readonly key: string;
  readonly kind: "call" | "constant" | "output" | "result";
  readonly content: ReactNode;
  readonly title?: string;
}

const STATE_ICONS: Readonly<Record<StepState, ReactNode>> = {
  waiting: <circle cx="12" cy="12" r="3.5" />,
  running: <path d="M12 4a8 8 0 1 1-8 8" />,
  stopped: <rect x="7" y="7" width="10" height="10" rx="1.5" />,
  unreached: <path d="M7 12h10" />,
  executed: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  failed: <path d="M7 7l10 10M17 7 7 17" />,
  skipped: <path d="M5 12h14M14 7l5 5-5 5" />,
};

/** Where a step of the run being shown is, on the step itself. */
function RunState({ state }: { readonly state: StepState }) {
  return (
    <span className={styles.runState} data-run={state}>
      <Icon className={styles.runIcon}>{STATE_ICONS[state]}</Icon>
      {STEP_STATE_NAMES[state]}
    </span>
  );
}

function StepNode({ id, data, selected }: NodeProps<StepFlowNode>) {
  const { step, constants, result } = data;
  const opening = use(OpeningContext);
  const call = step.calls[0];
  const opened = opening !== null && call !== undefined && opening.opened.has(id);
  const detail = useStore(detailOf);
  const running = use(RunningContext);
  const runState = running === null ? null : (running.get(step.id)?.state ?? "waiting");
  const composing = use(ComposingContext);
  const editing = composing !== null;
  const problems = composing?.problems.get(step.id) ?? [];
  const verb = callVerb(step);
  const tags: Tag[] = [
    ...step.calls.map((call): Tag => ({
      key: `call-${call.workflow}`,
      kind: "call",
      content: (
        <>
          {verb} <WorkflowName id={call.workflow} />
        </>
      ),
      title: call.settings.join(", "),
    })),
    ...constants.map((constant): Tag => ({
      key: `constant-${constant.name}`,
      kind: "constant",
      content: `${constant.name} = ${constant.value}`,
    })),
    ...step.outputs.map((name): Tag => ({
      key: `output-${name}`,
      kind: name === result ? "result" : "output",
      content: name,
    })),
  ];
  const shown = tags.slice(0, MAXIMUM_TAGS);
  const hidden = tags.length - shown.length;

  return (
    <div
      className={styles.step}
      data-kind={step.kind}
      data-detail={detail}
      data-selected={selected ? "true" : undefined}
      data-run={runState ?? undefined}
      data-opened={opened ? "true" : undefined}
    >
      <Handle
        className={styles.handle}
        type="target"
        position={Position.Left}
        isConnectable={editing}
      />
      {problems.length > 0 && (
        <span className={styles.problems} title={problems.join("\n")}>
          {problems.length}
          <span className="visually-hidden">
            {problems.length === 1 ? " thing to fix" : " things to fix"}
          </span>
        </span>
      )}
      <div className={styles.stepTop}>
        <Icon className={styles.kindIcon}>{ICONS[step.kind]}</Icon>
        <span className={styles.kind}>{kindLine(step)}</span>
        {step.when.length > 0 && (
          <span className={styles.branch} title="Runs only on a condition">
            <Icon>
              <path d="M6 4v8a4 4 0 0 0 4 4h8M14 12l4 4-4 4" />
            </Icon>
            <span className="visually-hidden">Runs only on a condition</span>
          </span>
        )}
        {opening !== null && (
          <OpenButton
            step={step}
            opened={opened}
            onToggle={() => {
              opening.toggle(id);
            }}
          />
        )}
      </div>
      <p className={styles.stepTitle} title={step.title}>
        {middleEllipsis(step.title, TITLE_LENGTH)}
      </p>
      {runState !== null && <RunState state={runState} />}
      {runState === null && tags.length > 0 && (
        <ul className={styles.tags}>
          {shown.map((tag) => (
            <li
              key={tag.key}
              className={styles.tag}
              data-kind={tag.kind}
              title={tag.title === "" ? undefined : tag.title}
            >
              {tag.content}
            </li>
          ))}
          {hidden > 0 && <li className={styles.more}>+{hidden}</li>}
        </ul>
      )}
      {opened && <Inside workflow={call.workflow} depth={1} path={opening.path} />}
      <Handle
        className={styles.handle}
        type="source"
        position={Position.Right}
        isConnectable={editing}
      />
    </div>
  );
}

function EndNode({ data, type, selected }: NodeProps<EndFlowNode>) {
  const start = type === "start";
  const editing = use(ComposingContext) !== null;

  return (
    <div className={styles.end} data-end={type} data-selected={selected ? "true" : undefined}>
      {!start && (
        <Handle
          className={styles.handle}
          type="target"
          position={Position.Left}
          isConnectable={editing}
        />
      )}
      <span className={styles.endName}>{start ? "Input" : "Result"}</span>
      {!start && <code className={styles.endValue}>{data.label}</code>}
      {start && (
        <Handle
          className={styles.handle}
          type="source"
          position={Position.Right}
          isConnectable={editing}
        />
      )}
    </div>
  );
}

function FoldNode({ data }: NodeProps<FoldFlowNode>) {
  const detail = useStore(detailOf);
  const shown = data.titles.slice(0, FOLD_TITLES);
  const hidden = data.titles.length - shown.length;

  return (
    <div className={styles.fold} data-detail={detail}>
      <Handle
        className={styles.handle}
        type="target"
        position={Position.Left}
        isConnectable={false}
      />
      <div className={styles.stepTop}>
        <Icon className={styles.kindIcon}>
          <path d="M4 8h16M4 12h16M4 16h16" />
        </Icon>
        <span className={styles.kind}>Layer {data.layer} · folded</span>
      </div>
      <p className={styles.stepTitle}>{data.titles.length} steps at once</p>
      <p className={styles.foldNames}>
        {shown.join(", ")}
        {hidden > 0 && `, +${String(hidden)}`}
      </p>
      <Handle
        className={styles.handle}
        type="source"
        position={Position.Right}
        isConnectable={false}
      />
    </div>
  );
}

function WorkflowEdge({ data, selected, sourceX, sourceY, targetX, targetY }: EdgeProps<FlowEdge>) {
  const markers = use(Markers);
  const detail = useStore(detailOf);
  const [hovered, setHovered] = useState(false);
  const { path, label: at } = useMemo(
    () => edgePath({ x: sourceX, y: sourceY }, data?.points ?? [], { x: targetX, y: targetY }),
    [sourceX, sourceY, targetX, targetY, data?.points],
  );
  const kind = data?.kind ?? "data";
  const label = data?.label ?? "";
  const active = hovered || selected === true;

  return (
    <>
      <path
        className={styles.edge}
        d={path}
        data-kind={kind}
        data-active={active ? "true" : undefined}
        markerEnd={`url(#${markers}-${kind})`}
      />
      <path
        className={styles.edgeTarget}
        d={path}
        onMouseEnter={() => {
          setHovered(true);
        }}
        onMouseLeave={() => {
          setHovered(false);
        }}
      />
      {label !== "" && detail === "full" && (kind === "condition" || active) && (
        <EdgeLabelRenderer>
          <div
            className={styles.edgeLabel}
            data-kind={kind}
            data-dimmed={data?.dimmed === true ? "true" : undefined}
            style={{
              transform: `translate(-50%, -50%) translate(${String(at.x)}px, ${String(at.y)}px)`,
            }}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const NODE_TYPES = {
  step: StepNode,
  fold: FoldNode,
  start: EndNode,
  result: EndNode,
} satisfies NodeTypes;

const EDGE_TYPES = { workflow: WorkflowEdge } satisfies EdgeTypes;

function minimapClass(node: Node): string {
  return (node.type === "step" || node.type === "fold" ? styles.miniStep : styles.miniEnd) ?? "";
}

function Arrowheads({ prefix }: { readonly prefix: string }) {
  return (
    <svg className={styles.markers} aria-hidden="true" focusable="false">
      <defs>
        {EDGE_KINDS.map((kind) => (
          <marker
            key={kind}
            id={`${prefix}-${kind}`}
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="9"
            markerHeight="9"
            markerUnits="userSpaceOnUse"
            orient="auto-start-reverse"
          >
            <path className={styles.arrow} data-kind={kind} d="M1 1.5 8.5 5 1 8.5Z" />
          </marker>
        ))}
      </defs>
    </svg>
  );
}

function LegendLine({ kind }: { readonly kind: EdgeKind }) {
  return (
    <svg className={styles.legendLine} viewBox="0 0 28 8" aria-hidden="true" focusable="false">
      <path className={styles.edge} data-kind={kind} d="M1 4h26" />
    </svg>
  );
}

const ARROWS: Readonly<Record<string, Direction>> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

/** The narrowest canvas that keeps the step's details beside the graph rather than below it. */
const BESIDE_WIDTH = 720;

/** How much of a canvas the details beside it cover, from its right edge. */
const BESIDE_COVERS = 408;

/** The least height of a canvas being composed, so a step's form beside it has room. */
const COMPOSING_HEIGHT = 680;

/** A point the canvas moves to, and how many moves came before, so a second move to it moves. */
interface Target {
  readonly x: number;
  readonly y: number;
  readonly turn: number;
}

/** Keeps the canvas on the chosen step when the keyboard or a link chose it. */
function Follow({ target, offset }: { readonly target: Target | null; readonly offset: number }) {
  const flow = useReactFlow();

  useEffect(() => {
    if (target !== null) {
      const zoom = flow.getZoom();

      void flow.setCenter(target.x + offset / zoom, target.y, { zoom, duration: 240 });
    }
  }, [target, offset, flow]);

  return null;
}

function nodeElement(canvas: HTMLElement | null, id: string): HTMLElement | null {
  const nodes = canvas?.querySelectorAll<HTMLElement>(".react-flow__node") ?? [];

  return Array.from(nodes).find((element) => element.dataset.id === id) ?? null;
}

/**
 * A workflow's steps as a graph: its input on the left, a column for each
 * layer, its result on the right, and an arrow for every value, condition
 * and dependency between them. It pans and zooms, with a map of the whole.
 *
 * Choosing a step, by clicking it or with the keyboard, lights the paths
 * that lead to it and from it and shows its details. The arrow keys move
 * between steps, Enter chooses the step in focus, and Escape lets it go.
 */
export function StepsGraph({
  view,
  selected = null,
  onSelect,
}: {
  readonly view: WorkflowView;
  readonly selected?: string | null;
  readonly onSelect?: (step: string | null) => void;
}) {
  const composing = use(ComposingContext);
  const editing = composing !== null;
  const layered = useMemo(() => layers(view), [view]);
  const wide = useMemo(() => wideLayers(view), [view]);
  const [chosenEdge, setChosenEdge] = useState<string | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [arriving, setArriving] = useState<string | null>(null);
  const [folded, setFolded] = useState<ReadonlySet<number>>(() => new Set());
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const openSteps = useMemo(
    (): Opening => ({
      opened,
      toggle: (id) => {
        setOpened((current) => {
          const next = new Set(current);

          if (!next.delete(id)) {
            next.add(id);
          }
          return next;
        });
      },
      path: view.id === undefined || view.id === null ? [] : [view.id],
    }),
    [opened, view.id],
  );
  const chosenLayer =
    layered?.findIndex((layer) => layer.some((step) => step.id === selected)) ?? -1;
  const graph = useMemo(
    () =>
      buildGraph(view, {
        folded: new Set([...folded].filter((layer) => layer !== chosenLayer)),
        sizes: new Map([...opened].map((id) => [id, OPEN_SIZE] as const)),
      }) ?? NO_GRAPH,
    [view, folded, chosenLayer, opened],
  );
  const prefix = `azathoth-arrow-${useId().replace(/[^\w-]/g, "")}`;
  const drawnNodes = useMemo(() => flowNodes(graph), [graph]);
  const drawnEdges = useMemo(() => flowEdges(graph), [graph]);
  const [nodes, setNodes, onNodesChange] = useNodesState(drawnNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(drawnEdges);
  const canvas = useRef<HTMLDivElement>(null);
  const height = editing ? Math.max(canvasHeight(graph), COMPOSING_HEIGHT) : canvasHeight(graph);
  const [width, setWidth] = useState<number | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const chosen = nodeOfStep(graph, selected);
  const [openedOn] = useState(chosen);
  const lit = useMemo(() => (chosen === null ? null : highlight(graph, chosen)), [graph, chosen]);
  const beside = width !== null && width >= BESIDE_WIDTH;
  const opening = useMemo(() => (width === null ? [] : openingNodes(graph, width)), [graph, width]);
  const openedAt = useMemo(() => {
    const node = graph.nodes.find((each) => each.id === openedOn);

    return width === null || node === undefined
      ? undefined
      : viewportOn(node, { width, height }, width >= BESIDE_WIDTH ? BESIDE_COVERS : 0);
  }, [graph, width, height, openedOn]);
  const shownNodes = useMemo(
    () =>
      nodes.map((node) => ({
        ...node,
        selected: node.id === chosen,
        className: lit === null || lit.nodes.has(node.id) ? undefined : styles.dimmed,
      })),
    [nodes, chosen, lit],
  );
  const shownEdges = useMemo(
    () =>
      edges.map((edge) => {
        const dimmed = lit !== null && !lit.edges.has(edge.id);

        return {
          ...edge,
          selected: edge.id === chosenEdge || (lit?.edges.has(edge.id) ?? false),
          className: dimmed ? styles.dimmed : undefined,
          data: edge.data === undefined ? undefined : { ...edge.data, dimmed },
        };
      }),
    [edges, lit, chosenEdge],
  );
  const edge = graph.edges.find((each) => each.id === chosenEdge) ?? null;

  useLayoutEffect(() => {
    setWidth(canvas.current?.clientWidth ?? 0);
  }, []);

  useEffect(() => {
    setNodes(drawnNodes);
    setEdges(drawnEdges);
  }, [drawnNodes, drawnEdges, setNodes, setEdges]);

  useEffect(() => {
    const node = graph.nodes.find((each) => each.id === arriving);

    if (node !== undefined) {
      setTarget((last) => ({ x: node.x, y: node.y, turn: (last?.turn ?? 0) + 1 }));
      setArriving(null);
    }
  }, [graph, arriving]);

  const fold = (layer: number): void => {
    setFolded((last) => {
      const next = new Set(last);

      if (!next.delete(layer)) {
        next.add(layer);
      }
      return next;
    });
  };

  const choose = (id: string | null, follow: boolean): void => {
    const foldedLayer = id === null ? null : layerOfFold(id);

    if (foldedLayer !== null) {
      fold(foldedLayer);
      return;
    }

    const step = id === null ? null : stepOfNode(id);

    if (id !== null && step === null) {
      return;
    }
    setChosenEdge(null);
    onSelect?.(step);

    const node = graph.nodes.find((each) => each.id === id);

    if (follow && node !== undefined) {
      setTarget((last) => ({ x: node.x, y: node.y, turn: (last?.turn ?? 0) + 1 }));
    }
  };

  const chosenStep = chosen === null ? null : stepOfNode(chosen);

  const add = (kind: StepKind): void => {
    if (composing === null) {
      return;
    }

    const id = composing.newId();
    const specification = composing.newId();

    composing.change((document) =>
      addStep(document, kind, { step: id, specification }, chosenStep === null ? [] : [chosenStep]),
    );
    setArriving(stepNode(id));
    onSelect?.(id);
  };

  const removeChosenStep = (): void => {
    if (composing !== null && chosenStep !== null) {
      composing.change((document) => removeStep(document, chosenStep));
      onSelect?.(null);
    }
  };

  const removeChosenEdge = (): void => {
    const edit = edge === null ? null : unjoining(edge);

    if (composing !== null && edit !== null) {
      composing.change(edit);
    }
    setChosenEdge(null);
  };

  const join = ({ source, target }: Connection): void => {
    const joined = composing === null ? null : joining(composing.document, source, target);

    if (composing !== null && joined !== null) {
      if (joined.edit !== null) {
        composing.change(joined.edit);
      }
      setOffer(joined.offer);
    }
  };

  const joinable = ({ source, target }: Connection | FlowEdge): boolean =>
    composing !== null && joining(composing.document, source, target) !== null;

  const pass = (output: string): void => {
    if (composing !== null && offer?.kind === "pass") {
      const from = stepOfNode(offer.from);
      const to = stepOfNode(offer.to);

      if (from !== null && to !== null) {
        composing.change((document) =>
          addInput(document, to, output, { kind: "step", step: from, name: output }),
        );
      }
    }
    setOffer(null);
  };

  const makeResult = (output: string): void => {
    const from = offer === null ? null : stepOfNode(offer.from);

    if (composing !== null && from !== null) {
      composing.change((document) => setResult(document, { step: from, name: output }));
    }
    setOffer(null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const inDetails =
      event.target instanceof Element &&
      event.target.closest("aside, input, textarea, select") !== null;

    if (inDetails && event.key !== "Escape") {
      return;
    }

    const focused =
      event.target instanceof HTMLElement
        ? (event.target.closest<HTMLElement>(".react-flow__node")?.dataset.id ?? null)
        : null;

    if (event.key === "Escape") {
      if (offer !== null || chosenEdge !== null) {
        event.preventDefault();
        setOffer(null);
        setChosenEdge(null);
      } else if (chosen !== null) {
        event.preventDefault();
        choose(null, false);
      }
      return;
    }
    if (editing && (event.key === "Delete" || event.key === "Backspace")) {
      if (edge !== null) {
        event.preventDefault();
        removeChosenEdge();
      } else if (chosenStep !== null) {
        event.preventDefault();
        removeChosenStep();
      }
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      if (focused !== null && (stepOfNode(focused) !== null || layerOfFold(focused) !== null)) {
        event.preventDefault();
        choose(focused, false);
      }
      return;
    }

    const direction = ARROWS[event.key];
    const from = focused ?? chosen;

    if (direction === undefined) {
      return;
    }

    const to =
      from === null
        ? (graph.nodes.find((node) => node.step !== null)?.id ?? null)
        : neighbour(graph, from, direction);

    if (to !== null && layerOfFold(to) !== null) {
      event.preventDefault();
      nodeElement(canvas.current, to)?.focus({ preventScroll: true });
    } else if (to !== null && stepOfNode(to) !== null) {
      event.preventDefault();
      choose(to, true);
      nodeElement(canvas.current, to)?.focus({ preventScroll: true });
    }
  };

  const inspector =
    chosen === null ? null : (
      <StepInspector
        graph={graph}
        id={chosen}
        onSelect={(id) => {
          choose(id, true);
        }}
        onClose={() => {
          choose(null, false);
        }}
      />
    );

  return (
    <figure className={styles.figure}>
      <div ref={canvas} className={styles.canvas} style={{ height }} onKeyDown={onKeyDown}>
        <Arrowheads prefix={prefix} />
        <Markers value={prefix}>
          <OpeningContext value={openSteps}>
            {width !== null && (
              <ReactFlow
                className={styles.flow}
                aria-label="The workflow's steps as a graph"
                nodes={shownNodes}
                edges={shownEdges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onNodeClick={(_, node) => {
                  choose(node.id, false);
                }}
                onPaneClick={() => {
                  choose(null, false);
                  setOffer(null);
                }}
                onEdgeClick={(_, clicked) => {
                  if (editing) {
                    setChosenEdge(clicked.id);
                    setOffer(null);
                  }
                }}
                onConnect={join}
                isValidConnection={joinable}
                nodeTypes={NODE_TYPES}
                edgeTypes={EDGE_TYPES}
                nodesDraggable={false}
                nodesConnectable={editing}
                elementsSelectable={false}
                zoomOnScroll={false}
                panOnScroll={false}
                preventScrolling={false}
                minZoom={minimumZoom(graph, { width, height })}
                maxZoom={1.75}
                onlyRenderVisibleElements={graph.nodes.length > VISIBLE_ONLY_AFTER}
                fitView={openedAt === undefined}
                fitViewOptions={{ padding: 0.1, maxZoom: 1, nodes: opening }}
                defaultViewport={openedAt}
                attributionPosition="top-right"
              >
                <Background variant={BackgroundVariant.Dots} gap={22} size={1.3} />
                <Controls showInteractive={false} position="bottom-left" />
                {editing && (
                  <Panel
                    position="top-left"
                    style={{
                      maxWidth:
                        beside && chosen !== null
                          ? Math.max(0, width - BESIDE_COVERS - 32)
                          : undefined,
                    }}
                  >
                    <ComposerBar
                      graph={graph}
                      chosen={chosen}
                      edge={edge}
                      offer={offer}
                      onAdd={add}
                      onRemoveStep={removeChosenStep}
                      onRemoveEdge={removeChosenEdge}
                      onPass={pass}
                      onResult={makeResult}
                      onDismiss={() => {
                        setOffer(null);
                      }}
                    />
                  </Panel>
                )}
                {wide.length > 0 && (
                  <Panel position={editing ? "bottom-center" : "top-left"} className={styles.folds}>
                    <span className={styles.foldsTitle}>Wide layers</span>
                    {wide.map((layer) => {
                      const isFolded = folded.has(layer) && layer !== chosenLayer;

                      return (
                        <button
                          key={layer}
                          type="button"
                          className={styles.foldButton}
                          aria-pressed={isFolded}
                          disabled={layer === chosenLayer}
                          title={layer === chosenLayer ? "It holds the chosen step." : undefined}
                          aria-label={`${isFolded ? "Unfold" : "Fold"} layer ${String(layer + 1)}`}
                          onClick={() => {
                            fold(layer);
                          }}
                        >
                          Layer {layer + 1}
                          <span className={styles.foldCount}>
                            {layered?.[layer]?.length ?? 0} steps
                          </span>
                        </button>
                      );
                    })}
                  </Panel>
                )}
                {!(beside && chosen !== null) && (
                  <MiniMap
                    position="bottom-right"
                    pannable
                    zoomable
                    nodeClassName={minimapClass}
                    nodeBorderRadius={6}
                    style={{ width: 168, height: 104 }}
                    ariaLabel="A map of the whole graph"
                  />
                )}
                <Follow
                  target={target}
                  offset={beside && chosen !== null ? BESIDE_COVERS / 2 : 0}
                />
              </ReactFlow>
            )}
          </OpeningContext>
        </Markers>
        {beside && inspector !== null && <div className={styles.beside}>{inspector}</div>}
      </div>
      {!beside && inspector}
      <figcaption className={styles.legend}>
        <span className={styles.legendItem}>
          <LegendLine kind="data" />
          passes a value
        </span>
        <span className={styles.legendItem}>
          <LegendLine kind="condition" />
          decides whether it runs
        </span>
        <span className={styles.legendItem}>
          <LegendLine kind="order" />
          runs after
        </span>
        <span className={styles.hint}>
          {editing
            ? "Drag from a step's right edge to another step to run it after; Delete removes what is chosen."
            : "Choose a step for its details and paths; the arrow keys move between steps."}
        </span>
      </figcaption>
    </figure>
  );
}
