import { supabase } from "../supabase";
import {
  readBudgetCycleTotals,
  readBudgetCycleTotalsForUser,
  claimBudgetCycleStaleRecovery,
  readBudgetInsights,
  readBudgetMonthTotals,
  readBudgetRolloverIncomeRevision,
} from "../budgetAggregateApi";

jest.mock("../supabase", () => ({ supabase: { rpc: jest.fn() } }));

const rpc = supabase!.rpc as jest.Mock;
const cycleId = "11111111-1111-4111-8111-111111111111";
const anotherCycleId = "33333333-3333-4333-8333-333333333333";
const categoryId = "22222222-2222-4222-8222-222222222222";

function validCycleRow(id = cycleId) {
  return {
    cycle_id: id, total: 10, exact_total: "10", count: 1,
    buckets: { needs: 10, wants: 0, savings: 0 },
    categories: [{ bucket: "needs", category_id: categoryId, amount: 10, count: 1 }],
  };
}

describe("revision-bound budget aggregate API", () => {
  beforeEach(() => rpc.mockReset());

  it("reads and validates the rollover income revision", async () => {
    rpc.mockResolvedValueOnce({ data: [{ revision: 7 }], error: null });
    await expect(readBudgetRolloverIncomeRevision()).resolves.toBe("7");
    expect(rpc).toHaveBeenCalledWith("read_budget_rollover_income_revision", {});

    rpc.mockResolvedValueOnce({ data: [{ revision: "invalid" }], error: null });
    await expect(readBudgetRolloverIncomeRevision()).rejects.toMatchObject({ kind: "invalid" });
  });

  it("maps exact cycle, bucket and category totals without changing the server's sums", async () => {
    rpc.mockResolvedValue({ data: [{
      revision: 12,
      cycles: [{
        cycle_id: cycleId,
        total: 37.35,
        exact_total: "37.35",
        count: 3,
        buckets: { needs: 20.1, wants: 10.25, savings: 7 },
        categories: [
          { bucket: "needs", category_id: categoryId, amount: 15.1, count: 2 },
          { bucket: "needs", category_id: null, amount: 5, count: 1 },
        ],
      }],
    }], error: null });

    await expect(readBudgetCycleTotals([cycleId], "12")).resolves.toEqual({
      revision: "12",
      cycles: [{
        cycleId,
        total: 37.35,
        exactTotal: "37.35",
        count: 3,
        buckets: { needs: 20.1, wants: 10.25, savings: 7 },
        categories: [
          { bucket: "needs", categoryId, amount: 15.1, count: 2 },
          { bucket: "needs", categoryId: null, amount: 5, count: 1 },
        ],
      }],
    });
    expect(rpc).toHaveBeenCalledWith("read_budget_cycle_totals", {
      p_cycle_ids: [cycleId], p_expected_revision: "12",
    });
  });

  it("rejects a stale cycle aggregate revision", async () => {
    rpc.mockResolvedValue({ data: [{ revision: 11, cycles: [] }], error: null });
    await expect(readBudgetCycleTotals([], "12")).rejects.toMatchObject({ kind: "stale" });
  });

  it("shares identical background reads across mounted consumers", async () => {
    let resolveRpc!: (value: unknown) => void;
    rpc.mockImplementationOnce(() => new Promise((resolve) => { resolveRpc = resolve; }));
    const first = readBudgetCycleTotalsForUser("user-a", [cycleId], "12");
    const second = readBudgetCycleTotalsForUser("user-a", [cycleId], "12");
    expect(rpc).toHaveBeenCalledTimes(1);
    resolveRpc({ data: [{ revision: 12, cycles: [validCycleRow()] }], error: null });
    await expect(Promise.all([first, second])).resolves.toHaveLength(2);

    await readBudgetCycleTotalsForUser("user-a", [cycleId], "12");
    expect(rpc).toHaveBeenCalledTimes(1);

    rpc.mockResolvedValueOnce({ data: [{ revision: 13, cycles: [validCycleRow()] }], error: null });
    await readBudgetCycleTotalsForUser("user-a", [cycleId], "13");
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("expires background totals and keeps a newer result when an older read finishes late", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-12-01T00:00:00Z"));
    try {
      let resolveOld!: (value: unknown) => void;
      rpc.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }));
      const older = readBudgetCycleTotalsForUser("cache-user", [cycleId], "12");
      rpc.mockResolvedValueOnce({ data: [{ revision: 13, cycles: [validCycleRow()] }], error: null });
      await readBudgetCycleTotalsForUser("cache-user", [cycleId], "13");
      resolveOld({ data: [{ revision: 12, cycles: [validCycleRow()] }], error: null });
      await older;

      const newer = await readBudgetCycleTotalsForUser("cache-user", [cycleId], "13");
      expect(newer.revision).toBe("13");
      expect(rpc).toHaveBeenCalledTimes(2);

      jest.advanceTimersByTime(1_501);
      rpc.mockResolvedValueOnce({ data: [{ revision: 11, cycles: [validCycleRow()] }], error: null });
      await expect(readBudgetCycleTotalsForUser("cache-user", [cycleId], "13"))
        .rejects.toMatchObject({ kind: "stale" });
      expect(rpc).toHaveBeenCalledTimes(3);
    } finally {
      jest.useRealTimers();
    }
  });

  it("releases a failed background read so an explicit retry can succeed", async () => {
    rpc.mockRejectedValueOnce(new Error("temporary network failure"));
    await expect(readBudgetCycleTotalsForUser("retry-user", [cycleId], "12"))
      .rejects.toMatchObject({ kind: "transport" });
    rpc.mockResolvedValueOnce({ data: [{ revision: 12, cycles: [validCycleRow()] }], error: null });
    await expect(readBudgetCycleTotalsForUser("retry-user", [cycleId], "12"))
      .resolves.toMatchObject({ revision: "12" });
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("keeps background reads isolated by account and revision", async () => {
    rpc.mockImplementation((_name, args) => Promise.resolve({
      data: [{ revision: args.p_expected_revision, cycles: [validCycleRow()] }], error: null,
    }));
    await Promise.all([
      readBudgetCycleTotalsForUser("account-a", [cycleId], "12"),
      readBudgetCycleTotalsForUser("account-b", [cycleId], "12"),
      readBudgetCycleTotalsForUser("account-a", [cycleId], "13"),
    ]);
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("limits automatic stale recovery to one attempt per user and rejected revision", () => {
    const userId = `stale-recovery-${Date.now()}`;
    expect(claimBudgetCycleStaleRecovery(userId, "12")).toBe(true);
    expect(claimBudgetCycleStaleRecovery(userId, "12")).toBe(false);
    expect(claimBudgetCycleStaleRecovery(userId, "13")).toBe(true);
    expect(claimBudgetCycleStaleRecovery(`${userId}-other`, "12")).toBe(true);
  });

  it("rejects a missing cycle sum instead of turning it into zero", async () => {
    rpc.mockResolvedValue({ data: [{
      revision: 12,
      cycles: [{ cycle_id: cycleId, count: 0, buckets: { needs: 0, wants: 0, savings: 0 }, categories: [] }],
    }], error: null });
    await expect(readBudgetCycleTotals([cycleId], "12")).rejects.toMatchObject({
      name: "BudgetAggregateRequestError", kind: "invalid",
    });
  });

  it("rejects malformed cycle rows, duplicate rows and invalid totals", async () => {
    rpc.mockResolvedValueOnce({ data: 42, error: null });
    await expect(readBudgetCycleTotals([cycleId], "12")).rejects.toMatchObject({ kind: "invalid" });

    rpc.mockResolvedValueOnce({ data: [{ revision: 12, cycles: [validCycleRow(), validCycleRow()] }], error: null });
    await expect(readBudgetCycleTotals([cycleId, anotherCycleId], "12")).rejects.toMatchObject({ kind: "invalid" });

    rpc.mockResolvedValueOnce({ data: [{ revision: 12, cycles: [{ ...validCycleRow(), count: -1 }] }], error: null });
    await expect(readBudgetCycleTotals([cycleId], "12")).rejects.toMatchObject({ kind: "invalid" });

    rpc.mockResolvedValueOnce({ data: [{ revision: 12, cycles: [{ ...validCycleRow(), categories: [{ bucket: "other", category_id: null, amount: 1, count: 1 }] }] }], error: null });
    await expect(readBudgetCycleTotals([cycleId], "12")).rejects.toMatchObject({ kind: "invalid" });

    rpc.mockResolvedValueOnce({ data: [{ revision: 12, cycles: [{ ...validCycleRow(), categories: [{ bucket: "needs", category_id: categoryId, amount: -1, count: 1 }] }] }], error: null });
    await expect(readBudgetCycleTotals([cycleId], "12")).rejects.toMatchObject({ kind: "invalid" });
  });

  it("maps empty month aggregates and validates optional search and timezone inputs", async () => {
    rpc.mockResolvedValue({ data: [{ revision: 12, total: "0", count: "0" }], error: null });
    await expect(readBudgetMonthTotals({ monthStart: "2026-03-01", expectedRevision: "12", timeZone: "UTC" }))
      .resolves.toEqual({ revision: "12", total: 0, count: 0 });

    await expect(readBudgetMonthTotals({ monthStart: "2026-03-01", expectedRevision: "12", timeZone: "UTC", search: "x".repeat(201) })).rejects.toThrow();
    await expect(readBudgetMonthTotals({ monthStart: "2026-03-01", expectedRevision: "12", timeZone: "UTC", search: "bad\u0001query" })).rejects.toThrow();
    await expect(readBudgetMonthTotals({ monthStart: "2026-03-01", expectedRevision: "12", timeZone: "UTC", bucket: "other" as never })).rejects.toThrow();
    await expect(readBudgetMonthTotals({ monthStart: "2026-03-01", expectedRevision: "12", timeZone: "Bad/Zone" })).rejects.toThrow();
  });

  it("maps server insights and verifies the revision and chart shape", async () => {
    rpc.mockResolvedValue({ data: [{
      revision: 9,
      granularity: "week",
      series: { labels: ["Mar 1", "Mar 8"], values: [10.5, 20], maxValue: 20, avgValue: 15.25 },
      total_spent: 30.5,
      spent_window_span_days: 28,
      average_label: "avg. per week",
      date_range_label: "Mar 1 - Mar 28",
      category_breakdown: [{ name: "Food", categoryId, icon: "food", colorIndex: 0, amount: 30.5, count: 2, percent: 1 }],
    }], error: null });

    const result = await readBudgetInsights({ range: "1M", expectedRevision: "9", timeZone: "UTC", asOf: "2026-03-28T12:00:00Z" });
    expect(result).toEqual({
      revision: "9",
      granularity: "week",
      series: { labels: ["Mar 1", "Mar 8"], values: [10.5, 20], maxValue: 20, avgValue: 15.25 },
      totalSpent: 30.5,
      spentWindowSpanDays: 28,
      averageLabel: "avg. per week",
      dateRangeLabel: "Mar 1 - Mar 28",
      categoryBreakdown: [{ name: "Food", categoryId, icon: "food", colorIndex: 0, amount: 30.5, count: 2, percent: 1 }],
    });
    expect(rpc).toHaveBeenCalledWith("read_budget_insights", {
      p_range: "1M", p_chart_granularity: "auto", p_expected_revision: "9", p_time_zone: "UTC", p_as_of: "2026-03-28T12:00:00Z",
    });
  });

  it("rejects malformed insights instead of substituting an empty series", async () => {
    rpc.mockResolvedValue({ data: [{
      revision: 9, granularity: "week", series: { labels: ["Mar 1"], values: [] }, total_spent: 0,
      spent_window_span_days: 28, average_label: "avg. per week", date_range_label: "Mar 1 - Mar 28", category_breakdown: [],
    }], error: null });
    await expect(readBudgetInsights({ range: "1M", expectedRevision: "9", timeZone: "UTC" })).rejects.toMatchObject({ kind: "invalid" });
  });

  it("validates insights date, labels and category presentation fields", async () => {
    await expect(readBudgetInsights({ range: "bad" as never, expectedRevision: "9", timeZone: "UTC" })).rejects.toThrow();
    await expect(readBudgetInsights({ range: "1M", expectedRevision: "9", timeZone: "Bad/Zone" })).rejects.toThrow();
    await expect(readBudgetInsights({ range: "1M", expectedRevision: "9", timeZone: "UTC", asOf: "not-a-date" })).rejects.toThrow();

    rpc.mockResolvedValueOnce({ data: [{
      revision: 9, granularity: "week", series: { labels: [], values: [], maxValue: 0, avgValue: 0 },
      total_spent: 0, spent_window_span_days: 28, average_label: "avg", date_range_label: "March", category_breakdown: [],
    }], error: null });
    await expect(readBudgetInsights({ range: "1M", expectedRevision: "9", timeZone: "UTC" }))
      .resolves.toMatchObject({ totalSpent: 0, categoryBreakdown: [] });

    rpc.mockResolvedValueOnce({ data: [{
      revision: 9, granularity: "week", series: { labels: [], values: [], maxValue: 0, avgValue: 0 },
      total_spent: 0, spent_window_span_days: 28, average_label: "", date_range_label: "March", category_breakdown: [],
    }], error: null });
    await expect(readBudgetInsights({ range: "1M", expectedRevision: "9", timeZone: "UTC" })).rejects.toMatchObject({ kind: "invalid" });
  });

  it("maps stale revision SQLSTATE and transport errors distinctly", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "40001" } });
    await expect(readBudgetMonthTotals({ monthStart: "2026-03-01", expectedRevision: "9", timeZone: "UTC" }))
      .rejects.toMatchObject({ name: "BudgetAggregateRequestError", kind: "stale" });

    rpc.mockResolvedValueOnce({ data: null, error: { code: "08006" } });
    await expect(readBudgetMonthTotals({ monthStart: "2026-03-01", expectedRevision: "9", timeZone: "UTC" }))
      .rejects.toMatchObject({ kind: "transport" });

    rpc.mockRejectedValueOnce(new Error("network unavailable"));
    await expect(readBudgetMonthTotals({ monthStart: "2026-03-01", expectedRevision: "9", timeZone: "UTC" }))
      .rejects.toMatchObject({ kind: "transport" });
  });

  it("rejects invalid query inputs before making an RPC", async () => {
    await expect(readBudgetMonthTotals({ monthStart: "2026-02-30", expectedRevision: "9", timeZone: "UTC" })).rejects.toThrow();
    await expect(readBudgetCycleTotals(["bad-id"], "9")).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
  });
});
