import AsyncStorage from "@react-native-async-storage/async-storage";
import { dropEditConflict, keepEditConflict, loadEditConflicts, readEditConflictsForRollover } from "../editConflicts";
import { loadBudgetQueue, removeQueuedMutation, updateBudgetState } from "../budgetStorage";

jest.mock("../budgetStorage", () => ({
  loadBudgetQueue: jest.fn(),
  removeQueuedMutation: jest.fn(),
  recordBudgetMutationTerminalFailure: jest.fn(),
  updateBudgetState: jest.fn(),
}));
jest.mock("../budgetHistoryApi", () => ({ readBudgetHistoryRows: jest.fn().mockRejectedValue(new Error("offline")) }));
jest.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  return {
    getItem: jest.fn(async (k: string) => store.get(k) ?? null),
    setItem: jest.fn(async (k: string, v: string) => void store.set(k, v)),
  };
});

const edit = (id: string, amount: number) => ({
  id, userId: "u", kind: "update_transaction" as const, createdAt: "", retryCount: 0,
  payload: { id: "tx", bucket: "needs", category_id: null, amount, note: null, occurred_at: "2026-12-03T00:00:00Z" },
});

describe("refused expense edits", () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.setItem("@cediwise_edit_conflicts:u", "[]");
  });

  it("keeps the newest queued edit and drops every queued edit of that expense", async () => {
    // The budget queue lists newest first. The later edit must not be sent after the refusal.
    (loadBudgetQueue as jest.Mock).mockResolvedValue({ items: [edit("second", 25), edit("first", 22)] });
    await expect(keepEditConflict("u", edit("first", 22))).resolves.toEqual(["second", "first"]);
    expect(await loadEditConflicts("u")).toEqual([
      expect.objectContaining({ recordId: "tx", mine: expect.objectContaining({ amount: 25 }) }),
    ]);
    expect((removeQueuedMutation as jest.Mock).mock.calls.map((c) => c[1])).toEqual(["second", "first"]);
    expect(updateBudgetState).toHaveBeenCalled();
  });

  it("forgets a conflict once resolved", async () => {
    (loadBudgetQueue as jest.Mock).mockResolvedValue({ items: [edit("first", 22)] });
    await keepEditConflict("u", edit("first", 22));
    await dropEditConflict("u", "tx");
    expect(await loadEditConflicts("u")).toEqual([]);
  });

  it("fails closed when conflict storage cannot be read or parsed for rollover", async () => {
    await AsyncStorage.setItem("@cediwise_edit_conflicts:u", "{");
    await expect(readEditConflictsForRollover("u")).rejects.toThrow();
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(new Error("storage unavailable"));
    await expect(readEditConflictsForRollover("u")).rejects.toThrow("storage unavailable");
  });

  const remove = (id: string) => ({
    id, userId: "u", kind: "delete_transaction" as const, createdAt: "", retryCount: 0,
    payload: { id: "tx", expected_version: 1 },
  });

  it("sets a refused delete aside for the user to decide", async () => {
    (loadBudgetQueue as jest.Mock).mockResolvedValue({ items: [remove("gone")] });
    await keepEditConflict("u", remove("gone"));
    expect(await loadEditConflicts("u")).toEqual([{ recordId: "tx", deleted: true }]);
    expect((removeQueuedMutation as jest.Mock).mock.calls.map((c) => c[1])).toEqual(["gone"]);
  });

  it("does not send a delete queued behind a refused edit", async () => {
    // Its expected version assumed the edit applied, and could match another device's change.
    (loadBudgetQueue as jest.Mock).mockResolvedValue({ items: [remove("gone"), edit("first", 22)] });
    await keepEditConflict("u", edit("first", 22));
    expect(await loadEditConflicts("u")).toEqual([{ recordId: "tx", deleted: true }]);
    expect((removeQueuedMutation as jest.Mock).mock.calls.map((c) => c[1])).toEqual(["gone", "first"]);
  });

  it("does not turn a saved delete cancellation into a delete conflict", async () => {
    const canceledDelete = { ...remove("gone"), payload: { ...remove("gone").payload, cancel_requested: true } };
    (loadBudgetQueue as jest.Mock).mockResolvedValue({ items: [canceledDelete, edit("first", 22)] });

    await keepEditConflict("u", edit("first", 22));

    expect(await loadEditConflicts("u")).toEqual([
      expect.objectContaining({ recordId: "tx", mine: expect.objectContaining({ amount: 22 }) }),
    ]);
    expect((removeQueuedMutation as jest.Mock).mock.calls.map((c) => c[1])).toEqual(["first"]);
  });
});
