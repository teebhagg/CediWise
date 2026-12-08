/** A Paystack secret key must never be bundled into the mobile client. */
export function getPaystackPublicKey(): string {
  const key = process.env.EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY?.trim() ?? "";
  return key.startsWith("pk_") ? key : "";
}
