import { supabase } from "@/utils/supabase";
import {
  createOutboxMutation, enqueueOutboxMutation, flushOutbox, loadOutboxQueue,
  isTerminalWriteError, removeOutboxMutation, updateOutboxMutation, type OutboxMutation, type OutboxPolicy,
} from "@/utils/offlineOutbox";

export type LiteracyQuizAttempt = OutboxMutation & {
  domain: "literacy_quiz_attempt";
  kind: "save_quiz_attempt";
  payload: { lessonId: string; quizVersion: string; score: number; attemptedAt: string };
};

export async function enqueueLiteracyQuizAttempt(userId: string, payload: LiteracyQuizAttempt["payload"]) {
  if (!userId || !payload.lessonId || !payload.quizVersion || !Number.isFinite(payload.score) || payload.score < 0 || payload.score > 1) {
    throw new Error("Invalid literacy quiz attempt.");
  }
  const item = createOutboxMutation({ userId, domain: "literacy_quiz_attempt", kind: "save_quiz_attempt", payload }) as LiteracyQuizAttempt;
  return enqueueOutboxMutation(userId, item);
}

const policy: OutboxPolicy<LiteracyQuizAttempt> = {
  loadQueue: async (userId) => ({ items: (await loadOutboxQueue(userId)).items.filter((item): item is LiteracyQuizAttempt => item.domain === "literacy_quiz_attempt" && item.kind === "save_quiz_attempt") }),
  updateQueuedMutation: updateOutboxMutation,
  removeQueuedMutation: removeOutboxMutation,
  getCurrentUserId: async () => {
    if (!supabase) return null;
    const { data, error } = await supabase.auth.getSession();
    return error ? null : data.session?.user.id ?? null;
  },
  attemptMutation: async (userId, item) => {
    if (!supabase) return { ok: false, error: "Supabase not configured" };
    if (item.userId !== userId || !item.payload.lessonId || !item.payload.quizVersion || item.payload.score < 0 || item.payload.score > 1) return { ok: false, error: "Invalid quiz attempt." };
    const { error } = await supabase.from("user_lesson_quiz_attempts").upsert({
      id: item.id, user_id: userId, lesson_id: item.payload.lessonId, quiz_version: item.payload.quizVersion,
      score: item.payload.score, attempted_at: item.payload.attemptedAt,
    }, { onConflict: "id", ignoreDuplicates: true });
    return error ? { ok: false, error: error.message, terminal: isTerminalWriteError(error) } : { ok: true };
  },
  // A rejected attempt (e.g. lesson missing on the server) is dropped so it cannot block the queue forever.
  onTerminalFailure: async (userId, item) => { await removeOutboxMutation(userId, item.id); },
};

export function flushLiteracyQuizAttempts(userId: string) { return flushOutbox(userId, policy); }

export async function clearLiteracyQuizAttemptQueueForDeletedAccount(userId: string) {
  const queue = await loadOutboxQueue(userId);
  await Promise.all(queue.items.filter((item) => item.domain === "literacy_quiz_attempt").map((item) => removeOutboxMutation(userId, item.id)));
}
