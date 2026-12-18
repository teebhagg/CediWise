"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminActionUser } from "@/lib/admin-action-auth";
import { isJanitorRunStale, type JanitorRunSummary, type SubscriptionJanitorStatus } from "@/lib/subscription-janitor-status";

export async function fetchSubscriptionJanitorStatus(): Promise<SubscriptionJanitorStatus> {
  await requireAdminActionUser();

  try {
    const admin = createAdminClient();
    const [latestResult, successResult, reviewsResult] = await Promise.all([
      admin
        .from("subscription_janitor_runs")
        .select(
          "mode, status, started_at, finished_at, cadence_candidate_count, cancellation_candidate_count, cancellation_applied_count, cancellation_failure_count, momo_grace_candidate_count, grace_expiry_candidate_count, cadence_updated_count, momo_grace_started_count, grace_expired_count, cadence_failure_count, momo_grace_failure_count, grace_expiry_failure_count, trial_expiry_failure_count, trial_payment_review_count, results_truncated",
        )
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      admin
        .from("subscription_janitor_runs")
        .select("finished_at")
        .eq("status", "succeeded")
        .eq("mode", "apply")
        .order("finished_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      admin
        .from("subscription_trial_payment_reviews")
        .select("user_id, trial_ends_at, pending_tier, billing_cycle, reason, created_at")
        .eq("status", "open")
        .order("created_at", { ascending: true })
        .limit(100),
    ]);

    if (latestResult.error || successResult.error || reviewsResult.error) {
      return { available: false, latestRun: null, lastSuccessAt: null, stale: true, trialPaymentReviews: [] };
    }

    const latestRun = latestResult.data as JanitorRunSummary | null;
    const lastSuccessAt = (successResult.data?.finished_at as string | null | undefined) ?? null;
    return {
      available: true,
      latestRun,
      lastSuccessAt,
      stale: isJanitorRunStale(lastSuccessAt),
      trialPaymentReviews: (reviewsResult.data ?? []) as SubscriptionJanitorStatus["trialPaymentReviews"],
    };
  } catch {
    return { available: false, latestRun: null, lastSuccessAt: null, stale: true, trialPaymentReviews: [] };
  }
}
