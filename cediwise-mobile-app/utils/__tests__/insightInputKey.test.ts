/**
 * The spending-insight effect re-ran on every budget state update, because its
 * dependencies were object identities that change on each render. It must
 * re-run only when a value that changes the insight changes.
 */
import { buildInsightInputKey } from "@/utils/insightInputKey";

const base = () => ({
  userId: "u1",
  activeCycleId: "c1",
  cycleEndDate: "2026-12-24",
  categories: [{ id: "k1", name: "Food", limitAmount: 100, bucket: "needs" as const }],
  aggregateRevision: "7",
  aggregateStatus: "exact",
  aggregateCategories: [{ categoryId: "k1", bucket: "needs" as const, amount: 40 }],
  spentTotal: 40,
  spentByBucket: { needs: 40, wants: 0, savings: 0 },
  pendingCount: 0,
  historyRevision: "7",
});

describe("buildInsightInputKey", () => {
  it("is the same for equal inputs built as new objects", () => {
    expect(buildInsightInputKey(base())).toBe(buildInsightInputKey(base()));
  });

  it("changes when a value that affects the insight changes", () => {
    const changed = { ...base(), spentTotal: 41 };
    expect(buildInsightInputKey(changed)).not.toBe(buildInsightInputKey(base()));
    const limit = { ...base(), categories: [{ id: "k1", name: "Food", limitAmount: 200, bucket: "needs" as const }] };
    expect(buildInsightInputKey(limit)).not.toBe(buildInsightInputKey(base()));
  });

  it("changes when there are pending writes", () => {
    expect(buildInsightInputKey({ ...base(), pendingCount: 1 })).not.toBe(buildInsightInputKey(base()));
  });
});
