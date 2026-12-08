import type { BudgetMutation } from "../types/budget";

export type UnsyncedStatus = "waiting" | "failed";

const CONNECTION_ERROR = /network|fetch failed|failed to fetch|timed? ?out|offline|could not connect|connection/i;

/** Which expenses still have a queued write, and whether the server has rejected one. */
export function unsyncedExpenseStatus(
  items: readonly { kind: BudgetMutation["kind"] | string; payload: Record<string, unknown>; lastError?: string }[],
): Map<string, UnsyncedStatus> {
  const status = new Map<string, UnsyncedStatus>();
  for (const item of items) {
    if (item.kind !== "insert_transaction" && item.kind !== "update_transaction") continue;
    const id = String(item.payload.id ?? "");
    if (!id || status.get(id) === "failed") continue;
    status.set(id, item.lastError && !CONNECTION_ERROR.test(item.lastError) ? "failed" : "waiting");
  }
  return status;
}
