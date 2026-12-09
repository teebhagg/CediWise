export type InsightInputs = {
  userId: string;
  activeCycleId: string;
  cycleEndDate: string | null;
  categories: { id: string; name: string; limitAmount: number; bucket: string }[];
  aggregateRevision: string | null;
  aggregateStatus: string | null;
  aggregateCategories: { categoryId: string | null; bucket: string; amount: number }[];
  spentTotal: number | null;
  spentByBucket: { needs: number | null; wants: number | null; savings: number | null };
  pendingCount: number;
  historyRevision: string | null;
};

/**
 * Stable identity for the values that determine the spending insight. Object
 * identities change on every render, so effects keyed on them re-fetch
 * needlessly; this key changes only when a value that matters changes.
 */
export function buildInsightInputKey(inputs: InsightInputs): string {
  return JSON.stringify([
    inputs.userId,
    inputs.activeCycleId,
    inputs.cycleEndDate,
    inputs.categories.map((c) => [c.id, c.name, c.limitAmount, c.bucket]),
    inputs.aggregateRevision,
    inputs.aggregateStatus,
    inputs.aggregateCategories.map((c) => [c.categoryId, c.bucket, c.amount]),
    inputs.spentTotal,
    inputs.spentByBucket,
    inputs.pendingCount,
    inputs.historyRevision,
  ]);
}
