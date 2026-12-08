export type ProviderDowngradeTier = "budget" | "free";

export function getProviderDowngradeError(input: {
  paymentPreference: string | null;
  subscriptionCode: string | null;
  ownedBindingCodes: readonly string[];
  targetTier: ProviderDowngradeTier;
}): string | null {
  if (input.paymentPreference === "momo") {
    return input.subscriptionCode || input.ownedBindingCodes.length > 0
      ? "provider_state_unverified"
      : null;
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
