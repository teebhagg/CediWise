import { supabase } from "@/utils/supabase";

type CycleAdvanceResponse = {
  transition_count: number;
  has_more: boolean;
  transitions: Array<{ source_cycle_id: string; next_cycle_id: string }>;
};

/** One automatic change of cycle, as the account recorded it. */
export type CycleRollover = {
  sourceCycleId: string;
  sourceStart: string;
  sourceEnd: string;
  amount: number;
  /** No spending was logged, so nothing was moved. */
  nothingLogged: boolean;
  recordedAt: string;
  undoneAt: string | null;
  canUndo: boolean;
};

/** What was moved automatically, newest first. Null when it could not be read. */
export async function readCycleRollovers(): Promise<CycleRollover[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("read_cycle_rollovers");
  if (error || !Array.isArray(data)) return null;
  return data.map((row: Record<string, unknown>) => ({
    sourceCycleId: String(row.source_cycle_id),
    sourceStart: String(row.source_start),
    sourceEnd: String(row.source_end),
    amount: Number(row.amount) || 0,
    nothingLogged: row.nothing_logged === true,
    recordedAt: String(row.recorded_at),
    undoneAt: typeof row.undone_at === "string" ? row.undone_at : null,
    canUndo: row.can_undo === true,
  }));
}

export async function undoCycleRollover(sourceCycleId: string): Promise<void> {
  if (!supabase) throw new Error("Budget cycle service is unavailable.");
  const { error } = await supabase.rpc("undo_cycle_rollover", { p_source_cycle_id: sourceCycleId });
  if (error) throw error;
}

/** Asks for one line about a finished cycle, for the chat to remember. The server checks plan and permission. */
export async function requestCycleInsight(userId: string, cycleId: string): Promise<void> {
  await supabase?.functions.invoke("ai-analyze-cycle", { body: { user_id: userId, cycle_id: cycleId } }).catch(() => undefined);
}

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
