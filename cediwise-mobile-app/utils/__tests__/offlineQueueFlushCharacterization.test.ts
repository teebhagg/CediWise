/* eslint-disable import/first */
const mockLoadBudgetQueue = jest.fn();
const mockUpdateBudgetMutation = jest.fn().mockResolvedValue(undefined);
const mockRemoveBudgetMutation = jest.fn().mockResolvedValue(undefined);
const mockLoadSMEQueue = jest.fn();
const mockUpdateSMEMutation = jest.fn().mockResolvedValue(undefined);
const mockRemoveSMEMutation = jest.fn().mockResolvedValue(undefined);
const mockFrom = jest.fn();
const mockRpc = jest.fn();
const mockUpsert = jest.fn().mockResolvedValue({ error: null });
const mockInsert = jest.fn().mockResolvedValue({ error: null });

jest.mock("../budgetStorage", () => ({
  loadBudgetQueue: (...args: unknown[]) => mockLoadBudgetQueue(...args),
  updateQueuedMutation: (...args: unknown[]) => mockUpdateBudgetMutation(...args),
  removeQueuedMutation: (...args: unknown[]) => mockRemoveBudgetMutation(...args),
}));

jest.mock("../smeStorage", () => ({
  loadSMEQueue: (...args: unknown[]) => mockLoadSMEQueue(...args),
  updateSMEQueuedMutation: (...args: unknown[]) => mockUpdateSMEMutation(...args),
  removeSMEQueuedMutation: (...args: unknown[]) => mockRemoveSMEMutation(...args),
  saveSMEState: jest.fn(),
  loadSMEState: jest.fn(),
  createEmptySMEState: jest.fn(),
}));

jest.mock("../supabase", () => ({
  supabase: {
    auth: {
      getSession: jest.fn(async () => ({
        data: {
          session: {
            user: { id: "00000000-0000-4000-8000-000000000001" },
            access_token: "test-access-token",
          },
        },
        error: null,
      })),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
    },
    from: (...args: unknown[]) => mockFrom(...args),
    rpc: (...args: unknown[]) => mockRpc(...args),
  },
}));

import { flushBudgetQueue } from "../budgetSync";
import { flushSMEQueue } from "../smeSync";

describe("offline queue flush characterization", () => {
  const userId = "00000000-0000-4000-8000-000000000001";
  const createdAt = "2026-11-28T00:00:00.000Z";

  const mutation = (id: string, kind: string, time = createdAt) => ({
    id,
    userId,
    kind,
    payload: { id, user_id: userId, ...(kind === "insert_transaction" ? { intent_uuid: id } : {}) },
    createdAt: time,
    retryCount: 0,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockUpdateBudgetMutation.mockResolvedValue(undefined);
    mockRemoveBudgetMutation.mockResolvedValue(undefined);
    mockUpdateSMEMutation.mockResolvedValue(undefined);
    mockRemoveSMEMutation.mockResolvedValue(undefined);
    mockUpsert.mockResolvedValue({ error: null });
    mockInsert.mockResolvedValue({ error: null });
    mockRpc.mockImplementation(async (name: string, args: Record<string, any>) => ({
      data: name === "sme_apply_transaction_mutation"
        ? { status: "applied", revision: 1 }
        : [{ intent_uuid: args.p_intent_uuid, record_id: args.p_record_id, outcome: "applied", revision: 17 }],
      error: null,
    }));
    mockFrom.mockImplementation((table: string) => ({
      upsert: mockUpsert,
      insert: mockInsert,
      table,
    }));
  });

  it("flushes budget work by creation time, then dependency order", async () => {
    mockLoadBudgetQueue.mockResolvedValue({
      items: [
        mutation("00000000-0000-4000-8000-000000000003", "insert_transaction", "2026-11-28T00:00:01.000Z"),
        mutation("00000000-0000-4000-8000-000000000002", "insert_transaction"),
        mutation("same-time-profile", "upsert_profile"),
      ],
    });

    await flushBudgetQueue(userId);

    expect(mockFrom.mock.calls.map(([table]) => table)).toEqual(["profiles"]);
    expect(mockRpc.mock.calls.map(([name, args]) => [name, args.p_record_id])).toEqual([
      ["apply_budget_mutation", "00000000-0000-4000-8000-000000000002"],
      ["apply_budget_mutation", "00000000-0000-4000-8000-000000000003"],
    ]);
    expect(mockUpsert.mock.invocationCallOrder[0]).toBeLessThan(mockRpc.mock.invocationCallOrder[0]);
    expect(mockInsert).not.toHaveBeenCalled();
    expect(mockUpdateBudgetMutation).toHaveBeenCalledWith(userId, "same-time-profile", expect.objectContaining({ retryCount: 1 }));
  });

  it("flushes SME work by creation time, then dependency order", async () => {
    mockLoadSMEQueue.mockResolvedValue({
      items: [
        mutation("00000000-0000-4000-8000-000000000003", "sme_insert_transaction", "2026-11-28T00:00:01.000Z"),
        mutation("00000000-0000-4000-8000-000000000002", "sme_insert_transaction"),
        mutation("same-time-profile", "sme_upsert_profile"),
      ],
    });

    await flushSMEQueue(userId);

    expect(mockFrom.mock.calls.map(([table]) => table)).toEqual(["sme_profiles"]);
    expect(mockRpc.mock.calls.map(([, args]) => args.p_transaction?.id)).toEqual([
      "00000000-0000-4000-8000-000000000002",
      "00000000-0000-4000-8000-000000000003",
    ]);
    expect(mockUpdateSMEMutation).toHaveBeenCalledWith(userId, "same-time-profile", expect.objectContaining({ retryCount: 1 }));
  });

  it("leaves a failed budget mutation queued and records its retry and error", async () => {
    mockLoadBudgetQueue.mockResolvedValue({ items: [mutation("failed", "upsert_profile")] });
    mockFrom.mockReturnValue({
      upsert: jest.fn().mockResolvedValue({ error: { message: "temporary failure" } }),
    });

    const result = await flushBudgetQueue(userId);

    expect(result).toEqual({ okCount: 0, failCount: 1 });
    expect(mockUpdateBudgetMutation).toHaveBeenNthCalledWith(
      2,
      userId,
      "failed",
      expect.objectContaining({ lastError: "temporary failure" }),
    );
    expect(mockRemoveBudgetMutation).not.toHaveBeenCalled();
  });

  it("leaves a failed SME mutation queued and records its retry and error", async () => {
    mockLoadSMEQueue.mockResolvedValue({ items: [mutation("failed", "sme_upsert_profile")] });
    mockFrom.mockReturnValue({
      upsert: jest.fn().mockResolvedValue({ error: { message: "temporary failure" } }),
    });

    const result = await flushSMEQueue(userId);

    expect(result).toEqual({ okCount: 0, failCount: 1 });
    expect(mockUpdateSMEMutation).toHaveBeenNthCalledWith(
      2,
      userId,
      "failed",
      expect.objectContaining({ lastError: "temporary failure" }),
    );
    expect(mockRemoveSMEMutation).not.toHaveBeenCalled();
  });
});
