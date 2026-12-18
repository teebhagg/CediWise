import AsyncStorage from "@react-native-async-storage/async-storage";
import { keepEditConflict, loadEditConflicts } from "../editConflicts";
import { loadBudgetQueue, removeQueuedMutation, updateBudgetState, recordBudgetMutationTerminalFailure } from "../budgetStorage";
import { readBudgetHistoryRows } from "../budgetHistoryApi";

jest.mock("../budgetStorage", () => ({
  loadBudgetQueue: jest.fn(),
  removeQueuedMutation: jest.fn(),
  recordBudgetMutationTerminalFailure: jest.fn(),
  updateBudgetState: jest.fn(),
}));
jest.mock("../budgetHistoryApi", () => ({ readBudgetHistoryRows: jest.fn() }));
jest.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  return {
    getItem: jest.fn(async (k: string) => store.get(k) ?? null),
    setItem: jest.fn(async (k: string, v: string) => void store.set(k, v)),
  };
});

const refused = {
  id: "m1", userId: "u", kind: "update_transaction" as const, createdAt: "", retryCount: 0,
  payload: { id: "tx", bucket: "needs", category_id: null, amount: 300, note: "mine", occurred_at: "2026-12-04T00:00:00Z" },
};

describe("keepEditConflict server refresh (X3: refused Update hangs when the refresh stalls)", () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    await AsyncStorage.setItem("@cediwise_edit_conflicts:u", "[]");
    (loadBudgetQueue as jest.Mock).mockResolvedValue({ items: [refused] });
    (updateBudgetState as jest.Mock).mockResolvedValue({});
  });
  afterEach(() => jest.useRealTimers());

  it("resolves even when the server row refresh never returns, and keeps the conflict", async () => {
    (readBudgetHistoryRows as jest.Mock).mockReturnValue(new Promise(() => undefined));
    const pending = keepEditConflict("u", refused as never);
    let settled = false;
    void pending.then(() => { settled = true; });
    await jest.advanceTimersByTimeAsync(60_000);
    expect(settled).toBe(true);
    expect((await loadEditConflicts("u")).map((c) => c.recordId)).toEqual(["tx"]);
    expect(removeQueuedMutation).toHaveBeenCalledWith("u", "m1");
  });
});
