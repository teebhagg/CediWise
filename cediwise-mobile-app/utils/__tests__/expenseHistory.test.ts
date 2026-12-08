import {
  readBudgetHistoryPage,
  readBudgetHistoryRevision,
  readBudgetMonthTotals,
} from "../budgetHistoryApi";
import { createExpenseHistoryRequestGate, createCachedExpenseHistoryState, filterOfflineExpenseRows, getExpenseHistoryErrorMessage, loadExpensePage, summarizeExpenseRowsByMonth, type ExpenseHistoryQuery } from "../expenseHistory";

jest.mock("../budgetHistoryApi", () => ({
  readBudgetHistoryMonths: jest.fn(),
  readBudgetHistoryPage: jest.fn(),
  readBudgetHistoryRevision: jest.fn(),
  readBudgetHistorySetup: jest.fn(),
  readBudgetMonthTotals: jest.fn(),
}));

const query: ExpenseHistoryQuery = {
  userId: "11111111-1111-4111-8111-111111111111",
  search: "%_school fee",
  bucket: "needs",
  month: "2025-01",
  timeZone: "Africa/Accra",
};

describe("expense history paging", () => {
  beforeEach(() => jest.clearAllMocks());

  it("shows a plain-language message instead of the raw network exception", () => {
    expect(getExpenseHistoryErrorMessage(new Error("fetch failed: UnexpectedException: Could not connect to the server. (at ExpoModulesCore/Promise.swift:56)")))
      .toBe("Couldn't load your expenses. Please try again.");
  });

  it("summarizes a complete filtered category snapshot by local month and cents", () => {
    const rows = [
      { userId: query.userId, occurredAt: "2025-01-31T23:30:00Z", amount: 1.1 },
      { userId: query.userId, occurredAt: "2025-02-01T00:30:00Z", amount: 2.2 },
      { userId: query.userId, occurredAt: "2025-02-10T12:00:00Z", amount: 3.3 },
      { userId: query.userId, occurredAt: "not-a-date", amount: 100 },
      { userId: query.userId, occurredAt: "2025-02-12T12:00:00Z", amount: Number.NaN },
    ] as never[];

    expect(summarizeExpenseRowsByMonth(rows, "Africa/Accra")).toEqual({
      "2025-01": { status: "exact", total: 1.1, count: 1 },
      "2025-02": { status: "exact", total: 5.5, count: 2 },
    });
  });

  it("groups the same month edge in Accra and a non-UTC timezone", () => {
    const accraRows = [
      { userId: query.userId, occurredAt: "2026-11-30T23:59:00Z", amount: 1 },
      { userId: query.userId, occurredAt: "2026-12-01T00:00:00Z", amount: 2 },
    ] as never[];
    const newYorkRows = [
      { userId: query.userId, occurredAt: "2026-12-01T04:59:00Z", amount: 1 },
      { userId: query.userId, occurredAt: "2026-12-01T05:00:00Z", amount: 2 },
    ] as never[];

    expect(Object.keys(summarizeExpenseRowsByMonth(accraRows, "Africa/Accra"))).toEqual(["2026-11", "2026-12"]);
    expect(summarizeExpenseRowsByMonth(newYorkRows, "America/New_York")).toEqual({
      "2026-11": { status: "exact", total: 1, count: 1 },
      "2026-12": { status: "exact", total: 2, count: 1 },
    });
  });

  it("does not expose raw server details in expense history errors", () => {
    expect(getExpenseHistoryErrorMessage(new Error("permission denied for function read_budget_history")))
      .toBe("Couldn't load your expenses. Please try again.");
  });

  it("loads an old month’s second page at the same revision and returns its full matching subtotal", async () => {
    const cursor = { value: "2025-01-02T10:00:00Z", id: "22222222-2222-4222-8222-222222222222" };
    (readBudgetHistoryPage as jest.Mock).mockResolvedValue({
      revision: "9", rows: [{ id: "33333333-3333-4333-8333-333333333333", userId: query.userId, occurredAt: "2025-01-01T10:00:00Z" }],
      nextCursor: null, hasMore: false,
    });
    (readBudgetMonthTotals as jest.Mock).mockResolvedValue({ revision: "9", total: 123.45, count: 3 });

    const result = await loadExpensePage(query, cursor, "9");

    expect(readBudgetHistoryPage).toHaveBeenCalledWith(expect.objectContaining({
      expectedRevision: "9", cursor, monthStart: "2025-01-01", monthEnd: "2025-02-01",
      search: "%_school fee", bucket: "needs", timeZone: "Africa/Accra",
    }));
    expect(result).toMatchObject({
      revision: "9", hasMore: false, cursor: null,
      monthSubtotal: { status: "exact", total: 123.45, count: 3 },
    });
  });

  it("restarts from a fresh revision when a page is stale", async () => {
    (readBudgetHistoryRevision as jest.Mock).mockResolvedValue("10");
    (readBudgetHistoryPage as jest.Mock).mockRejectedValue({ code: "40001" });
    await expect(loadExpensePage(query)).rejects.toMatchObject({ code: "40001" });
  });

  it("keeps subtotal unavailable when its RPC fails without discarding the page", async () => {
    (readBudgetHistoryPage as jest.Mock).mockResolvedValue({
      revision: "9", rows: [], nextCursor: null, hasMore: false,
    });
    (readBudgetMonthTotals as jest.Mock).mockRejectedValue(new Error("offline"));
    await expect(loadExpensePage(query, null, "9")).resolves.toMatchObject({
      rows: [], monthSubtotal: { status: "unavailable" },
    });
  });

  it("drops responses from an older query generation", () => {
    const gate = createExpenseHistoryRequestGate();
    const oldRequest = gate.begin();
    const newQuery = gate.begin();
    expect(gate.isCurrent(oldRequest)).toBe(false);
    expect(gate.isCurrent(newQuery)).toBe(true);
  });

  it("filters offline cache by owner, retained window, month, bucket and search", () => {
    const rows = [
      { id: "in-window", userId: query.userId, bucket: "needs", occurredAt: "2025-01-10T12:00:00Z", note: "School fee", categoryId: "school" },
      { id: "active-cycle-old", userId: query.userId, cycleId: "active-cycle", bucket: "needs", occurredAt: "2024-12-20T12:00:00-05:00", note: "School fee", categoryId: "school" },
      { id: "wrong-owner", userId: "other-user", bucket: "needs", occurredAt: "2025-01-10T12:00:00Z", note: "School fee", categoryId: "school" },
      { id: "outside-window", userId: query.userId, bucket: "needs", occurredAt: "2024-12-31T23:59:59Z", note: "School fee", categoryId: "school" },
      { id: "wrong-bucket", userId: query.userId, bucket: "wants", occurredAt: "2025-01-10T12:00:00Z", note: "School fee", categoryId: "school" },
      { id: "wrong-search", userId: query.userId, bucket: "needs", occurredAt: "2025-01-10T12:00:00Z", note: "Transport", categoryId: "transport" },
    ] as never[];

    const result = filterOfflineExpenseRows(rows, [{ id: "school", name: "School" }], { ...query, search: "school", month: null }, {
      start: "2025-01-01T00:00:00Z",
      end: "2025-02-01T00:00:00Z",
    }, "active-cycle");

    expect(result.map((row) => row.id)).toEqual(["in-window", "active-cycle-old"]);
  });

  it("makes retained cached rows available while the remote ledger request is pending", () => {
    const row = {
      id: "cached-row", userId: query.userId, cycleId: "active-cycle", bucket: "needs",
      occurredAt: "2025-01-10T12:00:00Z", amount: 12.5, categoryId: "school", note: null,
    } as never;
    const cached = {
      userId: query.userId,
      cycles: [{ id: "active-cycle", startDate: "2025-01-01", endDate: "2025-01-31" }],
      transactions: [row],
      categories: [{ id: "school", name: "School" }],
      historyCoverage: { windowStart: "2025-01-01T00:00:00Z", windowEnd: "2025-02-01T00:00:00Z", state: "partial" },
    } as never;

    expect(createCachedExpenseHistoryState(cached, { ...query, search: "school" })).toMatchObject({
      rows: [row], loading: true, cachedFallback: false,
      monthTotals: { "2025-01": { status: "unavailable" } },
      categoryNames: { school: "School" },
    });
  });
});
