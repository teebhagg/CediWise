export function canClearPriceConfirmationAfterCheckout(input: {
  confirmationKind: string;
  confirmationUserId: string;
  currentUserId: string | null;
  checkoutStarted: boolean;
}): boolean {
  return input.confirmationKind === "price" &&
    input.checkoutStarted &&
    input.currentUserId === input.confirmationUserId;
}

export type SecondaryConfirmationAction = "clear_pending" | "hide_keep_pending" | "release";

export function getSecondaryConfirmationAction(
  confirmationKind: string,
  isConnected: boolean | null,
): SecondaryConfirmationAction {
  if (confirmationKind === "cadence") return "clear_pending";
  return isConnected === true ? "release" : "hide_keep_pending";
}

export function shouldRestorePendingConfirmation(
  currentUserId: string | null,
  pendingConfirmationUserId: string | null,
): boolean {
  return currentUserId !== null && currentUserId !== pendingConfirmationUserId;
}

export function shouldShowRestoredConfirmation(
  pendingReference: string,
  dismissedReference: string | null,
): boolean {
  return pendingReference !== dismissedReference;
}

export function getConfirmationPlanRowKey(planKey: string): string | null {
  const match = /^(budget|sme)_(monthly|quarterly|yearly)$/.exec(planKey);
  return match ? `${match[1]}_monthly` : null;
}

export type RestorablePriceConfirmation = {
  planKey: string;
  quote: {
    plan_key: string;
    checkout_reference: string;
    expires_at: string;
    amount_ghs: number;
  };
};

export function isRestorablePriceConfirmation(
  value: unknown,
  nowMs: number,
): value is RestorablePriceConfirmation {
  if (!value || typeof value !== "object") return false;
  const saved = value as Record<string, unknown>;
  const quote = saved.quote;
  if (!quote || typeof quote !== "object") return false;
  const record = quote as Record<string, unknown>;
  const planKey = saved.planKey;
  const reference = record.checkout_reference;
  const expiresAt = typeof record.expires_at === "string" ? Date.parse(record.expires_at) : NaN;
  return typeof planKey === "string" && getConfirmationPlanRowKey(planKey) !== null &&
    record.plan_key === planKey && typeof reference === "string" && /^cedi_[0-9a-f-]{36}$/i.test(reference) &&
    Number.isFinite(expiresAt) && expiresAt > nowMs &&
    typeof record.amount_ghs === "number" && Number.isFinite(record.amount_ghs) && record.amount_ghs > 0;
}

export function isPaystackManagedCardChangeError(error: unknown): boolean {
  return error === "card_cadence_change_requires_provider" || error === "card_plan_change_requires_paystack";
}

export type BillingPaymentMethod = "card" | "momo";

export function getPriceQuotePaymentMethod(quote: object): BillingPaymentMethod {
  const planCode = (quote as { paystack_plan_code?: unknown }).paystack_plan_code;
  return typeof planCode === "string" && planCode.trim() ? "card" : "momo";
}

export function priceQuoteMatchesPaymentMethod(
  quote: object,
  selected: BillingPaymentMethod,
): boolean {
  return getPriceQuotePaymentMethod(quote) === selected;
}
