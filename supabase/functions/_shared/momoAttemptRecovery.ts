export type LegacyMomoAttemptCandidate = {
  idempotency_key?: string;
  status: string;
  request_fingerprint: string | null;
  amount_pesewas: number | null;
  paystack_reference: string | null;
};

/** A matching fingerprint was only persisted by code that bound the provider reference before calling Paystack. */
export function canRetireNeverSubmittedMomoAttempt(
  attempt: LegacyMomoAttemptCandidate,
  currentRequestFingerprint?: string,
): boolean {
  const hasKnownReferenceFirstFingerprint = typeof attempt.request_fingerprint === "string" &&
    /^[0-9a-f]{64}$/i.test(attempt.request_fingerprint);
  return (attempt.status === "pending" || attempt.status === "failed") &&
    hasKnownReferenceFirstFingerprint &&
    (currentRequestFingerprint === undefined || attempt.request_fingerprint === currentRequestFingerprint) &&
    attempt.amount_pesewas === null &&
    attempt.paystack_reference === null;
}

export type MomoAttemptRecoveryRepository = {
  findPending(userId: string): Promise<{ attempt: LegacyMomoAttemptCandidate | null; failed: boolean }>;
  findFailedWithoutProviderReference(userId: string): Promise<{ attempt: LegacyMomoAttemptCandidate | null; failed: boolean }>;
  retirePending(userId: string, attempt: LegacyMomoAttemptCandidate): Promise<{ updated: boolean; failed: boolean }>;
  releaseReservation(userId: string, idempotencyKey: string): Promise<{ failed: boolean }>;
};

export type MomoAttemptRecoveryResult =
  | { kind: "none" }
  | { kind: "retired"; idempotencyKey: string; wasPending: boolean }
  | { kind: "blocked" }
  | { kind: "changed" }
  | { kind: "error" };

export async function recoverStaleMomoAttempt(
  userId: string,
  repository: MomoAttemptRecoveryRepository,
  specificAttempt?: LegacyMomoAttemptCandidate,
): Promise<MomoAttemptRecoveryResult> {
  let attempt = specificAttempt ?? null;
  if (!attempt) {
    const pending = await repository.findPending(userId);
    if (pending.failed) return { kind: "error" };
    if (pending.attempt) {
      attempt = pending.attempt;
    } else {
      const failed = await repository.findFailedWithoutProviderReference(userId);
      if (failed.failed) return { kind: "error" };
      attempt = failed.attempt;
      if (!attempt) return { kind: "none" };
    }
  }
  if (!canRetireNeverSubmittedMomoAttempt(attempt) || typeof attempt.idempotency_key !== "string") {
    return { kind: attempt.status === "pending" ? "blocked" : "none" };
  }

  const wasPending = attempt.status === "pending";
  if (wasPending) {
    const retired = await repository.retirePending(userId, attempt);
    if (retired.failed) return { kind: "error" };
    if (!retired.updated) return { kind: "changed" };
  }
  const released = await repository.releaseReservation(userId, attempt.idempotency_key);
  if (released.failed) return { kind: "error" };
  return { kind: "retired", idempotencyKey: attempt.idempotency_key, wasPending };
}
