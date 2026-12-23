/** Return the amount supported by a successful Paystack transaction, including legacy rows. */
export function verifiedMomoAttemptAmount(
  storedAmount: unknown,
  providerAmount: unknown,
  currency: unknown,
): number | null {
  const normalizedCurrency = typeof currency === "string" ? currency.toUpperCase() : "";
  if (normalizedCurrency !== "GHS" || typeof providerAmount !== "number" ||
    !Number.isSafeInteger(providerAmount) || providerAmount <= 0) return null;
  if (storedAmount === null || storedAmount === undefined) return providerAmount;
  return Number.isSafeInteger(storedAmount) && storedAmount === providerAmount ? storedAmount : null;
}
