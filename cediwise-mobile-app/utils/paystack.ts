/** A Paystack secret key must never be bundled into the mobile client. */
export function getPaystackPublicKey(): string {
  const key = process.env.EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY?.trim() ?? "";
  return key.startsWith("pk_") ? key : "";
}

/**
 * Paystack rejects an undeliverable address and the popup then closes with no
 * callback at all, so fall back to a per-user address it accepts.
 */
export function paystackPayerEmail(email: string | null | undefined, userId: string): string {
  const value = email?.trim() ?? "";
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(value) && !/\.(test|local|localhost|invalid|example)$/i.test(value)
    ? value
    : `user-${userId}@cediwise.app`;
}
