import { canRetireNeverSubmittedMomoAttempt, recoverStaleMomoAttempt, type MomoAttemptRecoveryRepository } from "./momoAttemptRecovery.ts";

Deno.test("only matching reference-first null-amount attempts can be retired", () => {
  const safe = {
    status: "pending",
    request_fingerprint: "a".repeat(64),
    amount_pesewas: null,
    paystack_reference: null,
  };
  if (!canRetireNeverSubmittedMomoAttempt(safe, "a".repeat(64))) throw new Error("safe legacy attempt was rejected");
  for (const attempt of [
    { ...safe, request_fingerprint: null },
    { ...safe, request_fingerprint: "b".repeat(64) },
    { ...safe, paystack_reference: "cedi_momo_provider_ref" },
    { ...safe, amount_pesewas: 2900 },
    { ...safe, status: "success" },
  ]) {
    if (canRetireNeverSubmittedMomoAttempt(attempt, "fingerprint-a")) {
      throw new Error("ambiguous, submitted, paid, or unrelated attempt was eligible for retirement");
    }
  }
});

Deno.test("failed safe attempts remain eligible for idempotent reservation cleanup", () => {
  const failed = {
    status: "failed",
    request_fingerprint: "a".repeat(64),
    amount_pesewas: null,
    paystack_reference: null,
  };
  if (!canRetireNeverSubmittedMomoAttempt(failed, "a".repeat(64))) {
    throw new Error("failed safe attempt could not retry reservation release");
  }
});

Deno.test("fresh-key recovery trusts only a valid fingerprint marker, while same-key recovery must match", () => {
  const attempt = {
    status: "pending",
    request_fingerprint: "a".repeat(64),
    amount_pesewas: null,
    paystack_reference: null,
  };
  if (!canRetireNeverSubmittedMomoAttempt(attempt)) throw new Error("known reference-first marker was not accepted for fresh-key recovery");
  if (canRetireNeverSubmittedMomoAttempt(attempt, "b".repeat(64))) {
    throw new Error("same-key retry accepted an attempt fingerprint for different request details");
  }
  if (canRetireNeverSubmittedMomoAttempt({ ...attempt, request_fingerprint: "unknown" })) {
    throw new Error("unknown legacy fingerprint was treated as proof of non-submission");
  }
});

Deno.test("recovery retires a safe pending attempt by CAS before releasing its reservation", async () => {
  const events: string[] = [];
  const attempt = { idempotency_key: "old-key", status: "pending", request_fingerprint: "a".repeat(64), amount_pesewas: null, paystack_reference: null };
  const repository: MomoAttemptRecoveryRepository = {
    findPending: async () => ({ attempt, failed: false }),
    findFailedWithoutProviderReference: async () => ({ attempt: null, failed: false }),
    retirePending: async (_userId, candidate) => {
      events.push(`retire:${candidate.idempotency_key}:${candidate.request_fingerprint}`);
      return { updated: true, failed: false };
    },
    releaseReservation: async (_userId, key) => { events.push(`release:${key}`); return { failed: false }; },
  };
  const result = await recoverStaleMomoAttempt("user-a", repository);
  if (result.kind !== "retired" || result.idempotencyKey !== "old-key" || !result.wasPending ||
    events.join(",") !== `retire:old-key:${"a".repeat(64)},release:old-key`) {
    throw new Error("safe pending attempt was not CAS-retired before reservation release");
  }
});

Deno.test("ambiguous legacy and provider-referenced attempts remain blocked without release", async () => {
  let released = false;
  const repository: MomoAttemptRecoveryRepository = {
    findPending: async () => ({
      attempt: { idempotency_key: "old-key", status: "pending", request_fingerprint: null, amount_pesewas: null, paystack_reference: null },
      failed: false,
    }),
    findFailedWithoutProviderReference: async () => ({ attempt: null, failed: false }),
    retirePending: async () => ({ updated: true, failed: false }),
    releaseReservation: async () => { released = true; return { failed: false }; },
  };
  const result = await recoverStaleMomoAttempt("user-a", repository);
  if (result.kind !== "blocked" || released) throw new Error("ambiguous legacy row was automatically released");
  const referenced = await recoverStaleMomoAttempt("user-a", repository, {
    idempotency_key: "old-key", status: "pending", request_fingerprint: "a".repeat(64),
    amount_pesewas: null, paystack_reference: "provider-reference",
  });
  if (referenced.kind !== "blocked" || released) throw new Error("provider-referenced row was automatically released");
});

Deno.test("CAS races and reservation errors do not claim recovery succeeded", async () => {
  const attempt = { idempotency_key: "old-key", status: "pending", request_fingerprint: "a".repeat(64), amount_pesewas: null, paystack_reference: null };
  let released = false;
  const changed: MomoAttemptRecoveryRepository = {
    findPending: async () => ({ attempt, failed: false }),
    findFailedWithoutProviderReference: async () => ({ attempt: null, failed: false }),
    retirePending: async () => ({ updated: false, failed: false }),
    releaseReservation: async () => { released = true; return { failed: false }; },
  };
  if ((await recoverStaleMomoAttempt("user-a", changed)).kind !== "changed" || released) {
    throw new Error("CAS-lost attempt was incorrectly released");
  }
  const releaseFailure: MomoAttemptRecoveryRepository = {
    ...changed,
    retirePending: async () => ({ updated: true, failed: false }),
    releaseReservation: async () => ({ failed: true }),
  };
  if ((await recoverStaleMomoAttempt("user-a", releaseFailure)).kind !== "error") {
    throw new Error("reservation release failure was hidden");
  }
});

Deno.test("retries cleanup for the failed attempt matching the outstanding MoMo reservation", async () => {
  const historicalAttempt = {
    idempotency_key: "historical-key", status: "failed", request_fingerprint: "a".repeat(64),
    amount_pesewas: null, paystack_reference: null,
  };
  const reservedAttempt = {
    idempotency_key: "reserved-key", status: "failed", request_fingerprint: "b".repeat(64),
    amount_pesewas: null, paystack_reference: null,
  };
  const attempts = [historicalAttempt, reservedAttempt];
  const released: string[] = [];
  let releaseShouldFail = true;
  const repository: MomoAttemptRecoveryRepository = {
    findPending: async () => ({ attempt: null, failed: false }),
    // The endpoint repository first reads the user's reserved MoMo row, then
    // fetches only the failed attempt whose idempotency key equals its reference.
    findFailedWithoutProviderReference: async () => ({
      attempt: attempts.find((attempt) => attempt.idempotency_key === "reserved-key") ?? null,
      failed: false,
    }),
    retirePending: async () => ({ updated: false, failed: false }),
    releaseReservation: async (_userId, key) => {
      released.push(key);
      return { failed: releaseShouldFail };
    },
  };
  if ((await recoverStaleMomoAttempt("user-a", repository)).kind !== "error") {
    throw new Error("first reservation release failure was not reported");
  }
  releaseShouldFail = false;
  const retry = await recoverStaleMomoAttempt("user-a", repository);
  if (retry.kind !== "retired" || retry.idempotencyKey !== "reserved-key" ||
    released.join(",") !== "reserved-key,reserved-key") {
    throw new Error("retry released an unrelated historical attempt instead of the outstanding reservation");
  }
});
