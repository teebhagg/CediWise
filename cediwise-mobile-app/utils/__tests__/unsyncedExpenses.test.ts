import { unsyncedExpenseStatus } from "../unsyncedExpenses";

const item = (id: string, kind: string, lastError?: string) => ({ kind, payload: { id }, lastError });

describe("unsynced expense marker", () => {
  it("separates waiting from failed, and leaves synced rows unmarked", () => {
    const status = unsyncedExpenseStatus([
      item("a", "insert_transaction"),
      item("b", "update_transaction", "rejected"),
      item("c", "upsert_category"),
    ]);
    expect(status.get("a")).toBe("waiting");
    expect(status.get("b")).toBe("failed");
    expect(status.has("c")).toBe(false);
  });

  it("stays failed when a later edit of the same expense is still waiting", () => {
    const status = unsyncedExpenseStatus([item("a", "insert_transaction", "rejected"), item("a", "update_transaction")]);
    expect(status.get("a")).toBe("failed");
  });

  it("treats a connection error as waiting, not as a rejection", () => {
    const status = unsyncedExpenseStatus([
      item("a", "insert_transaction", "TypeError: Network request failed"),
      item("b", "insert_transaction", "fetch failed: UnexpectedException: Could not connect to the server."),
    ]);
    expect([status.get("a"), status.get("b")]).toEqual(["waiting", "waiting"]);
  });
});
