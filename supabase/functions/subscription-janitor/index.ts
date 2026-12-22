/**
 * Expire subscriptions after grace_period_end; move overdue MoMo renewals into grace.
 * ENABLE_AUTO_DOWNGRADE=true required (default off for rollout week 1).
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { findVerifiedTrialStackPayment, type SubscriptionPaymentEvidence } from "../_shared/subscriptionPaymentEvidence.ts";
import { resolveContractedPrice } from "../_shared/contractedPrice.ts";

const CANDIDATE_LIMIT = 1000;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-internal-service-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type AdminClient = ReturnType<typeof createClient>;
type RuntimeDependencies = {
  env: (name: string) => string | undefined;
  createAdmin: (url: string, key: string) => AdminClient;
  now?: () => Date;
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function unauthorized(): Response {
  return jsonResponse({ error: "Unauthorized" }, 401);
}

function hasInternalAuth(req: Request, env: RuntimeDependencies["env"]): boolean {
  const token = (req.headers.get("x-internal-service-token") ?? "").trim();
  if (!token) return false;

  const cronSecret = (env("CRON_SECRET") ?? "").trim();
  const serviceRoleKey = (env("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();
  return cronSecret !== "" ? token === cronSecret : token === serviceRoleKey;
}

function graceEndIso(graceDays: number, now: Date): string {
  return new Date(now.getTime() + graceDays * 86400000).toISOString();
}

export function createSubscriptionJanitorHandler(deps: RuntimeDependencies) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") {
      return new Response("ok", { headers: corsHeaders });
    }

    if (!hasInternalAuth(req, deps.env)) return unauthorized();

    if (req.method !== "POST") {
      return jsonResponse({ error: "Method not allowed" }, 405);
    }

    const enabled = deps.env("ENABLE_AUTO_DOWNGRADE") === "true";
    const supabaseUrl = deps.env("SUPABASE_URL");
    const serviceRoleKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    const params = new URL(req.url).searchParams;
    const requestedMode = params.get("mode");
    const reportOnlyParam = params.get("report_only");
    const mode = requestedMode ?? "report_only";

    if (params.getAll("mode").length > 1 || params.getAll("report_only").length > 1) {
      return jsonResponse({ error: "Duplicate request mode parameter" }, 400);
    }
    if (mode !== "report_only" && mode !== "apply") {
      return jsonResponse({ error: "Invalid mode" }, 400);
    }
    if (reportOnlyParam !== null && reportOnlyParam !== "true" && reportOnlyParam !== "false") {
      return jsonResponse({ error: "Invalid report_only value" }, 400);
    }
    if (
      (mode === "report_only" && reportOnlyParam === "false") ||
      (mode === "apply" && reportOnlyParam === "true")
    ) {
      return jsonResponse({ error: "Conflicting request mode" }, 400);
    }

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Server misconfigured" }, 503);
    }

    let markRunFailed: (() => Promise<boolean>) | null = null;
    try {
      const admin = deps.createAdmin(supabaseUrl, serviceRoleKey);
      const nowDate = deps.now?.() ?? new Date();
      const now = nowDate.toISOString();
      const counts = {
        cadence_candidate_count: 0,
        cancellation_candidate_count: 0,
        momo_grace_candidate_count: 0,
        grace_expiry_candidate_count: 0,
        cadence_updated_count: 0,
        cancellation_applied_count: 0,
        momo_grace_started_count: 0,
        grace_expired_count: 0,
        trial_expiry_candidate_count: 0,
        trial_expired_count: 0,
        trial_stacked_activated_count: 0,
        trial_payment_review_count: 0,
      };
      const failureCounts = { cadence: 0, cancellation: 0, momo_grace: 0, grace_expiry: 0, trial_expiry: 0 };
      let resultsTruncated = false;
      const { data: run, error: runInsertError } = await admin
        .from("subscription_janitor_runs")
        .insert({ mode, status: "running", started_at: now })
        .select("id")
        .single();

      if (runInsertError || !run?.id) {
        console.error("[subscription-janitor] heartbeat insert failed");
        return jsonResponse({ error: "Janitor run failed" }, 500);
      }
      const runId = run.id;
      const finishRun = async (status: "succeeded" | "incomplete" | "failed" | "skipped") => {
        const { error } = await admin
          .from("subscription_janitor_runs")
          .update({
            ...counts,
            cadence_failure_count: failureCounts.cadence,
            cancellation_failure_count: failureCounts.cancellation,
            momo_grace_failure_count: failureCounts.momo_grace,
            grace_expiry_failure_count: failureCounts.grace_expiry,
            trial_expiry_failure_count: failureCounts.trial_expiry,
            results_truncated: resultsTruncated,
            status,
            finished_at: new Date().toISOString(),
          })
          .eq("id", runId);
        if (error) console.error("[subscription-janitor] heartbeat update failed");
        return !error;
      };
      markRunFailed = () => finishRun("failed");

      if (mode === "apply" && !enabled) {
        if (!(await finishRun("skipped"))) {
          return jsonResponse({ error: "Janitor run failed" }, 500);
        }
        return jsonResponse({
          ok: true,
          skipped: true,
          reason: "ENABLE_AUTO_DOWNGRADE is not true",
        });
      }

      const { data: momoOverdue, error: momoErr } = await admin
        .from("subscriptions")
        .select("user_id, plan, grace_period_days, next_billing_date")
        .eq("status", "active")
        .eq("payment_preference", "momo")
        .eq("cancel_at_period_end", false)
        .neq("plan", "free")
        .not("next_billing_date", "is", null)
        .lt("next_billing_date", now)
        .limit(CANDIDATE_LIMIT);

      if (momoErr) {
        failureCounts.momo_grace++;
        if (!(await finishRun("failed"))) {
          return jsonResponse({ error: "Janitor run failed" }, 500);
        }
        return jsonResponse({ error: "Janitor run failed" }, 500);
      }

      const { data: cadenceDue, error: cadErr } = await admin
        .from("subscriptions")
        .select("user_id, pending_billing_cycle, current_period_end")
        .eq("status", "active")
        .eq("payment_preference", "momo")
        .is("paystack_subscription_code", null)
        .eq("cancel_at_period_end", false)
        .neq("plan", "free")
        .not("pending_billing_cycle", "is", null)
        .not("current_period_end", "is", null)
        .lt("current_period_end", now)
        .limit(CANDIDATE_LIMIT);

      const { data: cancellationsDue, error: cancellationErr } = await admin
        .from("subscriptions")
        .select("user_id, plan, pending_tier, pending_tier_start_date, current_period_end, updated_at")
        .eq("status", "active")
        .neq("plan", "free")
        .eq("cancel_at_period_end", true)
        .eq("pending_tier", "free")
        .not("pending_tier_start_date", "is", null)
        .not("current_period_end", "is", null)
        .lt("pending_tier_start_date", now)
        .lt("current_period_end", now)
        .limit(CANDIDATE_LIMIT);
      if (cancellationErr) {
        failureCounts.cancellation++;
        if (!(await finishRun("failed"))) return jsonResponse({ error: "Janitor run failed" }, 500);
        return jsonResponse({ error: "Janitor run failed" }, 500);
      }

      if (cadErr) {
        failureCounts.cadence++;
        if (!(await finishRun("failed"))) {
          return jsonResponse({ error: "Janitor run failed" }, 500);
        }
        return jsonResponse({ error: "Janitor run failed" }, 500);
      }

      const { data: due, error: selErr } = await admin
        .from("subscriptions")
        .select("user_id, plan, grace_period_end")
        .eq("status", "grace_period")
        .not("grace_period_end", "is", null)
        .lt("grace_period_end", now)
        .limit(CANDIDATE_LIMIT);

      const { data: expiredTrials, error: trialErr } = await admin
        .from("subscriptions")
        .select("user_id, plan, trial_ends_at, pending_tier, current_period_start, current_period_end, billing_cycle, payment_preference")
        .eq("status", "trial")
        .lt("trial_ends_at", now)
        .limit(CANDIDATE_LIMIT);

      let paymentEvidenceByUser = new Map<string, SubscriptionPaymentEvidence[]>();
      if (expiredTrials?.length) {
        const trialUserIds = [...new Set(expiredTrials.map((row) => row.user_id))];
        const { data: paymentEvents, error: paymentEventsError } = await admin
          .from("subscription_paid_periods")
          .select("user_id,plan_key,billing_cycle,period_start,period_end")
          .in("user_id", trialUserIds)
          .limit(Math.min(CANDIDATE_LIMIT * 20, 20_000));
        if (paymentEventsError) {
          failureCounts.trial_expiry++;
          if (!(await finishRun("failed"))) return jsonResponse({ error: "Janitor run failed" }, 500);
          return jsonResponse({ error: "Janitor run failed" }, 500);
        }
        paymentEvidenceByUser = new Map();
        for (const event of paymentEvents ?? []) {
          const list = paymentEvidenceByUser.get(event.user_id) ?? [];
          list.push({
            plan_key: event.plan_key,
            billing_cycle: event.billing_cycle,
            period_start: event.period_start,
            period_end: event.period_end,
          });
          paymentEvidenceByUser.set(event.user_id, list);
        }
      }

      if (trialErr) {
        failureCounts.trial_expiry++;
        if (!(await finishRun("failed"))) {
          return jsonResponse({ error: "Janitor run failed" }, 500);
        }
        return jsonResponse({ error: "Janitor run failed" }, 500);
      }

      if (selErr) {
        failureCounts.grace_expiry++;
        if (!(await finishRun("failed"))) {
          return jsonResponse({ error: "Janitor run failed" }, 500);
        }
        return jsonResponse({ error: "Janitor run failed" }, 500);
      }

      counts.cadence_candidate_count = cadenceDue?.length ?? 0;
      counts.cancellation_candidate_count = cancellationsDue?.length ?? 0;
      counts.momo_grace_candidate_count = momoOverdue?.length ?? 0;
      counts.grace_expiry_candidate_count = due?.length ?? 0;
      counts.trial_expiry_candidate_count = expiredTrials?.length ?? 0;

      const truncated = {
        cadence: (cadenceDue?.length ?? 0) >= CANDIDATE_LIMIT,
        cancellation: (cancellationsDue?.length ?? 0) >= CANDIDATE_LIMIT,
        momo_grace: (momoOverdue?.length ?? 0) >= CANDIDATE_LIMIT,
        grace_expiry: (due?.length ?? 0) >= CANDIDATE_LIMIT,
        trial_expiry: (expiredTrials?.length ?? 0) >= CANDIDATE_LIMIT,
      };
      resultsTruncated = Object.values(truncated).some(Boolean);

      if (mode === "report_only") {
        if (!(await finishRun("succeeded"))) {
          return jsonResponse({ error: "Janitor run failed" }, 500);
        }
        return jsonResponse({
          ok: true,
          report_only: true,
          candidate_limit: CANDIDATE_LIMIT,
          results_truncated: resultsTruncated,
          truncated,
          cadence_period_end_candidates: cadenceDue?.length ?? 0,
          cadence_candidates: cadenceDue ?? [],
          cancellation_candidates: cancellationsDue ?? [],
          momo_grace_candidates: momoOverdue?.length ?? 0,
          momo_grace: momoOverdue ?? [],
          grace_expire_candidates: due?.length ?? 0,
          grace_expire: due ?? [],
          trial_expiry_candidates: expiredTrials?.length ?? 0,
          trials_to_expire: expiredTrials ?? [],
        });
      }

      let cadenceApplied = 0;
      for (const row of cadenceDue ?? []) {
        const nextCycle = row.pending_billing_cycle;
        if (!nextCycle) continue;
        const { data: currentSubscriptionRow, error: cadenceReadError } = await admin.from("subscriptions")
          .select("plan,updated_at").eq("user_id", row.user_id).maybeSingle();
        const currentSubscription = currentSubscriptionRow as { plan: string; updated_at: string } | null;
        if (cadenceReadError || !currentSubscription) {
          failureCounts.cadence++;
          continue;
        }
        const targetPlanKey = `${currentSubscription.plan}_${nextCycle}`;
        const pendingContract = await resolveContractedPrice(admin, { userId: row.user_id, planKey: targetPlanKey });
        // Historical pending cadence rows may lack a user-confirmed target price.
        // Leave them pending for the renewal checkout to quote and reconfirm.
        const { data: scheduledContractData, error: contractReadError } = await admin.from("subscription_contract_prices")
          .select("pending_plan_key, pending_effective_at").eq("user_id", row.user_id).maybeSingle();
        const scheduledContractRow = scheduledContractData as { pending_plan_key: string | null; pending_effective_at: string | null } | null;
        if (contractReadError) {
          failureCounts.cadence++;
          continue;
        }
        if (!pendingContract || pendingContract.source !== "scheduled_contract" ||
          scheduledContractRow?.pending_plan_key !== targetPlanKey ||
          !scheduledContractRow.pending_effective_at ||
          Date.parse(String(scheduledContractRow.pending_effective_at)) !== Date.parse(String(row.current_period_end))) continue;
        const { data: updatedCadence, error: cUp } = await admin
          .from("subscriptions")
          .update({ billing_cycle: nextCycle, pending_billing_cycle: null, updated_at: now })
          .eq("user_id", row.user_id)
          .eq("plan", currentSubscription.plan)
          .eq("updated_at", currentSubscription.updated_at)
          .eq("status", "active")
          .eq("payment_preference", "momo")
          .is("paystack_subscription_code", null)
          .eq("pending_billing_cycle", nextCycle)
          .eq("current_period_end", row.current_period_end)
          .select("user_id");

        if (cUp) {
          console.error("[subscription-janitor] update failed", { stage: "cadence" });
          failureCounts.cadence++;
          continue;
        }
        if (updatedCadence?.length) {
          cadenceApplied++;
          counts.cadence_updated_count++;
        }
      }

      for (const row of cancellationsDue ?? []) {
        const { data: updatedCancel, error: cancelError } = await admin
          .from("subscriptions")
          .update({
            plan: "free",
            status: "expired",
            cancel_at_period_end: false,
            pending_tier: null,
            pending_tier_start_date: null,
            next_billing_date: null,
            grace_period_end: null,
            last_payment_failed_at: null,
            updated_at: now,
          })
          .eq("user_id", row.user_id)
          .eq("status", "active")
          .eq("plan", row.plan)
          .eq("cancel_at_period_end", true)
          .eq("pending_tier", "free")
          .eq("pending_tier_start_date", row.pending_tier_start_date)
          .eq("updated_at", row.updated_at)
          .lt("pending_tier_start_date", now)
          .lt("current_period_end", now)
          .select("user_id");
        if (cancelError) {
          console.error("[subscription-janitor] update failed", { stage: "cancellation" });
          failureCounts.cancellation++;
          continue;
        }
        if (updatedCancel?.length) counts.cancellation_applied_count++;
      }

      let momoGraceStarted = 0;
      for (const row of momoOverdue ?? []) {
        const graceDays = row.grace_period_days ?? 5;
        const { data: updatedGrace, error: upErr } = await admin
          .from("subscriptions")
          .update({
            status: "grace_period",
            last_payment_failed_at: now,
            grace_period_end: graceEndIso(graceDays, nowDate),
            updated_at: now,
          })
          .eq("user_id", row.user_id)
          .eq("status", "active")
          .eq("payment_preference", "momo")
          .neq("plan", "free")
          .eq("next_billing_date", row.next_billing_date)
          .select("user_id");

        if (upErr) {
          console.error("[subscription-janitor] update failed", { stage: "momo_grace" });
          failureCounts.momo_grace++;
          continue;
        }
        if (updatedGrace?.length) {
          momoGraceStarted++;
          counts.momo_grace_started_count++;
        }
      }

      let downgraded = 0;
      for (const row of due ?? []) {
        const { data: updatedExpired, error: upErr } = await admin
          .from("subscriptions")
          .update({
            plan: "free",
            status: "expired",
            grace_period_end: null,
            last_payment_failed_at: null,
            next_billing_date: null,
            cancel_at_period_end: false,
            pending_tier: null,
            pending_tier_start_date: null,
            cancelled_at: null,
            updated_at: now,
          })
          .eq("user_id", row.user_id)
          .eq("status", "grace_period")
          .eq("grace_period_end", row.grace_period_end)
          .select("user_id");

        if (upErr) {
          console.error("[subscription-janitor] update failed", { stage: "grace_expiry" });
          failureCounts.grace_expiry++;
          continue;
        }
        if (updatedExpired?.length) {
          downgraded++;
          counts.grace_expired_count++;
        }
      }

      let trialsExpired = 0;
      let stackedTrialsActivated = 0;
      for (const row of expiredTrials ?? []) {
        const paidPeriodEvidence = findVerifiedTrialStackPayment({
          pendingTier: row.pending_tier,
          billingCycle: row.billing_cycle,
          trialEndsAt: row.trial_ends_at,
          payments: paymentEvidenceByUser.get(row.user_id) ?? [],
        });
        const paidStackIsValid =
          (row.pending_tier === "budget" || row.pending_tier === "sme") &&
          (row.payment_preference === "card" || row.payment_preference === "momo") &&
          (row.billing_cycle === "monthly" || row.billing_cycle === "quarterly" || row.billing_cycle === "yearly") &&
          !!paidPeriodEvidence;
        const needsPaymentReview =
          (row.pending_tier === "budget" || row.pending_tier === "sme") && !paidStackIsValid;
        if (needsPaymentReview) {
          const { error: reviewError } = await admin.from("subscription_trial_payment_reviews").upsert({
            user_id: row.user_id,
            trial_ends_at: row.trial_ends_at,
            pending_tier: row.pending_tier,
            billing_cycle: row.billing_cycle === "quarterly" || row.billing_cycle === "monthly" || row.billing_cycle === "yearly"
              ? row.billing_cycle
              : null,
            reason: "missing_or_non_contiguous_payment_evidence",
            status: "open",
            updated_at: now,
            resolved_at: null,
          }, { onConflict: "user_id" });
          if (reviewError) {
            console.error("[subscription-janitor] review queue write failed");
            failureCounts.trial_expiry++;
            continue;
          }
        }
        const effectivePaidPeriodEnd = paidStackIsValid ? paidPeriodEvidence!.period_end : null;
        let trialUpdate = admin
          .from("subscriptions")
          .update(paidStackIsValid
            ? {
              plan: row.pending_tier,
              status: "active",
              current_period_start: paidPeriodEvidence!.period_start,
              current_period_end: effectivePaidPeriodEnd,
              pending_tier: null,
              pending_tier_start_date: null,
              trial_ends_at: null,
              next_billing_date: effectivePaidPeriodEnd,
              cancel_at_period_end: false,
              updated_at: now,
            }
            : (row.pending_tier === "budget" || row.pending_tier === "sme")
            ? {
              status: "pending_payment",
              updated_at: now,
            }
            : {
              plan: "free",
              status: "expired",
              pending_tier: null,
              pending_tier_start_date: null,
              next_billing_date: null,
              cancel_at_period_end: false,
              updated_at: now,
            })
          .eq("user_id", row.user_id)
          .eq("status", "trial")
          .eq("trial_ends_at", row.trial_ends_at);
        trialUpdate = row.pending_tier === null
          ? trialUpdate.is("pending_tier", null)
          : trialUpdate.eq("pending_tier", row.pending_tier);
        trialUpdate = row.current_period_end === null
          ? trialUpdate.is("current_period_end", null)
          : trialUpdate.eq("current_period_end", row.current_period_end);
        trialUpdate = row.current_period_start === null
          ? trialUpdate.is("current_period_start", null)
          : trialUpdate.eq("current_period_start", row.current_period_start);
        trialUpdate = row.payment_preference === null
          ? trialUpdate.is("payment_preference", null)
          : trialUpdate.eq("payment_preference", row.payment_preference);
        const { data: updatedTrial, error: trialUpdateError } = await trialUpdate
          .lt("trial_ends_at", now)
          .select("user_id");
        if (trialUpdateError) {
          console.error("[subscription-janitor] update failed", { stage: "trial_expiry" });
          failureCounts.trial_expiry++;
          continue;
            }
        if (updatedTrial?.length) {
          if (paidStackIsValid) {
            stackedTrialsActivated++;
            counts.trial_stacked_activated_count++;
          } else if (row.pending_tier === "budget" || row.pending_tier === "sme") {
            counts.trial_payment_review_count++;
          } else {
            trialsExpired++;
            counts.trial_expired_count++;
          }
        }
      }

      const responseBody = {
        cadence_period_end_candidates: cadenceDue?.length ?? 0,
        cadence_applied: cadenceApplied,
        cancellation_candidates: cancellationsDue?.length ?? 0,
        cancellation_applied: counts.cancellation_applied_count,
        momo_grace_candidates: momoOverdue?.length ?? 0,
        momo_grace_started: momoGraceStarted,
        grace_expire_candidates: due?.length ?? 0,
        downgraded,
        trial_expiry_candidates: expiredTrials?.length ?? 0,
        trials_expired: trialsExpired,
        stacked_trials_activated: stackedTrialsActivated,
        trial_payment_reviews: counts.trial_payment_review_count,
        candidate_limit: CANDIDATE_LIMIT,
        results_truncated: resultsTruncated,
        truncated,
      };
      if (Object.values(failureCounts).some((count) => count > 0)) {
        if (!(await finishRun("incomplete"))) {
          return jsonResponse({ error: "Janitor run failed" }, 500);
        }
        return jsonResponse({
          ok: false,
          error: "Janitor run incomplete",
          failure_counts: failureCounts,
          ...responseBody,
        }, 500);
      }

      if (!(await finishRun("succeeded"))) {
        return jsonResponse({ error: "Janitor run failed" }, 500);
      }
      return jsonResponse({
        ok: true,
        ...responseBody,
      });
    } catch (err) {
      try {
        await markRunFailed?.();
      } catch {
        console.error("[subscription-janitor] heartbeat failure update failed");
      }
      console.error("[subscription-janitor] run failed");
      return jsonResponse({ error: "Janitor run failed" }, 500);
    }
  };
}

if (import.meta.main) {
  Deno.serve(createSubscriptionJanitorHandler({
    env: (name) => Deno.env.get(name),
    createAdmin: (url, key) => createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    }),
  }));
}
