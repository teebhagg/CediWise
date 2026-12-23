/**
 * Decides whether a card checkout creates a Paystack recurring subscription.
 *
 * - Card checkout for a new or inactive paid plan carries the server-configured
 *   Paystack plan code, so Paystack renews it automatically.
 * - Trial purchases stay one-off: a plan code would start billing now while the
 *   paid period begins at trial end, causing an overlapping renewal charge.
 * - Card users with a live paid or grace-period subscription must change it
 *   through Paystack's manage link, not a second checkout (that would double-bill).
 * - If the plan code is not configured, refuse rather than silently charge once.
 */

export type CardCheckoutInput = {
  paymentMethod: unknown;
  onTrial: boolean;
  subStatus: string | null;
  paymentPreference: string | null;
  hasProviderSubscription: boolean;
  configuredPlanCode: string | undefined;
};

export type CardCheckoutDecision =
  | { ok: true; planCode: string | null }
  | { ok: false; error: string };

export function resolveRecurringCardPlanForAmount(input: {
  planCode: string | null;
  quotedAmountPesewas: number;
  configuredAmountPesewas: number;
}): { ok: true; planCode: string } | { ok: false; error: "card_renewal_price_mismatch" } {
  if (!input.planCode || input.quotedAmountPesewas !== input.configuredAmountPesewas) {
    return { ok: false, error: "card_renewal_price_mismatch" };
  }
  return { ok: true, planCode: input.planCode };
}

export function resolveCardCheckoutPlan(input: CardCheckoutInput): CardCheckoutDecision {
  if (input.paymentMethod !== "card") return { ok: true, planCode: null };
  if (input.onTrial) return { ok: true, planCode: null };

  const liveCardSubscription = (input.subStatus === "active" || input.subStatus === "grace_period") &&
    (input.paymentPreference === "card" || input.hasProviderSubscription);
  if (liveCardSubscription) {
    return { ok: false, error: "card_plan_change_requires_paystack" };
  }

  const planCode = input.configuredPlanCode?.trim();
  if (!planCode) return { ok: false, error: "card_plan_not_configured" };
  return { ok: true, planCode };
}
