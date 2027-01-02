import type { BudgetMutation } from "@/types/budget";

type Entry = { cycleId: string; cents: number } | null;
export type PendingSpend = { used: number; entryCount: number };

const text = (value: unknown) => (typeof value === "string" && value ? value : null);
const entry = (cycleId: unknown, amount: unknown): Entry => {
  const id = text(cycleId);
  const cents = Math.round(Number(amount) * 100);
  return id && amount != null && Number.isFinite(cents) ? { cycleId: id, cents } : null;
};

/** The entry one queued change is about, as it was before the change and as it will be after it. */
function readChange(item: BudgetMutation): { id: string; before: Entry; after: Entry } | null {
  const p = item.payload ?? {};
  const debt = item.kind === "record_debt_payment" || item.kind === "void_debt_payment";
  const id = text(debt ? p.budget_transaction_id : p.id);
  if (!id || item.terminalOutcome) return null;
  const now = entry(p.cycle_id, p.amount);
  switch (item.kind) {
    case "insert_transaction":
    case "record_debt_payment":
      return now && { id, before: null, after: now };
    case "update_transaction": {
      // Edits queued by older versions did not keep the amount, so their effect is unknown.
      const before = entry(p.cycle_id, p.previous_amount);
      return now && before && { id, before, after: now };
    }
    case "void_debt_payment":
      // A voided payment stays in the list at zero.
      return now && { id, before: now, after: { ...now, cents: 0 } };
    case "delete_transaction": {
      const row = p.local_transaction_snapshot as { cycleId?: unknown; amount?: unknown } | undefined;
      const before = entry(row?.cycleId, row?.amount);
      return p.cancel_requested === true || !before ? null : { id, before, after: null };
    }
    default:
      return null;
  }
}

/**
 * What expense changes still waiting on this phone will add to, or take from, each month's
 * server total. Only the first and last state of each entry count, however often it was changed.
 */
export function pendingSpendByCycle(queued: readonly BudgetMutation[], userId: string): Map<string, PendingSpend> {
  const entries = new Map<string, { before: Entry; after: Entry }>();
  // The queue is newest first.
  for (const item of [...queued].reverse()) {
    const change = item.userId === userId ? readChange(item) : null;
    if (change) entries.set(change.id, { before: entries.has(change.id) ? entries.get(change.id)!.before : change.before, after: change.after });
  }
  const byCycle = new Map<string, { cents: number; entryCount: number }>();
  const add = (row: Entry, sign: 1 | -1) => {
    if (!row) return;
    const sum = byCycle.get(row.cycleId) ?? { cents: 0, entryCount: 0 };
    byCycle.set(row.cycleId, { cents: sum.cents + sign * row.cents, entryCount: sum.entryCount + sign });
  };
  for (const { before, after } of entries.values()) { add(before, -1); add(after, 1); }
  return new Map([...byCycle].map(([id, sum]) => [id, { used: sum.cents / 100, entryCount: sum.entryCount }]));
}
