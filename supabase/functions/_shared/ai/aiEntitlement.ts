import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { findVerifiedTrialStackPayment, type SubscriptionPaymentEvidence } from "../subscriptionPaymentEvidence.ts";
import { effectiveTierFromSubscription, type PlanTier } from "./aiTierLimits.ts";

export type AITierResult = { tier: PlanTier; unavailable: boolean };

/**
 * The one place that decides a person's AI plan on the server.
 * If the lookup fails, callers must refuse (unavailable) rather than guess a plan.
 */
export async function getAITier(supabase: SupabaseClient, userId: string): Promise<AITierResult> {
  const { data: sub, error: subError } = await supabase
    .from("subscriptions")
    .select("plan, status, trial_ends_at, current_period_start, current_period_end, billing_cycle, grace_period_end, pending_tier, payment_preference")
    .eq("user_id", userId)
    .maybeSingle();
  if (subError) return { tier: "free", unavailable: true };

  let verifiedTrialPaidPeriodEnd: string | null = null;
  if (sub?.status === "trial" && sub.trial_ends_at && Date.parse(sub.trial_ends_at) <= Date.now() &&
    (sub.pending_tier === "budget" || sub.pending_tier === "sme")) {
    const { data: paymentEvents, error: paymentEventsError } = await supabase
      .from("subscription_paid_periods")
      .select("plan_key,billing_cycle,period_start,period_end")
      .eq("user_id", userId)
      .order("verified_at", { ascending: false })
      .limit(20);
    if (paymentEventsError) {
      console.warn("AI trial stack payment evidence unavailable; using free entitlement");
    } else {
      const paymentEvidence = findVerifiedTrialStackPayment({
        pendingTier: sub.pending_tier,
        billingCycle: sub.billing_cycle,
        trialEndsAt: sub.trial_ends_at,
        payments: (paymentEvents ?? []) as SubscriptionPaymentEvidence[],
      });
      verifiedTrialPaidPeriodEnd = paymentEvidence?.period_end ?? null;
    }
  }

  const tier = effectiveTierFromSubscription(
    sub?.plan ?? "free",
    sub?.trial_ends_at ?? null,
    sub?.status ?? null,
    sub?.current_period_end ?? null,
    sub?.grace_period_end ?? null,
    sub?.pending_tier ?? null,
    sub?.payment_preference ?? null,
    sub?.billing_cycle ?? null,
    sub?.current_period_start ?? null,
    verifiedTrialPaidPeriodEnd,
  );
  return { tier, unavailable: false };
}
