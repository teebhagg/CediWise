import { supabase } from "../supabase";
import {
  readBudgetHistoryPage,
  readBudgetHistoryMonths,
  readBudgetHistoryRows,
  readBudgetHistorySetup,
  readBudgetMonthTotals,
  resolveBudgetHistoryWindow,
  validateBudgetHistoryPageArgs,
} from "../budgetHistoryApi";

jest.mock("../supabase", () => ({ supabase: { rpc: jest.fn() } }));

const rpc = supabase!.rpc as jest.Mock;
const uuid = "11111111-1111-4111-8111-111111111111";

describe("budget history API", () => {
  beforeEach(() => rpc.mockReset());

  it("resolves 90 local calendar dates including today across leap day and DST", () => {
    const window = resolveBudgetHistoryWindow([], new Date("2024-03-10T16:00:00Z"), "America/New_York");
    expect(window.windowStart).toBe("2023-12-12T05:00:00.000Z");
    expect(window.windowEnd).toBe("2024-03-11T04:00:00.000Z");
    expect(Date.parse(window.windowEnd) - Date.parse(window.windowStart)).toBe(90 * 86400000 - 3600000);
  });

  it("uses the local date at midnight and matches the app's latest-start cycle selector", () => {
    const cycles = [
      { id: "current", startDate: "2024-03-01", endDate: "2024-03-30" },
      { id: "future", startDate: "2024-03-31", endDate: "2024-04-29" },
    ] as any;
    const window = resolveBudgetHistoryWindow(cycles, new Date("2024-03-10T23:59:00Z"), "America/Los_Angeles");
    expect(window.cycleIds).toEqual(["future"]);
    expect(window.windowEnd).toBe("2024-03-11T07:00:00.000Z");
  });

  it("resolves equal-start cycles with the shared deterministic ID tie-break", () => {
    const cycles = [
      { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", startDate: "2026-03-01", endDate: "2026-03-28" },
      { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", startDate: "2026-03-01", endDate: "2026-03-31" },
    ] as any;
    expect(resolveBudgetHistoryWindow(cycles, new Date("2026-03-10T12:00:00Z"), "UTC").cycleIds)
      .toEqual(["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"]);
  });

  it("validates unsafe cursors and malformed filters before the RPC", async () => {
    const base = { timeZone: "UTC", expectedRevision: "4" };
    expect(() => validateBudgetHistoryPageArgs({ ...base, cursor: { value: "2026-01-01T00:00:00Z,or(id.eq.x)", id: uuid } })).toThrow();
    expect(() => validateBudgetHistoryPageArgs({ ...base, pageSize: 501 })).toThrow();
    expect(() => validateBudgetHistoryPageArgs({ ...base, monthStart: "2026-02-30", monthEnd: "2026-03-01" })).toThrow();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("maps nullable foreign keys, normalizes legacy buckets and sends wildcard search literally", async () => {
    rpc.mockResolvedValue({ data: [{
      revision: 12,
      rows: [{
        id: uuid, user_id: "22222222-2222-4222-8222-222222222222", cycle_id: "33333333-3333-4333-8333-333333333333",
        bucket: "utilities", category_id: null, debt_id: null, amount: "12.5", note: "%_literal",
        occurred_at: "2026-03-01T00:00:00Z", created_at: "2026-03-01T00:00:00Z", source: "manual",
      }], next_cursor: null, has_more: false,
    }], error: null });
    const result = await readBudgetHistoryPage({ timeZone: "UTC", search: "%_literal", pageSize: 2 });
    expect(result).toMatchObject({ revision: "12", hasMore: false, nextCursor: null });
    expect(result.rows[0]).toMatchObject({ bucket: "needs", categoryId: null, debtId: null, amount: 12.5 });
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_search: "%_literal", p_page_size: 2, p_time_zone: "UTC" });
  });

  it("reads export pages through the paid-only RPC and explains a server refusal", async () => {
    rpc.mockResolvedValueOnce({ data: [{ revision: 3, rows: [], next_cursor: null, has_more: false }], error: null });
    await readBudgetHistoryPage({ timeZone: "UTC", forExport: true });
    expect(rpc.mock.calls[0][0]).toBe("read_budget_history_export_page");

    rpc.mockResolvedValueOnce({ data: null, error: { message: "expense_export_not_available" } });
    await expect(readBudgetHistoryPage({ timeZone: "UTC", forExport: true })).rejects.toThrow("available on paid plans");
  });

  it("keeps history reads on the free RPC", async () => {
    rpc.mockResolvedValueOnce({ data: [{ revision: 3, rows: [], next_cursor: null, has_more: false }], error: null });
    await readBudgetHistoryPage({ timeZone: "UTC" });
    expect(rpc.mock.calls[0][0]).toBe("read_budget_history_page");
  });

  it("reads cycles and categories under the returned history revision", async () => {
    rpc.mockResolvedValue({ data: [{ revision: 8, cycles: [{ id: "cycle" }], categories: [{ id: "category" }] }], error: null });
    await expect(readBudgetHistorySetup()).resolves.toEqual({
      revision: "8", cycles: [{ id: "cycle" }], categories: [{ id: "category" }],
    });
    expect(rpc).toHaveBeenCalledWith("read_budget_history_setup", { p_expected_revision: null });
  });

  it("reads month options and complete filtered totals at one expected revision", async () => {
    rpc.mockResolvedValueOnce({ data: [{ revision: 12, months: ["2025-01-01"] }], error: null })
      .mockResolvedValueOnce({ data: [{ revision: 12, total: "123.45", count: "3" }], error: null });
    await expect(readBudgetHistoryMonths({
      expectedRevision: "12", search: "%_literal", bucket: "needs", timeZone: "Africa/Accra",
    })).resolves.toEqual({ revision: "12", months: ["2025-01-01"] });
    await expect(readBudgetMonthTotals({
      monthStart: "2025-01-01", expectedRevision: "12", search: "%_literal", bucket: "needs", timeZone: "Africa/Accra",
    })).resolves.toEqual({ revision: "12", total: 123.45, count: 3 });
    expect(rpc).toHaveBeenNthCalledWith(1, "read_budget_history_months", {
      p_expected_revision: "12", p_search: "%_literal", p_bucket: "needs", p_time_zone: "Africa/Accra",
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "read_budget_month_totals", {
      p_month: "2025-01-01", p_expected_revision: "12", p_search: "%_literal", p_bucket: "needs", p_time_zone: "Africa/Accra",
    });
  });

  it("resolves paged-only transaction IDs under one owner-checked revision", async () => {
    rpc.mockResolvedValueOnce({ data: 9, error: null }).mockResolvedValueOnce({ data: [{
      revision: 9,
      rows: [{
        id: uuid, user_id: "22222222-2222-4222-8222-222222222222", cycle_id: "33333333-3333-4333-8333-333333333333",
        bucket: "needs", category_id: null, debt_id: null, amount: 10, note: null,
        occurred_at: "2026-03-01T00:00:00Z", created_at: "2026-03-01T00:00:00Z", source: "manual",
      }],
    }], error: null });
    const result = await readBudgetHistoryRows("22222222-2222-4222-8222-222222222222", [uuid]);

    expect(result).toHaveLength(1);
    expect(rpc).toHaveBeenNthCalledWith(1, "read_budget_history_revision", { p_expected_revision: null });
    expect(rpc).toHaveBeenNthCalledWith(2, "read_budget_history_rows", { p_expected_revision: "9", p_ids: [uuid] });
    rpc.mockReset()
      .mockResolvedValueOnce({ data: 9, error: null })
      .mockResolvedValueOnce({ data: [{ revision: 9, rows: [{
        id: uuid, user_id: "44444444-4444-4444-8444-444444444444", cycle_id: "33333333-3333-4333-8333-333333333333",
        bucket: "needs", category_id: null, debt_id: null, amount: 10, note: null,
        occurred_at: "2026-03-01T00:00:00Z", created_at: "2026-03-01T00:00:00Z", source: "manual",
      }] }], error: null });
    await expect(readBudgetHistoryRows("22222222-2222-4222-8222-222222222222", [uuid])).rejects.toThrow("outside the requested account");
  });
});
