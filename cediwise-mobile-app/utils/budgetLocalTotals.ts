import type { BudgetBucket, BudgetHistoryCoverage } from "../types/budget";

export type LocalCycleTotals = {
  total: number;
  buckets: Record<BudgetBucket, number>;
};

type LedgerRow = { bucket: BudgetBucket; amount: number; cycleId: string | null };

/**
 * Cycle spending from the on-device ledger. Valid only when the local history
 * window is complete back to the cycle start, so no server row is missing.
 * Rows still queued offline are included: they are the user's own writes.
 */
export function computeLocalCycleTotals(
  transactions: readonly LedgerRow[],
  cycle: { id: string; startDate: string } | null | undefined,
  coverage: Pick<BudgetHistoryCoverage, "state" | "windowStart"> | null | undefined,
): LocalCycleTotals | null {
  if (!cycle || !coverage) return null;
  // "stale" means the cached window still holds this account's rows and only a server
  // re-check is pending (e.g. after an offline write); the local ledger is the best total.
  // "partial" (a scan still loading rows) stays hidden.
  if (coverage.state !== "complete" && coverage.state !== "stale") return null;
  if (coverage.windowStart > cycle.startDate) return null;
  const buckets: Record<BudgetBucket, number> = { needs: 0, wants: 0, savings: 0 };
  for (const row of transactions) {
    if (row.cycleId !== cycle.id) continue;
    buckets[row.bucket] += row.amount;
  }
  const round = (value: number) => Math.round(value * 100) / 100;
  const roundedBuckets = {
    needs: round(buckets.needs),
    wants: round(buckets.wants),
    savings: round(buckets.savings),
  };
  return {
    total: round(roundedBuckets.needs + roundedBuckets.wants + roundedBuckets.savings),
    buckets: roundedBuckets,
  };
}
