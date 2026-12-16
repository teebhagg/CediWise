import { computeLocalCycleTotals } from "../budgetLocalTotals";

const CYCLE = { id: "cycle-1", startDate: "2026-11-25", endDate: "2026-12-24" };
const COMPLETE = { state: "complete" as const, windowStart: "2026-10-25", windowEnd: "2026-12-31", revision: "7" };

const tx = (id: string, bucket: "needs" | "wants" | "savings", amount: number, cycleId = "cycle-1") => ({
  id, bucket, amount, cycleId,
});

describe("computeLocalCycleTotals", () => {
  it("sums the active cycle from the local ledger when history is complete", () => {
    const totals = computeLocalCycleTotals(
      [tx("a", "needs", 300), tx("b", "needs", 132.06), tx("c", "wants", 0.5), tx("old", "needs", 99, "cycle-0")],
      CYCLE,
      COMPLETE,
    );
    expect(totals).toEqual({
      total: 432.56,
      buckets: { needs: 432.06, wants: 0.5, savings: 0 },
    });
  });

  it("keeps offline-added rows that are not yet confirmed by the server", () => {
    const totals = computeLocalCycleTotals([tx("queued-only", "wants", 12)], CYCLE, COMPLETE);
    expect(totals?.total).toBe(12);
  });

  it("uses the local ledger when coverage is stale after an offline write", () => {
    const totals = computeLocalCycleTotals([tx("a", "needs", 20)], CYCLE, { ...COMPLETE, state: "stale" });
    expect(totals?.total).toBe(20);
  });

  it("returns null when the local window does not reach the cycle start", () => {
    expect(computeLocalCycleTotals([tx("a", "needs", 1)], CYCLE, { ...COMPLETE, windowStart: "2026-12-01" })).toBeNull();
  });

  it("returns null while history is only partly loaded", () => {
    expect(computeLocalCycleTotals([tx("a", "needs", 1)], CYCLE, { ...COMPLETE, state: "partial" })).toBeNull();
  });

  it("returns null when there is no coverage yet", () => {
    expect(computeLocalCycleTotals([], CYCLE, undefined)).toBeNull();
  });
});
