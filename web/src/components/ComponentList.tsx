import { useId, useState, type ReactNode } from "react";

import {
  isBenchmarkSummary,
  isToolSummary,
  type Revision,
  type Summary,
  type WorkflowVariant,
} from "../api/types";
import { DESCRIPTIONS, detailPath, matches, type Kind } from "../kinds";
import { useImporter } from "../importing";
import { useList, useWorkflowLinks } from "../queries";
import buttons from "./Buttons.module.css";
import { Command } from "./Command";
import styles from "./ComponentList.module.css";
import { DropZone, ImportButton, ImportOutcomes } from "./Importing";
import { InstanceLink } from "./InstanceLink";
import { Notice } from "./Notice";
import { RelativeTime } from "./RelativeTime";
import { SensitivityLabel } from "./SensitivityLabel";
import { DraftList } from "./WorkflowEditor";

interface Column {
  readonly header: string;
  readonly cell: (summary: Summary) => ReactNode;
}

const COUNT_COLUMNS: Readonly<Record<Kind, readonly Column[]>> = {
  workflows: [],
  tools: [
    {
      header: "Implementations",
      cell: (tool) => (isToolSummary(tool) ? tool.implementation_count : null),
    },
    { header: "Tests", cell: (tool) => (isToolSummary(tool) ? tool.test_case_count : null) },
  ],
  benchmarks: [
    {
      header: "Cases",
      cell: (benchmark) => (isBenchmarkSummary(benchmark) ? benchmark.case_count : null),
    },
    {
      header: "Label",
      cell: (benchmark) =>
        isBenchmarkSummary(benchmark) ? (
          <SensitivityLabel sensitivity={benchmark.sensitivity} />
        ) : null,
    },
  ],
};

function RevisionCell({ revision }: { readonly revision: Revision }) {
  return (
    <span className={styles.revision}>
      <span className={styles.revisionNumber}>{revision.number}</span>
      {revision.identical_to !== null && (
        <span className={styles.identical}>same as {revision.identical_to}</span>
      )}
    </span>
  );
}

/** How many workflows a cell of calls names before it counts the rest. */
const NAMED_CALLS = 3;

/** The workflows one workflow calls, or is called by, each linking to its page (ADR 0019). */
function CallsCell({
  ids,
  names,
}: {
  readonly ids: readonly string[];
  readonly names: ReadonlyMap<string, string>;
}) {
  if (ids.length === 0) {
    return null;
  }

  const more = ids.length - NAMED_CALLS;

  return (
    <span className={styles.calls}>
      {ids.slice(0, NAMED_CALLS).map((id) => (
        <InstanceLink key={id} className={styles.link} to={`/workflows/${id}`}>
          {names.get(id) ?? id}
        </InstanceLink>
      ))}
      {more > 0 && <span className={styles.more}>and {more} more</span>}
    </span>
  );
}

/**
 * What a workflow with variants says under its name: the models it always
 * uses, and on the first of its group, how many more have the same steps,
 * with a button that shows or hides them (ADR 0019).
 */
function Variant({
  models,
  more,
  open,
  onToggle,
}: {
  readonly models: readonly string[] | undefined;
  readonly more: number;
  readonly open: boolean;
  readonly onToggle: () => void;
}) {
  if (models === undefined) {
    return null;
  }

  return (
    <span className={styles.variant}>
      {models.length > 0 && <span>Always uses {models.join(", ")}</span>}
      {more > 0 && (
        <button type="button" className={styles.clear} aria-expanded={open} onClick={onToggle}>
          {open
            ? `Hide the ${String(more)} with the same steps`
            : `+${String(more)} more with the same steps`}
        </button>
      )}
    </span>
  );
}

/** Rows that stand in for a list while it loads. */
export function Skeleton({ label }: { readonly label: string }) {
  return (
    <div className={styles.skeleton} role="status" aria-label={label}>
      {[0, 1, 2].map((row) => (
        <div key={row} className={styles.skeletonRow}>
          <span className={styles.bar} />
          <span className={styles.barShort} />
        </div>
      ))}
    </div>
  );
}

/** One kind's list: every component of the kind in the local instance, filtered as typed. */
export function ComponentList({ kind }: { readonly kind: Kind }) {
  const description = DESCRIPTIONS[kind];
  const list = useList(kind);
  const [filter, setFilter] = useState("");
  const filterId = useId();
  const links = useWorkflowLinks(kind === "workflows");
  const [topOnly, setTopOnly] = useState(true);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const calls = new Map((links.data?.items ?? []).map((link) => [link.workflow_id, link.calls]));
  const groups = new Map<string, readonly WorkflowVariant[]>();

  for (const group of kind === "workflows" ? (links.data?.variants ?? []) : []) {
    for (const variant of group) {
      groups.set(variant.workflow_id, group);
    }
  }
  const callers = new Map<string, string[]>();

  for (const [caller, called] of calls) {
    for (const id of called) {
      callers.set(id, [...(callers.get(id) ?? []), caller]);
    }
  }

  const linked = kind === "workflows" && calls.size > 0;
  const narrowed = linked && topOnly && filter.trim() === "";
  const names = new Map((list.data ?? []).map((summary) => [summary.id, summary.name]));
  const visible = (summary: Summary): boolean =>
    matches(summary, filter) && !(narrowed && callers.has(summary.id));
  const grouped = filter.trim() === "";
  const keyOf = (id: string): string | undefined => groups.get(id)?.[0]?.workflow_id;
  const modelsOf = (id: string): readonly string[] | undefined =>
    groups.get(id)?.find((each) => each.workflow_id === id)?.models;
  const listed = (list.data ?? []).filter(visible);
  const firsts = new Map<string, string>();
  const others = new Map<string, number>();

  for (const summary of listed) {
    const key = keyOf(summary.id);

    if (key !== undefined) {
      if (firsts.has(key)) {
        others.set(key, (others.get(key) ?? 0) + 1);
      } else {
        firsts.set(key, summary.id);
      }
    }
  }

  // A workflow with variants is listed once, the rest of its group under it
  // until they are shown; typing a filter lists every workflow it matches.
  const rowsShown = listed.filter((summary) => {
    const key = keyOf(summary.id);

    return !grouped || key === undefined || firsts.get(key) === summary.id || opened.has(key);
  });
  const moreUnder = (id: string): number => {
    const key = keyOf(id);

    return grouped && key !== undefined && firsts.get(key) === id ? (others.get(key) ?? 0) : 0;
  };
  const toggle = (key: string): void => {
    setOpened((current) => {
      const next = new Set(current);

      if (!next.delete(key)) {
        next.add(key);
      }
      return next;
    });
  };
  const plural = description.title.toLowerCase();
  const columns = COUNT_COLUMNS[kind];
  const importer = useImporter(kind);
  const importFiles = (files: File[]) => {
    void importer.importFiles(files);
  };

  let body: ReactNode;

  if (list.isPending) {
    body = <Skeleton label={`Loading ${plural}`} />;
  } else if (list.isError) {
    body = <Notice title={`Couldn't load ${plural}`}>{list.error.message}</Notice>;
  } else if (list.data.length === 0) {
    body = (
      <div className={styles.empty}>
        <p className={styles.emptyTitle}>No {plural} yet</p>
        <p className={styles.emptyText}>
          Your local instance has no {plural}. Drop a {description.singular} document anywhere on
          this page, or choose one.
        </p>
        <ImportButton kind={kind} busy={importer.busy} onFiles={importFiles} quiet />
        <p className={styles.emptyText}>Or import one from your terminal:</p>
        <Command command={description.importCommand} />
      </div>
    );
  } else {
    const shown = rowsShown;

    body =
      shown.length === 0 ? (
        <Notice title={`No ${plural} match “${filter.trim()}”`} tone="note">
          <p>
            <button
              type="button"
              className={styles.clear}
              onClick={() => {
                setFilter("");
              }}
            >
              Clear the filter
            </button>
          </p>
        </Notice>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Version</th>
              {columns.map((column) => (
                <th key={column.header} scope="col" className={styles.number}>
                  {column.header}
                </th>
              ))}
              {linked && (
                <>
                  <th scope="col">Calls</th>
                  <th scope="col">Called by</th>
                </>
              )}
              <th scope="col" className={styles.number}>
                Revision
              </th>
              <th scope="col">Imported</th>
              <th className={styles.remote} aria-hidden="true" />
            </tr>
          </thead>
          <tbody>
            {shown.map((summary) => (
              <tr key={`${summary.id}@${summary.version}`}>
                <td className={styles.name}>
                  <div className={styles.nameStack}>
                    <InstanceLink className={styles.link} to={detailPath(kind, summary)}>
                      {summary.name}
                    </InstanceLink>
                    <span className={styles.description}>{summary.description}</span>
                    <Variant
                      models={modelsOf(summary.id)}
                      more={moreUnder(summary.id)}
                      open={opened.has(keyOf(summary.id) ?? "")}
                      onToggle={() => {
                        toggle(keyOf(summary.id) ?? "");
                      }}
                    />
                  </div>
                </td>
                <td className={styles.version} data-label="Version">
                  {summary.version}
                </td>
                {columns.map((column) => (
                  <td key={column.header} className={styles.number} data-label={column.header}>
                    {column.cell(summary)}
                  </td>
                ))}
                {linked && (
                  <>
                    <td data-label="Calls">
                      <CallsCell ids={calls.get(summary.id) ?? []} names={names} />
                    </td>
                    <td data-label="Called by">
                      <CallsCell ids={callers.get(summary.id) ?? []} names={names} />
                    </td>
                  </>
                )}
                <td className={styles.number} data-label="Revision">
                  <RevisionCell revision={summary.revision} />
                </td>
                <td className={styles.when} data-label="Imported">
                  <RelativeTime iso={summary.revision.imported_at} />
                </td>
                <td className={styles.remote} data-slot="remote-status" aria-hidden="true" />
              </tr>
            ))}
          </tbody>
        </table>
      );
  }

  const total = list.data?.length ?? 0;
  const shownCount = rowsShown.length;

  return (
    <DropZone kind={kind} onFiles={importFiles}>
      <div className={styles.page}>
        <header className={styles.header}>
          <div className={styles.titles}>
            <h1 className={styles.title}>{description.title}</h1>
            <p className={styles.lead}>{description.lead}</p>
          </div>
          <div className={styles.actions}>
            {total > 0 && (
              <ImportButton kind={kind} busy={importer.busy} onFiles={importFiles} quiet />
            )}
            {kind === "workflows" && (
              <InstanceLink className={buttons.primary} to="/workflows/new">
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  focusable="false"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
                New workflow
              </InstanceLink>
            )}
            {kind === "tools" && (
              <InstanceLink className={buttons.primary} to="/tools/from-mcp">
                From an MCP server
              </InstanceLink>
            )}
            {kind === "benchmarks" && (
              <InstanceLink className={buttons.primary} to="/benchmarks/new">
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  focusable="false"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
                New benchmark
              </InstanceLink>
            )}
          </div>
        </header>
        {kind === "workflows" && (
          <DraftList known={new Set(list.data?.map((summary) => summary.id) ?? [])} />
        )}
        <ImportOutcomes kind={kind} outcomes={importer.outcomes} onDismiss={importer.dismiss} />
        {total > 0 && (
          <div className={styles.toolbar}>
            <label className="visually-hidden" htmlFor={filterId}>
              Filter {plural}
            </label>
            <input
              id={filterId}
              className={styles.filter}
              type="search"
              value={filter}
              placeholder="Filter by name, description, version or id"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                setFilter(event.target.value);
              }}
            />
            {linked && (
              <label className={styles.topOnly}>
                <input
                  type="checkbox"
                  checked={topOnly}
                  onChange={(event) => {
                    setTopOnly(event.target.checked);
                  }}
                />
                Only workflows nothing else calls
              </label>
            )}
            <p className={styles.count} aria-live="polite">
              {shownCount === total && filter.trim() === ""
                ? `${String(total)} ${total === 1 ? description.singular : plural}`
                : `${String(shownCount)} of ${String(total)}`}
            </p>
          </div>
        )}
        {body}
      </div>
    </DropZone>
  );
}
