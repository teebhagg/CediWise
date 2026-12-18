import type { BudgetTransaction } from "../../types/budget";
import { readBudgetHistoryPage, readBudgetHistoryRevision, readBudgetHistorySetup } from "../budgetHistoryApi";
import { assertExpenseHistoryOwner } from "../expenseHistory";
import { buildExpenseHistoryCsv, cleanupExpiredExpenseExports, expenseExportUnavailableMessage, filterExpenseExportRows, isExpenseExportDisabled, loadAllExpenseExportRows, observeExpenseExportCacheCleanup, saveExpenseHistoryCsv, shareExpenseHistoryCsv, UNCATEGORIZED_CATEGORY_FILTER } from "../expenseHistoryExport";

jest.mock("../budgetHistoryApi", () => ({ readBudgetHistoryPage: jest.fn(), readBudgetHistoryRevision: jest.fn(), readBudgetHistorySetup: jest.fn() }));
jest.mock("../expenseHistory", () => ({ assertExpenseHistoryOwner: jest.fn() }));
jest.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "/cache", deleteAsync: jest.fn(), readDirectoryAsync: jest.fn().mockResolvedValue([]), writeAsStringAsync: jest.fn(),
  StorageAccessFramework: { requestDirectoryPermissionsAsync: jest.fn(), createFileAsync: jest.fn() },
}));
jest.mock("expo-sharing", () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));

const userId = "11111111-1111-4111-8111-111111111111";
const row = (id: string, categoryId: string | null): BudgetTransaction => ({
  id, userId, cycleId: "22222222-2222-4222-8222-222222222222", bucket: "needs", categoryId,
  amount: 12.5, note: "=1+1", occurredAt: "2025-01-01T00:00:00Z", source: "manual", debtId: null, createdAt: "2025-01-01T00:00:00Z",
});

describe("expense history export", () => {
  beforeEach(() => jest.clearAllMocks());

  it("explains why export is unavailable while history is incomplete", () => {
    expect(expenseExportUnavailableMessage(true, false)).toMatch(/sync your pending changes/i);
    expect(expenseExportUnavailableMessage(false, true)).toMatch(/reconnect and refresh/i);
    expect(expenseExportUnavailableMessage(true, true)).toMatch(/reconnect and sync/i);
    expect(expenseExportUnavailableMessage(false, false)).toBeNull();
  });

  it("keeps export enabled offline when unsynced rows exist, and gates it only online", () => {
    const base = { canExport: true, localLedgerComplete: false, hasPendingWrite: true, cachedFallback: false };
    // Offline: unsynced rows and an incomplete local ledger must not block the local export.
    expect(isExpenseExportDisabled({ ...base, online: false })).toBe(false);
    expect(isExpenseExportDisabled({ ...base, online: false, cachedFallback: true })).toBe(false);
    // Online: a complete server export still waits for pending writes.
    expect(isExpenseExportDisabled({ ...base, online: true })).toBe(true);
    expect(isExpenseExportDisabled({ ...base, online: true, hasPendingWrite: false })).toBe(false);
    expect(isExpenseExportDisabled({ ...base, online: true, hasPendingWrite: false, cachedFallback: true })).toBe(true);
    // Users without export access are never blocked by this gate.
    expect(isExpenseExportDisabled({ ...base, canExport: false, online: true })).toBe(false);
  });

  it("paginates the complete server result at a fixed revision and filters categories afterward", async () => {
    (readBudgetHistoryRevision as jest.Mock).mockResolvedValue("4");
    (readBudgetHistorySetup as jest.Mock).mockResolvedValue({ revision: "4", cycles: [], categories: [{ id: "cat", name: "School" }] });
    (readBudgetHistoryPage as jest.Mock)
      .mockResolvedValueOnce({ rows: [row("a", "cat"), row("b", null)], nextCursor: { value: "2025-01-01T00:00:00Z", id: "33333333-3333-4333-8333-333333333333" }, hasMore: true })
      .mockResolvedValueOnce({ rows: [row("c", "cat")], nextCursor: null, hasMore: false });
    const result = await loadAllExpenseExportRows({ userId, search: "", bucket: "all", month: null, timeZone: "UTC" }, "cat");
    expect(result.rows.map((item) => item.id)).toEqual(["a", "c"]);
    expect(result).toMatchObject({ revision: "4", categoryNames: { cat: "School" } });
    expect(readBudgetHistoryPage).toHaveBeenNthCalledWith(2, expect.objectContaining({ expectedRevision: "4", pageSize: 100, cursor: expect.any(Object) }));
    expect(assertExpenseHistoryOwner).toHaveBeenCalledTimes(2);
  });

  it("rejects duplicate records rather than silently exporting an incomplete page walk", async () => {
    (readBudgetHistoryRevision as jest.Mock).mockResolvedValue("4");
    (readBudgetHistorySetup as jest.Mock).mockResolvedValue({ revision: "4", cycles: [], categories: [] });
    (readBudgetHistoryPage as jest.Mock).mockResolvedValue({ rows: [row("a", null), row("a", null)], nextCursor: null, hasMore: false });
    await expect(loadAllExpenseExportRows({ userId, search: "", bucket: "all", month: null, timeZone: "UTC" }, null)).rejects.toThrow("duplicate or out-of-account");
  });

  it("escapes CSV cells, neutralizes formula input, states GHS and UTC, and excludes internal IDs", () => {
    const csv = buildExpenseHistoryCsv([row("private-id", null)], {}, {
      search: "", bucket: "all", month: null, timeZone: "Africa/Accra", categoryId: null,
    }, new Date("2025-01-02T03:04:05Z"));
    expect(csv).toContain("Currency: GHS");
    expect(csv).toContain("Exported at (UTC): 2025-01-02T03:04:05.000Z");
    expect(csv).toContain("'=1+1");
    expect(csv).not.toContain("private-id");
    expect(filterExpenseExportRows([row("a", "cat"), row("b", null)], "cat").map((item) => item.id)).toEqual(["a"]);
    expect(filterExpenseExportRows([row("a", "cat"), row("b", null)], UNCATEGORIZED_CATEGORY_FILTER).map((item) => item.id)).toEqual(["b"]);
  });

  it("checks sharing availability before writing and retains the shared CSV only for its bounded cache lifetime", async () => {
    jest.useFakeTimers();
    const Sharing = jest.requireMock("expo-sharing") as { isAvailableAsync: jest.Mock; shareAsync: jest.Mock };
    const FileSystem = jest.requireMock("expo-file-system/legacy") as { deleteAsync: jest.Mock; readDirectoryAsync: jest.Mock; writeAsStringAsync: jest.Mock };
    Sharing.isAvailableAsync.mockResolvedValue(true);
    Sharing.shareAsync.mockResolvedValue(undefined);
    FileSystem.deleteAsync.mockResolvedValue(undefined);
    const guard = jest.fn().mockResolvedValue(undefined);
    await shareExpenseHistoryCsv([row("private", null)], {}, { search: "", bucket: "all", month: null, timeZone: "UTC", categoryId: null }, guard);
    expect(Sharing.isAvailableAsync.mock.invocationCallOrder[0]).toBeLessThan(FileSystem.writeAsStringAsync.mock.invocationCallOrder[0]);
    expect(guard).toHaveBeenCalledTimes(4);
    expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
    await jest.runOnlyPendingTimersAsync();
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(expect.stringContaining("cediwise_expenses_"), { idempotent: true });
    jest.useRealTimers();
  });

  it("saves an Android CSV through the selected SAF folder and validates ownership after folder selection", async () => {
    const FileSystem = jest.requireMock("expo-file-system/legacy") as {
      writeAsStringAsync: jest.Mock;
      StorageAccessFramework: { requestDirectoryPermissionsAsync: jest.Mock; createFileAsync: jest.Mock };
    };
    FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync.mockResolvedValue({ granted: true, directoryUri: "content://folder" });
    FileSystem.StorageAccessFramework.createFileAsync.mockResolvedValue("content://folder/export.csv");
    FileSystem.writeAsStringAsync.mockResolvedValue(undefined);
    const guard = jest.fn().mockResolvedValue(undefined);

    const filename = await saveExpenseHistoryCsv([row("private", null)], {}, { search: "", bucket: "all", month: null, timeZone: "UTC", categoryId: null }, guard);

    expect(filename).toMatch(/^cediwise_expenses_\d+\.csv$/);
    expect(guard).toHaveBeenCalledTimes(2);
    expect(FileSystem.StorageAccessFramework.createFileAsync).toHaveBeenCalledWith("content://folder", filename, "text/csv");
    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith("content://folder/export.csv", expect.stringContaining("Records included: 1"), { encoding: "utf8" });
  });

  it("does not create a file if the user cancels the Android folder picker", async () => {
    const FileSystem = jest.requireMock("expo-file-system/legacy") as {
      writeAsStringAsync: jest.Mock;
      StorageAccessFramework: { requestDirectoryPermissionsAsync: jest.Mock; createFileAsync: jest.Mock };
    };
    FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync.mockResolvedValue({ granted: false });
    const guard = jest.fn().mockResolvedValue(undefined);

    await expect(saveExpenseHistoryCsv([row("private", null)], {}, { search: "", bucket: "all", month: null, timeZone: "UTC", categoryId: null }, guard)).resolves.toBeNull();

    expect(guard).toHaveBeenCalledTimes(1);
    expect(FileSystem.StorageAccessFramework.createFileAsync).not.toHaveBeenCalled();
    expect(FileSystem.writeAsStringAsync).not.toHaveBeenCalled();
  });

  it("walks a 1,200-record history without losing or repeating a row", async () => {
    (readBudgetHistoryRevision as jest.Mock).mockResolvedValue("4");
    (readBudgetHistorySetup as jest.Mock).mockResolvedValue({ revision: "4", cycles: [], categories: [] });
    const pages = readBudgetHistoryPage as jest.Mock;
    pages.mockReset();
    for (let page = 0; page < 12; page += 1) {
      pages.mockResolvedValueOnce({
        rows: Array.from({ length: 100 }, (_, index) => row(`r${page}-${index}`, null)),
        nextCursor: page === 11 ? null : { value: "2025-01-01T00:00:00Z", id: "33333333-3333-4333-8333-333333333333" },
        hasMore: page !== 11,
      });
    }
    const result = await loadAllExpenseExportRows({ userId, search: "", bucket: "all", month: null, timeZone: "UTC" }, null);
    expect(result.rows).toHaveLength(1200);
    expect(new Set(result.rows.map((entry) => entry.id)).size).toBe(1200);
    expect(pages).toHaveBeenCalledTimes(12);
  });

  it("quotes separators, neutralizes every formula prefix, keeps UTC dates and omits the owner ID", () => {
    const rows = ["a, b", 'say "hi"', "two\nlines", "+233", "-1+1", "@cmd", "  =SUM(A1)"].map((note, index) => ({
      ...row(`n${index}`, null), note, occurredAt: "2026-11-30T23:30:00-02:00",
    }));
    const csv = buildExpenseHistoryCsv(rows, {}, { search: "", bucket: "all", month: null, timeZone: "Africa/Accra", categoryId: null });

    expect(csv).toContain('"a, b"');
    expect(csv).toContain('"say ""hi"""');
    expect(csv).toContain('"two\nlines"');
    for (const guarded of ["'+233", "'-1+1", "'@cmd", "'  =SUM(A1)"]) expect(csv).toContain(guarded);
    expect(csv).toContain("2026-12-01T01:30:00.000Z");
    expect(csv).not.toContain(userId);
  });

  it("shares nothing and leaves no file when the account changes mid-export", async () => {
    const Sharing = jest.requireMock("expo-sharing") as { isAvailableAsync: jest.Mock; shareAsync: jest.Mock };
    const FileSystem = jest.requireMock("expo-file-system/legacy") as { deleteAsync: jest.Mock; readDirectoryAsync: jest.Mock; writeAsStringAsync: jest.Mock };
    Sharing.isAvailableAsync.mockResolvedValue(true);
    Sharing.shareAsync.mockClear();
    FileSystem.deleteAsync.mockClear();
    FileSystem.deleteAsync.mockResolvedValue(undefined);
    FileSystem.readDirectoryAsync.mockResolvedValue([]);
    FileSystem.writeAsStringAsync.mockResolvedValue(undefined);
    let calls = 0;
    // The fourth check runs after the file is written.
    const guard = jest.fn(async () => { calls += 1; if (calls === 4) throw new Error("account changed"); });

    await expect(shareExpenseHistoryCsv([row("a", null)], {}, { search: "", bucket: "all", month: null, timeZone: "UTC", categoryId: null }, guard))
      .rejects.toThrow("account changed");
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(expect.stringContaining("cediwise_expenses_"), { idempotent: true });
  });

  it("sweeps only expired CediWise expense export files", async () => {
    const FileSystem = jest.requireMock("expo-file-system/legacy") as { deleteAsync: jest.Mock; readDirectoryAsync: jest.Mock };
    FileSystem.readDirectoryAsync.mockResolvedValue(["cediwise_expenses_1.csv", "other.csv"]);
    FileSystem.deleteAsync.mockResolvedValue(undefined);
    await cleanupExpiredExpenseExports(100_000_000);
    expect(FileSystem.deleteAsync).toHaveBeenCalledTimes(1);
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith("/cache/cediwise_expenses_1.csv", { idempotent: true });
  });

  it("keeps an export at 24h minus 1 ms and sweeps it exactly at 24h", async () => {
    const FileSystem = jest.requireMock("expo-file-system/legacy") as { deleteAsync: jest.Mock; readDirectoryAsync: jest.Mock };
    const created = 1_000_000_000;
    const DAY = 24 * 60 * 60 * 1000;
    FileSystem.readDirectoryAsync.mockResolvedValue([`cediwise_expenses_${created}.csv`]);
    FileSystem.deleteAsync.mockReset().mockResolvedValue(undefined);
    await cleanupExpiredExpenseExports(created + DAY - 1);
    expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
    await cleanupExpiredExpenseExports(created + DAY);
    expect(FileSystem.deleteAsync).toHaveBeenCalledTimes(1);
  });

  it("keeps sweeping expired exports while the app stays in the foreground, not only on entry", () => {
    jest.useFakeTimers();
    try {
      const cleanup = jest.fn(async () => undefined);
      const subscription = observeExpenseExportCacheCleanup(() => ({ remove: jest.fn() }), cleanup);
      expect(cleanup).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(60 * 60 * 1000);
      expect(cleanup).toHaveBeenCalledTimes(2);
      subscription.remove();
      jest.advanceTimersByTime(3 * 60 * 60 * 1000);
      expect(cleanup).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it("sweeps expired exports at screen entry and whenever the app returns to the foreground", () => {
    const cleanup = jest.fn().mockResolvedValue(undefined);
    let onStateChange: ((state: string) => void) | undefined;
    const remove = jest.fn();
    const subscription = observeExpenseExportCacheCleanup((listener) => {
      onStateChange = listener;
      return { remove };
    }, cleanup);

    expect(cleanup).toHaveBeenCalledTimes(1);
    onStateChange?.("background");
    expect(cleanup).toHaveBeenCalledTimes(1);
    onStateChange?.("active");
    expect(cleanup).toHaveBeenCalledTimes(2);
    subscription.remove();
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
