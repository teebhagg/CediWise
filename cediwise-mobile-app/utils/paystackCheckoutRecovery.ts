export type PendingPaystackCheckout = {
  reference: string;
  createdAt: string;
  lastAttemptAt?: string;
  attemptCount?: number;
};

const INITIAL_RECOVERY_INTERVAL_MS = 15_000;
const MAX_RECOVERY_INTERVAL_MS = 60 * 60 * 1000;

export function paystackCheckoutRecoveryPrefix(userId: string): string {
  return `cediwise:pending-paystack-checkout:v1:${encodeURIComponent(userId)}:`;
}

export function paystackCheckoutRecoveryKey(userId: string, reference: string): string {
  return `${paystackCheckoutRecoveryPrefix(userId)}${encodeURIComponent(reference)}`;
}

export function parsePendingPaystackCheckout(value: string | null): PendingPaystackCheckout | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    if (typeof record.reference !== "string" || !record.reference.startsWith("cedi_")) return null;
    if (typeof record.createdAt !== "string" || !Number.isFinite(Date.parse(record.createdAt))) return null;
    const pending: PendingPaystackCheckout = { reference: record.reference, createdAt: record.createdAt };
    if (typeof record.lastAttemptAt === "string" && Number.isFinite(Date.parse(record.lastAttemptAt))) {
      pending.lastAttemptAt = record.lastAttemptAt;
    }
    if (typeof record.attemptCount === "number" && Number.isInteger(record.attemptCount) && record.attemptCount >= 0) {
      pending.attemptCount = record.attemptCount;
    }
    return pending;
  } catch {
    return null;
  }
}

export function isPaystackCheckoutRecoveryDue(
  checkout: PendingPaystackCheckout,
  now = Date.now(),
): boolean {
  if (!checkout.lastAttemptAt) return true;
  const elapsed = now - Date.parse(checkout.lastAttemptAt);
  const attempts = Math.max(0, (checkout.attemptCount ?? 1) - 1);
  const interval = Math.min(INITIAL_RECOVERY_INTERVAL_MS * (2 ** Math.min(attempts, 8)), MAX_RECOVERY_INTERVAL_MS);
  return !Number.isFinite(elapsed) || elapsed < 0 || elapsed >= interval;
}

export function startPaystackCheckoutRecoveryAttempt(
  checkout: PendingPaystackCheckout,
  now = new Date(),
): PendingPaystackCheckout {
  return {
    ...checkout,
    lastAttemptAt: now.toISOString(),
    attemptCount: (checkout.attemptCount ?? 0) + 1,
  };
}
