import AsyncStorage from "@react-native-async-storage/async-storage";

import { SCAM_CONTENT_VERSION, type ScamBest, type ScamLevelId } from "@/constants/scamGame";
import {
  createOutboxMutation, enqueueOutboxMutation, flushOutbox, loadOutboxQueue,
  isTerminalWriteError, removeOutboxMutation, updateOutboxMutation, type OutboxMutation, type OutboxPolicy,
} from "@/utils/offlineOutbox";
import { supabase } from "@/utils/supabase";

export type ScamAnswerRecord = { q: string; label: string; correct: boolean; ms: number };

type ScamRunMutation = OutboxMutation & {
  domain: "scam_game_run";
  kind: "save_scam_run";
  payload: {
    level: ScamLevelId;
    contentVersion: string;
    score: number;
    answers: ScamAnswerRecord[];
    durationMs: number;
    completedAt: string;
  };
};

const bestKey = (userId: string) => `@cediwise_scam_best:${userId}`;

/**
 * Codes that will never succeed on retry for this game: a CHECK violation, a bad
 * value format, or a table the app's database does not have yet. Without this, such
 * a run stays queued and retries forever.
 */
const SCAM_TERMINAL_CODES = new Set(["23503", "23514", "22P02", "42P01", "PGRST205"]);

function isScamTerminal(error: { code?: string } | null | undefined): boolean {
  return isTerminalWriteError(error) || SCAM_TERMINAL_CODES.has(error?.code ?? "");
}

/** Removes this account's best-score cache on the device when the account is deleted. */
export async function clearScamBestForDeletedAccount(userId: string): Promise<void> {
  await AsyncStorage.removeItem(bestKey(userId)).catch(() => {});
}

async function readCachedBest(userId: string): Promise<ScamBest> {
  try {
    return JSON.parse((await AsyncStorage.getItem(bestKey(userId))) ?? "{}") as ScamBest;
  } catch {
    return {};
  }
}

function merge(best: ScamBest, level: ScamLevelId, score: number): ScamBest {
  return score > (best[level] ?? -1) ? { ...best, [level]: score } : best;
}

/** Best score per level: what this phone knows, plus what the account has saved elsewhere. */
export async function loadScamBest(userId: string): Promise<ScamBest> {
  let best = await readCachedBest(userId);
  if (!supabase) return best;
  const { data, error } = await supabase.from("scam_game_runs").select("level, score").eq("user_id", userId);
  if (error || !data) return best;
  for (const row of data) best = merge(best, row.level as ScamLevelId, row.score as number);
  await AsyncStorage.setItem(bestKey(userId), JSON.stringify(best)).catch(() => {});
  return best;
}

/** Keeps the result on the phone first, then sends it; a failed send stays queued. */
export async function saveScamRun(
  userId: string,
  run: { level: ScamLevelId; answers: ScamAnswerRecord[]; durationMs: number; contentVersion?: string },
): Promise<void> {
  const score = run.answers.filter((answer) => answer.correct).length;
  const best = merge(await readCachedBest(userId), run.level, score);
  await AsyncStorage.setItem(bestKey(userId), JSON.stringify(best)).catch(() => {});
  const item = createOutboxMutation({
    userId,
    domain: "scam_game_run",
    kind: "save_scam_run",
    payload: {
      ...run,
      score,
      durationMs: Math.max(0, Math.round(run.durationMs)),
      contentVersion: run.contentVersion ?? SCAM_CONTENT_VERSION,
      completedAt: new Date().toISOString(),
    },
  }) as ScamRunMutation;
  await enqueueOutboxMutation(userId, item);
  await flushScamRuns(userId);
}

const isRun = (item: OutboxMutation): item is ScamRunMutation =>
  item.domain === "scam_game_run" && item.kind === "save_scam_run";

const policy: OutboxPolicy<ScamRunMutation> = {
  loadQueue: async (userId) => ({ items: (await loadOutboxQueue(userId)).items.filter(isRun) }),
  updateQueuedMutation: updateOutboxMutation,
  removeQueuedMutation: removeOutboxMutation,
  getCurrentUserId: async () => {
    if (!supabase) return null;
    const { data, error } = await supabase.auth.getSession();
    return error ? null : data.session?.user.id ?? null;
  },
  attemptMutation: async (userId, item) => {
    if (!supabase) return { ok: false, error: "Supabase not configured" };
    if (item.userId !== userId) return { ok: false, error: "Invalid game result." };
    const { payload } = item;
    const { error } = await supabase.from("scam_game_runs").upsert({
      id: item.id, user_id: userId, level: payload.level, content_version: payload.contentVersion,
      score: payload.score, answers: payload.answers, duration_ms: payload.durationMs,
      completed_at: payload.completedAt,
    }, { onConflict: "id", ignoreDuplicates: true });
    return error ? { ok: false, error: error.message, terminal: isScamTerminal(error) } : { ok: true };
  },
  // A result the server rejects is dropped so it cannot block the queue for good.
  onTerminalFailure: async (userId, item) => { await removeOutboxMutation(userId, item.id); },
};

export function flushScamRuns(userId: string) {
  return flushOutbox(userId, policy);
}
