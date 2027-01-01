import { flushBudgetQueue, trySyncMutation } from "../budgetSync";
import { loadBudgetQueue, removeQueuedMutation, updateQueuedMutation } from "../budgetStorage";
import { supabase } from "../supabase";

const userId = "11111111-1111-4111-8111-111111111111";
const intent = "55555555-5555-4555-8555-555555555555";

jest.mock("../budgetStorage", () => ({
  loadBudgetQueue: jest.fn(),
  updateQueuedMutation: jest.fn().mockResolvedValue(undefined),
  removeQueuedMutation: jest.fn().mockResolvedValue(undefined),
  finalizeBudgetMutationProjection: jest.fn().mockResolvedValue(undefined),
  readBudgetMutationTerminalFailure: jest.fn().mockResolvedValue(null),
}));

jest.mock("../supabase", () => ({
  supabase: {
    auth: { getSession: jest.fn(async () => ({
      data: { session: { user: { id: "11111111-1111-4111-8111-111111111111" }, access_token: "token-a" } },
      error: null,
    })) },
    rpc: jest.fn(),
    from: jest.fn(),
  },
}));

const item = (id: string, kind: string, payload: Record<string, unknown>) => ({
  id, userId, kind, payload, createdAt: "2026-12-01T00:00:00.000Z", retryCount: 0,
});
// Newest first, the order budgetStorage returns.
const queue = (reset: Record<string, unknown>) => ({
  items: [
    item("later", "upsert_income_source", { id: userId, user_id: userId }),
    item("reset", "reset_budget", { user_id: userId, ...reset }),
  ],
});

describe("budget reset sync", () => {
  beforeEach(() => jest.clearAllMocks());

  it("holds later writes back while the reset is failing", async () => {
    (loadBudgetQueue as jest.Mock).mockResolvedValue(queue({ intent_uuid: intent }));
    (supabase!.rpc as jest.Mock).mockResolvedValue({ error: { message: "offline" } });

    expect(await flushBudgetQueue(userId)).toEqual({ okCount: 0, failCount: 2 });
    expect(supabase!.from).not.toHaveBeenCalled();
    expect(removeQueuedMutation).not.toHaveBeenCalled();
    expect(updateQueuedMutation).toHaveBeenCalledWith(userId, "later", { lastError: "Waiting for the budget reset to sync." });
  });

  it.each([
    [{ intent_uuid: intent }, intent, null],
    [{}, null, "2026-12-01T00:00:00.000Z"],
  ])("sends %j to the atomic reset", async (payload, p_intent_uuid, p_before) => {
    (loadBudgetQueue as jest.Mock).mockResolvedValue({ items: [queue(payload).items[1]] });
    (supabase!.rpc as jest.Mock).mockResolvedValue({ error: null });

    await flushBudgetQueue(userId);

    expect(supabase!.rpc).toHaveBeenCalledWith("reset_budget", {
      p_user_id: userId, p_intent_uuid, p_remove_profile: false, p_before,
    });
  });
});

it("does not let a single later write jump ahead of a pending reset", async () => {
  jest.clearAllMocks();
  (loadBudgetQueue as jest.Mock).mockResolvedValue(queue({ intent_uuid: intent }));

  const result = await trySyncMutation(userId, queue({}).items[0] as never);

  expect(result).toEqual({ ok: false, error: "Waiting for the budget reset to sync." });
  expect(supabase!.from).not.toHaveBeenCalled();
  expect(supabase!.rpc).not.toHaveBeenCalled();
});
