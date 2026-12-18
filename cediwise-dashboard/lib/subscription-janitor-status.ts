export const JANITOR_STALE_AFTER_HOURS = 24;

export type JanitorRunSummary = {
  mode: "report_only" | "apply";
  status: "running" | "succeeded" | "incomplete" | "failed" | "skipped";
  started_at: string;
  finished_at: string | null;
  cadence_candidate_count: number;
  cancellation_candidate_count: number;
  cancellation_applied_count: number;
  cancellation_failure_count: number;
  momo_grace_candidate_count: number;
  grace_expiry_candidate_count: number;
  cadence_updated_count: number;
  momo_grace_started_count: number;
  grace_expired_count: number;
  cadence_failure_count: number;
  momo_grace_failure_count: number;
  grace_expiry_failure_count: number;
  trial_expiry_failure_count: number;
  trial_payment_review_count: number;
  results_truncated: boolean;
};

export type SubscriptionJanitorStatus = {
  available: boolean;
  latestRun: JanitorRunSummary | null;
  lastSuccessAt: string | null;
  stale: boolean;
  trialPaymentReviews: Array<{
    user_id: string;
    trial_ends_at: string;
    pending_tier: "budget" | "sme";
    billing_cycle: "monthly" | "quarterly" | null;
    reason: string;
    created_at: string;
  }>;
};

export function isJanitorRunStale(lastSuccessAt: string | null, now = Date.now()): boolean {
  if (!lastSuccessAt) return true;
  const lastSuccessMs = Date.parse(lastSuccessAt);
  return !Number.isFinite(lastSuccessMs) || now - lastSuccessMs > JANITOR_STALE_AFTER_HOURS * 60 * 60 * 1000;
}
