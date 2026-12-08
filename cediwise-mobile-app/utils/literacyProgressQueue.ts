import {
  clearOutboxQueueForUser,
  createOutboxMutation,
  enqueueOutboxMutation,
  loadOutboxQueue,
  removeOutboxMutation,
  updateOutboxMutation,
  type OutboxMutation,
} from "./offlineOutbox";

export type LiteracyProgressPayload = {
  lessonId: string;
  lessonVersion: string | null;
  completedAt: string | null;
  quizScore: number | null;
  quizAttemptedAt: string | null;
  quizScoreVersion: string | null;
};

export type LiteracyProgressMutation = OutboxMutation & {
  domain: "literacy_progress";
  coalesceKey: string;
  kind: "save_lesson_progress";
  payload: LiteracyProgressPayload;
};

export async function loadLiteracyProgressQueue(userId: string): Promise<{ items: LiteracyProgressMutation[] }> {
  const queue = await loadOutboxQueue(userId);
  return {
    items: queue.items.filter((item): item is LiteracyProgressMutation =>
      item.domain === "literacy_progress" &&
      item.kind === "save_lesson_progress" &&
      Boolean(item.payload) &&
      typeof (item.payload as LiteracyProgressPayload).lessonId === "string",
    ),
  };
}

export async function enqueueLiteracyProgress(
  userId: string,
  payload: LiteracyProgressPayload,
): Promise<LiteracyProgressMutation> {
  const item = createOutboxMutation({
    userId,
    domain: "literacy_progress",
    coalesceKey: `lesson:${payload.lessonId}`,
    kind: "save_lesson_progress",
    payload,
  }) as LiteracyProgressMutation;

  return enqueueOutboxMutation(userId, item, (existing, incoming) => {
    const previous = existing.payload as LiteracyProgressPayload;
    const next = incoming.payload as LiteracyProgressPayload;
    const sameVersion = previous.lessonVersion === next.lessonVersion;
    return {
      ...incoming,
      payload: {
        ...next,
        completedAt: next.completedAt ?? previous.completedAt ?? null,
        quizScore: next.quizScore ?? (sameVersion ? previous.quizScore : null) ?? null,
        quizAttemptedAt: next.quizAttemptedAt ?? (sameVersion ? previous.quizAttemptedAt : null) ?? null,
        quizScoreVersion: next.quizScoreVersion ?? (sameVersion ? previous.quizScoreVersion : null) ?? null,
      },
    };
  });
}

export async function updateLiteracyProgressMutation(
  userId: string,
  mutationId: string,
  patch: Partial<Pick<OutboxMutation, "retryCount" | "lastAttemptAt" | "lastError">>,
): Promise<void> {
  await updateOutboxMutation(userId, mutationId, patch);
}

export async function removeLiteracyProgressMutation(userId: string, mutationId: string): Promise<void> {
  await removeOutboxMutation(userId, mutationId);
}

/** Remove only this domain's queued work after account deletion. */
export async function clearLiteracyProgressQueueForDeletedAccount(userId: string): Promise<void> {
  const queue = await loadOutboxQueue(userId);
  await Promise.all(
    queue.items
      .filter((item) => item.domain === "literacy_progress")
      .map((item) => removeOutboxMutation(userId, item.id)),
  );
  // Initialize the shared key as an empty queue if this was the only domain.
  if (queue.items.length === 0) await clearOutboxQueueForUser(userId);
}
