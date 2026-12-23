export type SubscriptionPaymentEvidence = {
  plan_key: string;
  billing_cycle: string;
  period_start: string;
  period_end: string;
};

export function findVerifiedTrialStackPayment(input: {
  pendingTier: string | null;
  billingCycle: string | null;
  trialEndsAt: string | null;
  payments: SubscriptionPaymentEvidence[];
}): SubscriptionPaymentEvidence | null {
  if ((input.pendingTier !== "budget" && input.pendingTier !== "sme") ||
    (input.billingCycle !== "monthly" && input.billingCycle !== "quarterly" && input.billingCycle !== "yearly") ||
    !input.trialEndsAt || !Number.isFinite(Date.parse(input.trialEndsAt))) return null;

  const expectedPlanKey = `${input.pendingTier}_${input.billingCycle}`;
  const trialEnd = Date.parse(input.trialEndsAt);
  let cursor = trialEnd;
  let first: SubscriptionPaymentEvidence | null = null;
  let last: SubscriptionPaymentEvidence | null = null;
  const remaining = [...input.payments];
  while (true) {
    const candidates = remaining.filter((payment) => {
      const start = Date.parse(payment.period_start);
      const end = Date.parse(payment.period_end);
      const cycle = payment.billing_cycle;
      if (!Number.isFinite(start) || start !== cursor || !Number.isFinite(end) || end <= start) return false;
      if (cycle !== "monthly" && cycle !== "quarterly" && cycle !== "yearly") return false;
      const paymentTier = payment.plan_key.split("_")[0];
      if (paymentTier !== "budget" && paymentTier !== "sme") return false;
      const paymentAnchor = new Date(payment.period_start);
      const months = cycle === "yearly" ? 12 : cycle === "quarterly" ? 3 : 1;
      const minEnd = new Date(Date.UTC(paymentAnchor.getUTCFullYear(), paymentAnchor.getUTCMonth() + months, 1,
        paymentAnchor.getUTCHours(), paymentAnchor.getUTCMinutes(), paymentAnchor.getUTCSeconds(), paymentAnchor.getUTCMilliseconds()));
      minEnd.setUTCDate(Math.min(paymentAnchor.getUTCDate(), new Date(Date.UTC(minEnd.getUTCFullYear(), minEnd.getUTCMonth() + 1, 0)).getUTCDate()));
      return end >= minEnd.getTime();
    }).sort((a, b) => Date.parse(b.period_end) - Date.parse(a.period_end));
    const next = candidates[0];
    if (!next) break;
    // A single pending_tier cannot represent mixed-tier windows. Keep those
    // paid cases in reconciliation instead of granting the latest tier early.
    if (next.plan_key !== expectedPlanKey || next.billing_cycle !== input.billingCycle) return null;
    if (!first) first = next;
    last = next;
    cursor = Date.parse(next.period_end);
    const index = remaining.indexOf(next);
    if (index >= 0) remaining.splice(index, 1);
  }
  if (!first || !last || last.plan_key !== expectedPlanKey || last.billing_cycle !== input.billingCycle) return null;
  return { ...last, period_start: first.period_start, period_end: last.period_end };
}
