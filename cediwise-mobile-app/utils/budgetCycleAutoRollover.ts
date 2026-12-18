import { supabase } from "@/utils/supabase";

type CycleAdvanceResponse = {
  transition_count: number;
  has_more: boolean;
  transitions: Array<{ source_cycle_id: string; next_cycle_id: string }>;
};

const inFlightByUser = new Map<string, Promise<CycleAdvanceResponse>>();

/** Runs the owner-checked, server-side due-cycle transition once per account at a time. */
export function advanceDueBudgetCycles(
  userId: string,
  canContinue: () => Promise<boolean> = async () => true,
): Promise<CycleAdvanceResponse> {
  const existing = inFlightByUser.get(userId);
  if (existing) return existing;
  const request = (async () => {
    if (!supabase) throw new Error("Budget cycle service is unavailable.");
    let totalTransitions = 0;
    const transitions: CycleAdvanceResponse["transitions"] = [];
    for (let batch = 0; batch < 10; batch += 1) {
      if (!(await canContinue())) {
        return { transition_count: totalTransitions, has_more: true, transitions };
      }
      const { data, error } = await supabase.rpc("advance_due_budget_cycles", {
        p_expected_user_id: userId,
      });
      if (error) throw error;
      if (
        !data ||
        typeof data !== "object" ||
        !Number.isInteger((data as CycleAdvanceResponse).transition_count) ||
        typeof (data as CycleAdvanceResponse).has_more !== "boolean" ||
        !Array.isArray((data as CycleAdvanceResponse).transitions)
      ) {
        throw new Error("Budget cycle service returned an invalid response.");
      }
      const result = data as CycleAdvanceResponse;
      totalTransitions += result.transition_count;
      transitions.push(...result.transitions);
      if (!result.has_more) {
        return { transition_count: totalTransitions, has_more: false, transitions };
      }
      if (result.transition_count === 0) {
        throw new Error("Budget cycle catch-up stopped without making progress.");
      }
    }
    throw new Error("Budget cycle catch-up exceeded its safe batch limit.");
  })();
  inFlightByUser.set(userId, request);
  void request.finally(() => {
    if (inFlightByUser.get(userId) === request) inFlightByUser.delete(userId);
  }).catch(() => undefined);
  return request;
}
