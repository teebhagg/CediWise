import { advanceDueBudgetCycles } from "../budgetCycleAutoRollover";
import { supabase } from "@/utils/supabase";

jest.mock("@/utils/supabase", () => ({ supabase: { rpc: jest.fn() } }));

const rpc = supabase!.rpc as jest.Mock;
const userId = "11111111-1111-4111-8111-111111111111";
const sourceA = "22222222-2222-4222-8222-222222222222";
const nextA = "33333333-3333-4333-8333-333333333333";
const sourceB = "44444444-4444-4444-8444-444444444444";
const nextB = "55555555-5555-4555-8555-555555555555";

function result(hasMore: boolean, source: string, next: string) {
  return {
    data: {
      transition_count: 1,
      has_more: hasMore,
      transitions: [{ source_cycle_id: source, next_cycle_id: next }],
    },
    error: null,
  };
}

describe("automatic budget cycle rollover client", () => {
  beforeEach(() => rpc.mockReset());

  it("drains bounded server catch-up batches and rechecks readiness between calls", async () => {
    rpc.mockResolvedValueOnce(result(true, sourceA, nextA)).mockResolvedValueOnce(result(false, sourceB, nextB));
    const canContinue = jest.fn().mockResolvedValue(true);

    await expect(advanceDueBudgetCycles(userId, canContinue)).resolves.toEqual({
      transition_count: 2,
      has_more: false,
      transitions: [
        { source_cycle_id: sourceA, next_cycle_id: nextA },
        { source_cycle_id: sourceB, next_cycle_id: nextB },
      ],
    });
    expect(canContinue).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenNthCalledWith(1, "advance_due_budget_cycles", { p_expected_user_id: userId });
  });

  it("stops if the account becomes unready between batches", async () => {
    rpc.mockResolvedValueOnce(result(true, sourceA, nextA));
    const canContinue = jest.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    await expect(advanceDueBudgetCycles(userId, canContinue)).resolves.toEqual({
      transition_count: 1,
      has_more: true,
      transitions: [{ source_cycle_id: sourceA, next_cycle_id: nextA }],
    });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("fails rather than looping forever when the server reports no progress", async () => {
    rpc.mockResolvedValueOnce({ data: { transition_count: 0, has_more: true, transitions: [] }, error: null });
    await expect(advanceDueBudgetCycles(userId)).rejects.toThrow("without making progress");
  });

  it("rejects an invalid response and a server error", async () => {
    rpc.mockResolvedValueOnce({ data: { transition_count: "1", has_more: false, transitions: [] }, error: null });
    await expect(advanceDueBudgetCycles(userId)).rejects.toThrow("invalid response");

    rpc.mockResolvedValueOnce({ data: null, error: new Error("offline") });
    await expect(advanceDueBudgetCycles(userId)).rejects.toThrow("offline");
  });

  it("shares a concurrent transition request for the same account", async () => {
    const concurrentUserId = "66666666-6666-4666-8666-666666666666";
    let resolveRpc!: (value: unknown) => void;
    rpc.mockImplementationOnce(() => new Promise((resolve) => { resolveRpc = resolve; }));
    const first = advanceDueBudgetCycles(concurrentUserId);
    const second = advanceDueBudgetCycles(concurrentUserId);
    // The service awaits its readiness callback before issuing the RPC.
    await Promise.resolve();
    expect(rpc).toHaveBeenCalledTimes(1);
    resolveRpc(result(false, sourceA, nextA));
    await expect(Promise.all([first, second])).resolves.toHaveLength(2);
  });
});
