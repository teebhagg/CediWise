export type ProviderDowngradeTier = "budget" | "free";

export function getProviderDowngradeError(input: {
  paymentPreference: string | null;
  subscriptionCode: string | null;
  ownedBindingCodes: readonly string[];
  targetTier: ProviderDowngradeTier;
  /** Codes Paystack may still charge; null or omitted when that is unknown. */
  liveCodes?: readonly string[] | null;
}): string | null {
  if (input.paymentPreference === "momo") {
    // A card subscription left over from before must be cancelled first, or it keeps billing.
    if (!input.subscriptionCode && input.ownedBindingCodes.length === 0) return null;
    if (!input.liveCodes) return "provider_state_unverified";
    return input.liveCodes.length > 0 ? "provider_cancellation_required" : null;
  }
  if (input.paymentPreference !== "card") return "provider_state_unverified";

  if (!input.subscriptionCode || !/^SUB_[A-Za-z0-9]+$/.test(input.subscriptionCode)) {
    return "provider_subscription_unavailable";
  }
  if (!input.ownedBindingCodes.includes(input.subscriptionCode)) {
    return "verified_provider_binding_required";
  }
  if (input.ownedBindingCodes.length !== 1) return "provider_state_unverified";

  return input.targetTier === "free"
    ? "provider_cancellation_required"
    : "provider_plan_change_requires_provider_update";
}
