import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  readHomeVisitBoundary,
  summarizeTransactionsSinceHomeVisit,
  writeHomeVisitBoundary,
} from "@/utils/homeVisitSummary";
import type { BudgetTransaction } from "@/types/budget";

const transaction = (overrides: Partial<BudgetTransaction> = {}) => ({
  id: "tx-1",
  userId: "user-a",
  amount: 10,
  createdAt: "2026-11-28T10:00:00.000Z",
  categoryId: "food",
  note: "Lunch",
  bucket: "needs" as const,
  ...overrides,
}) as BudgetTransaction;

describe("Home visit summary", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it("suppresses the first-visit summary when no boundary exists", async () => {
    const since = await readHomeVisitBoundary("user-a");
    expect(since).toBeNull();
    expect(summarizeTransactionsSinceHomeVisit("user-a", [transaction()], since, Date.now())).toBeNull();
  });

  it("summarizes unique account transactions inside the visit window", () => {
    const rows = [
      transaction(),
      transaction({ id: "tx-1" }),
      transaction({ id: "old", createdAt: "2026-11-28T09:00:00.000Z" }),
      transaction({ id: "future", createdAt: "2026-11-28T11:00:00.000Z" }),
      transaction({ id: "boundary", createdAt: "2026-11-28T09:30:00.000Z" }),
      transaction({ id: "other-user", userId: "user-b" }),
      transaction({ id: "zero", amount: 0 }),
      transaction({ id: "negative", amount: -1 }),
      transaction({ id: "invalid-amount", amount: Number.NaN }),
      transaction({ id: "invalid-date", createdAt: "not-a-date" }),
    ];

    expect(
      summarizeTransactionsSinceHomeVisit(
        "user-a",
        rows,
        Date.parse("2026-11-28T09:30:00.000Z"),
        Date.parse("2026-11-28T10:30:00.000Z"),
      ),
    ).toEqual({ count: 1, total: 10 });
  });

  it("includes a transaction at the Home-entry instant but excludes the prior-visit instant", () => {
    const rows = [
      transaction({ id: "since", createdAt: "2026-11-28T09:30:00.000Z" }),
      transaction({ id: "entered", createdAt: "2026-11-28T10:30:00.000Z" }),
    ];
    expect(
      summarizeTransactionsSinceHomeVisit(
        "user-a",
        rows,
        Date.parse("2026-11-28T09:30:00.000Z"),
        Date.parse("2026-11-28T10:30:00.000Z"),
      ),
    ).toEqual({ count: 1, total: 10 });
  });

  it("returns no summary for empty intervals, account switches, or invalid windows", () => {
    expect(summarizeTransactionsSinceHomeVisit("user-a", [], 1, 2)).toBeNull();
    expect(summarizeTransactionsSinceHomeVisit("user-b", [transaction()], 1, 2)).toBeNull();
    expect(summarizeTransactionsSinceHomeVisit(null, [transaction()], 1, 2)).toBeNull();
    expect(summarizeTransactionsSinceHomeVisit("user-a", [transaction()], Number.NaN, 2)).toBeNull();
  });

  it("persists visit boundaries per account and tolerates corrupt or unavailable storage", async () => {
    await writeHomeVisitBoundary("user-a", 100);
    await writeHomeVisitBoundary("user-b", 200);
    expect(await readHomeVisitBoundary("user-a")).toBe(100);
    expect(await readHomeVisitBoundary("user-b")).toBe(200);

    await AsyncStorage.setItem("@cediwise/home-last-visit:corrupt", "bad");
    expect(await readHomeVisitBoundary("corrupt")).toBeNull();
    await AsyncStorage.setItem("@cediwise/home-last-visit:empty", " ");
    expect(await readHomeVisitBoundary("empty")).toBeNull();

    const getItem = jest.spyOn(AsyncStorage, "getItem").mockRejectedValueOnce(new Error("disk error"));
    expect(await readHomeVisitBoundary("user-a")).toBeNull();
    getItem.mockRestore();

    const setItem = jest.spyOn(AsyncStorage, "setItem").mockRejectedValueOnce(new Error("disk error"));
    await expect(writeHomeVisitBoundary("user-a", 300)).resolves.toBeUndefined();
    setItem.mockRestore();
    await expect(writeHomeVisitBoundary("user-a", Number.NaN)).resolves.toBeUndefined();
  });
});
