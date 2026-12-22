export function shouldClearUnconfirmedCardCadence(input: {
  paymentPreference: string | null;
  pendingBillingCycle: string | null;
  recordedProviderPlanCode: string | null;
  currentProviderPlanCode: string | null;
}): boolean {
  return input.paymentPreference === "card" &&
    input.pendingBillingCycle !== null &&
    typeof input.recordedProviderPlanCode === "string" && input.recordedProviderPlanCode.length > 0 &&
    input.currentProviderPlanCode === input.recordedProviderPlanCode;
}
