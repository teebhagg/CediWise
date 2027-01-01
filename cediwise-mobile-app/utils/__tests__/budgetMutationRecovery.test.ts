jest.mock("../budgetHistoryApi", () => ({ readBudgetHistoryRows: jest.fn() }));

import { readBudgetHistoryRows } from "../budgetHistoryApi";
import { ensureTransactionDeleted, resolveBudgetTransactionForMutation } from "../budgetMutationRecovery";
import type { BudgetTransaction } from "../../types/budget";

const lookup = readBudgetHistoryRows as jest.Mock;
const USER = "11111111-1111-4111-8111-111111111111";
const transaction: BudgetTransaction = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  userId: USER,
  cycleId: "22222222-2222-4222-8222-222222222222",
  bucket: "needs",
  categoryId: null,
  amount: 25,
  occurredAt: "2026-01-01T12:00:00.000Z",
  source: "manual",
  createdAt: "2026-01-01T12:00:00.000Z",
};

describe("paged transaction mutation recovery", () => {
  beforeEach(() => lookup.mockReset());

  it("uses the owner-scoped local transaction without a remote read", async () => {
    await expect(resolveBudgetTransactionForMutation(USER, transaction.id, [transaction])).resolves.toBe(transaction);
    expect(lookup).not.toHaveBeenCalled();
  });

  it("loads an older ledger-only transaction for edit or delete payload construction", async () => {
    lookup.mockResolvedValue([transaction]);
    await expect(resolveBudgetTransactionForMutation(USER, transaction.id, [])).resolves.toEqual(transaction);
    expect(lookup).toHaveBeenCalledWith(USER, [transaction.id]);
  });

  it("returns an explicit stale-record error when the requested ID is absent", async () => {
    lookup.mockResolvedValue([]);
    await expect(resolveBudgetTransactionForMutation(USER, transaction.id, [])).rejects.toThrow(
      "This expense is no longer available. Refresh the ledger and try again.",
    );
  });

  it("edits the row the user is acting on without a network lookup when the ledger is not local (offline)", async () => {
    lookup.mockRejectedValue({ message: "TypeError: fetch failed" });
    await expect(resolveBudgetTransactionForMutation(USER, transaction.id, [], transaction)).resolves.toBe(transaction);
    expect(lookup).not.toHaveBeenCalled();
  });

  it("deletes the row the user is acting on without a network lookup when the ledger is not local (offline)", async () => {
    lookup.mockRejectedValue(new Error("fetch failed: Could not connect to the server."));
    await expect(resolveBudgetTransactionForMutation(USER, transaction.id, [], transaction)).resolves.toBe(transaction);
    expect(lookup).not.toHaveBeenCalled();
  });
});

describe("undoing an expense that may not be on this phone", () => {
  // Deletes the way the budget does: find the row first, then remove it.
  const removed: string[] = [];
  const remove = async (id: string) => { removed.push((await resolveBudgetTransactionForMutation(USER, id, [])).id); };
  beforeEach(() => { lookup.mockReset(); removed.length = 0; });

  it("deletes an entry that is only in the account", async () => {
    lookup.mockResolvedValue([transaction]);
    await ensureTransactionDeleted(transaction.id, [], remove);
    expect(removed).toEqual([transaction.id]);
  });

  it("counts an entry that is already gone as done", async () => {
    lookup.mockResolvedValue([]);
    await expect(ensureTransactionDeleted(transaction.id, [], remove)).resolves.toBeUndefined();
  });

  it("does not delete twice when a delete is already waiting to sync", async () => {
    await ensureTransactionDeleted(transaction.id, [{ kind: "delete_transaction", payload: { id: transaction.id } }], remove);
    expect(lookup).not.toHaveBeenCalled();
  });

  it("reports a failed lookup, so Undo stays available", async () => {
    lookup.mockRejectedValue(new Error("fetch failed"));
    await expect(ensureTransactionDeleted(transaction.id, [], remove)).rejects.toThrow("fetch failed");
  });
});
