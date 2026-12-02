import { QueryClientContext } from "@tanstack/react-query";
import { use } from "react";

import { useDetail } from "../queries";

function FetchedWorkflowName({ id }: { readonly id: string }) {
  const detail = useDetail("workflows", { id }, null);

  return <>{detail.data?.name ?? id}</>;
}

/**
 * The name of a workflow a step runs, read from the instance, or its ID
 * until it is read, when the instance does not hold it, or where nothing is
 * read from an instance at all (ADR 0020).
 */
export function WorkflowName({ id }: { readonly id: string }) {
  return use(QueryClientContext) === undefined ? <>{id}</> : <FetchedWorkflowName id={id} />;
}
