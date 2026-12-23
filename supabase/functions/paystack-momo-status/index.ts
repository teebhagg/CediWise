/**
 * Poll Paystack transaction status by reference (MoMo async approval).
 * Auth: Bearer JWT — must match momo_charge_attempts row for reference.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { PLAN_KEY_TO_TIER, PLAN_MOMO_CHARGE } from "../_shared/plans.ts";
import {
  isTrialStacking,
  isPaystackPlanChargeValid,
  resolveSuccessfulChargeTransition,
  subscriptionChargeSnapshot,
  standardChargePeriod,
  standardChargeStatePatch,
} from "../_shared/subscriptionTransitions.ts";
import { planKeyToCadence } from "../_shared/proration.ts";
import { appliedChargeBelongsToUser, checkoutIntentBelongsToUser, signWebhookPayload, verifiedCheckoutMatchesIntent, verifiedPaymentOutcome } from "../_shared/checkoutRecovery.ts";
import { verifiedMomoAttemptAmount } from "../_shared/verifiedMomoAmount.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");

    if (!supabaseUrl || !anonKey || !serviceRoleKey || !paystackSecretKey) {
      return new Response(JSON.stringify({ error: "Server misconfigured" }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authHeader = req.headers.get("authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: userData, error: authError } = await authClient.auth.getUser(
      token
    );
    if (authError || !userData?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = userData.user.id;
    const body = await req.json().catch(() => ({}));
    const reference = body?.reference as string;
    if (!reference?.length) {
      return new Response(JSON.stringify({ error: "reference required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: attempt } = await admin
      .from("momo_charge_attempts")
      .select("user_id, plan_key, paystack_reference, idempotency_key, amount_pesewas")
      .eq("user_id", userId)
      .eq("paystack_reference", reference)
      .maybeSingle();

    if (attempt) {
      const { data: applied, error: appliedError } = await admin
        .from("paystack_applied_charges")
        .select("reference, user_id")
        .eq("reference", reference)
        .eq("user_id", userId)
        .maybeSingle();
      if (appliedError) throw new Error(`Applied charge lookup failed: ${appliedError.message}`);
      if (appliedChargeBelongsToUser(applied, reference, userId)) {
        const { error: repairError } = await admin.from("momo_charge_attempts")
          .update({ status: "success", error_message: null, updated_at: new Date().toISOString() })
          .eq("user_id", userId)
          .eq("paystack_reference", reference);
        if (repairError) throw new Error(`Applied attempt repair failed: ${repairError.message}`);
        return new Response(JSON.stringify({ outcome: "success", reference, paystack_status: "success" }), {
          status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    if (!attempt) {
      const { data: intent, error: intentError } = await admin
        .from("paystack_checkout_intents")
        .select("reference, user_id, amount_pesewas, currency, created_at, expires_at, consumed_at, released_at")
        .eq("reference", reference)
        .eq("user_id", userId)
        .maybeSingle();
      if (intentError) throw new Error(`Checkout intent lookup failed: ${intentError.message}`);
      if (!intent || !checkoutIntentBelongsToUser(intent, userId)) {
        return new Response(JSON.stringify({ error: "Reference not found" }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const { data: previouslyApplied, error: appliedLookupError } = await admin
        .from("paystack_applied_charges")
        .select("reference, user_id")
        .eq("reference", reference)
        .eq("user_id", userId)
        .maybeSingle();
      if (appliedLookupError) throw new Error(`Applied charge lookup failed: ${appliedLookupError.message}`);
      if (appliedChargeBelongsToUser(previouslyApplied, reference, userId)) {
        return new Response(JSON.stringify({ outcome: "success", reference, paystack_status: "success" }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      let verifyRes: Response;
      let verifyData: Record<string, unknown>;
      try {
        verifyRes = await fetch(
          `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
          { headers: { Authorization: `Bearer ${paystackSecretKey}` }, signal: AbortSignal.timeout(10_000) },
        );
        verifyData = await verifyRes.json() as Record<string, unknown>;
      } catch {
        return new Response(JSON.stringify({ outcome: "pending", reference, retryable: true }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const verified = verifyData?.data && typeof verifyData.data === "object"
        ? verifyData.data as Record<string, unknown>
        : null;
      if (!verifyRes.ok || verifyData.status !== true || !verified) {
        return new Response(JSON.stringify({ outcome: "pending", reference, retryable: true }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const checkoutOutcome = verifiedPaymentOutcome(verified.status);
      if (checkoutOutcome !== "success") {
        return new Response(JSON.stringify({ outcome: checkoutOutcome, reference, paystack_status: verified.status }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const createdAt = String(verified.created_at ?? verified.transaction_date ?? "");
      const amount = typeof verified.amount === "number" ? verified.amount
        : typeof verified.amount === "string" && /^\d+$/.test(verified.amount) ? Number(verified.amount) : NaN;
      const evidenceValid = verifiedCheckoutMatchesIntent({
        intentReference: String(intent.reference),
        verifiedReference: String(verified.reference ?? ""),
        expectedAmountPesewas: Number(intent.amount_pesewas),
        verifiedAmountPesewas: amount,
        intentCurrency: String(intent.currency),
        verifiedCurrency: String(verified.currency ?? ""),
        intentCreatedAt: String(intent.created_at),
        intentExpiresAt: String(intent.expires_at),
        transactionCreatedAt: createdAt,
        consumedAt: intent.consumed_at ? String(intent.consumed_at) : null,
        releasedAt: intent.released_at ? String(intent.released_at) : null,
      });
      if (!evidenceValid && !intent.released_at) {
        const { data: racedApplication, error: racedApplicationError } = await admin
          .from("paystack_applied_charges")
          .select("reference, user_id")
          .eq("reference", reference)
          .eq("user_id", userId)
          .maybeSingle();
        if (racedApplicationError) throw new Error(`Applied charge lookup failed: ${racedApplicationError.message}`);
        if (appliedChargeBelongsToUser(racedApplication, reference, userId)) {
          return new Response(JSON.stringify({ outcome: "success", reference, paystack_status: "success" }), {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ error: "Verified transaction does not match checkout" }), {
          status: 409,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (String(verified.reference ?? "") !== reference) {
        return new Response(JSON.stringify({ error: "Verified transaction does not match checkout" }), {
          status: 409,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Reuse the webhook's atomic subscription application using provider-verified data.
      const webhookBody = JSON.stringify({ event: "charge.success", data: verified });
      const webhookSecret = Deno.env.get("PAYSTACK_WEBHOOK_SECRET") || paystackSecretKey;
      const webhookResponse = await fetch(`${supabaseUrl.replace(/\/$/, "")}/functions/v1/paystack-webhook`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "paystack-signature": await signWebhookPayload(webhookBody, webhookSecret),
          apikey: serviceRoleKey,
          authorization: `Bearer ${serviceRoleKey}`,
        },
        body: webhookBody,
        signal: AbortSignal.timeout(10_000),
      });
      if (!webhookResponse.ok) {
        return new Response(JSON.stringify({ outcome: "pending", reference, retryable: true }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const { data: applied, error: appliedError } = await admin
        .from("paystack_applied_charges")
        .select("reference, user_id")
        .eq("reference", reference)
        .eq("user_id", userId)
        .maybeSingle();
      if (appliedError) throw new Error(`Applied charge lookup failed: ${appliedError.message}`);
      if (!appliedChargeBelongsToUser(applied, reference, userId)) {
        const { data: reconciliation, error: reconciliationError } = await admin
          .from("paystack_charge_reconciliation")
          .select("status")
          .eq("reference", reference)
          .eq("user_id", userId)
          .maybeSingle();
        if (reconciliationError) throw new Error(`Charge reconciliation lookup failed: ${reconciliationError.message}`);
        if (reconciliation) {
          return new Response(JSON.stringify({
            outcome: "reconciliation_required",
            reference,
            retryable: false,
          }), {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ outcome: "pending", reference, retryable: true }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ outcome: "success", reference, paystack_status: "success", paid_at: verified.paid_at }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const verifyRes = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: { Authorization: `Bearer ${paystackSecretKey}` },
      }
    );
    const verifyData = await verifyRes.json();
    const data = verifyData.data;
    const gatewayStatus = data?.status as string | undefined;

    if (!verifyRes.ok || verifyData?.status !== true || !data) {
      return new Response(JSON.stringify({ error: "Could not verify transaction" }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let outcome: "pending" | "success" | "failed" = "pending";
    if (gatewayStatus === "success") outcome = "success";
    else if (gatewayStatus === "failed" || gatewayStatus === "abandoned") {
      outcome = "failed";
    }

    if (outcome === "failed") {
      await admin
        .from("momo_charge_attempts")
        .update({
          status: outcome,
          paystack_response: verifyData,
          updated_at: new Date().toISOString(),
          error_message: outcome === "failed"
            ? (data?.gateway_response as string) || "failed"
            : null,
        })
        .eq("paystack_reference", reference)
        .eq("user_id", userId)
        .neq("status", "success");
      const { error: releaseError } = await admin.rpc("release_subscription_checkout", {
        p_user_id: userId,
        p_reference: attempt.idempotency_key,
      });
      if (releaseError) console.warn("[paystack-momo-status] failed attempt reservation release failed");
    }

    if (outcome === "success") {
      const planKey = attempt.plan_key as string;
      const tier = PLAN_KEY_TO_TIER[planKey];
      const plan = PLAN_MOMO_CHARGE[planKey];
      const verifiedReference = data.reference as string | undefined;
      const verifiedCurrency = String(data.currency ?? "").toUpperCase();
      const rawAmount = data.amount;
      const paidPesewas = typeof rawAmount === "number"
        ? Number.isSafeInteger(rawAmount) ? rawAmount : 0
        : typeof rawAmount === "string" && /^\d+$/.test(rawAmount)
        ? Number(rawAmount)
        : 0;
      if (!tier || !plan || verifiedReference !== reference || !Number.isSafeInteger(paidPesewas) ||
        paidPesewas <= 0 || verifiedCurrency !== "GHS") {
        return new Response(JSON.stringify({ error: "Verified transaction does not match charge" }), {
          status: 409,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Legacy attempts may predate amount snapshots. Bind only the exact
      // successful Paystack verification amount; never infer it from the catalog.
      const verifiedAttemptAmount = verifiedMomoAttemptAmount(attempt.amount_pesewas, paidPesewas, verifiedCurrency);
      let expectedPesewas = attempt.amount_pesewas;
      if (attempt.amount_pesewas == null && verifiedAttemptAmount !== null) {
        const { error: bindError } = await admin.from("momo_charge_attempts")
          .update({ amount_pesewas: verifiedAttemptAmount, updated_at: new Date().toISOString() })
          .eq("user_id", userId).eq("paystack_reference", reference).is("amount_pesewas", null);
        if (bindError) throw new Error(`Legacy MoMo amount binding failed: ${bindError.message}`);
        const { data: boundAttempt, error: boundError } = await admin.from("momo_charge_attempts")
          .select("amount_pesewas").eq("user_id", userId).eq("paystack_reference", reference).maybeSingle();
        if (boundError) throw new Error(`Legacy MoMo amount verification failed: ${boundError.message}`);
        expectedPesewas = boundAttempt?.amount_pesewas === verifiedAttemptAmount ? verifiedAttemptAmount : null;
      }

      if (
        !Number.isSafeInteger(expectedPesewas) ||
        (expectedPesewas as number) <= 0 ||
        paidPesewas !== expectedPesewas
      ) {
        console.warn("[paystack-momo-status] verified transaction mismatch", {
          reference,
          hasKnownPlan: !!plan,
          referenceMatches: verifiedReference === reference,
          currency: verifiedCurrency,
          amountMatches: paidPesewas === expectedPesewas,
        });
        return new Response(JSON.stringify({ error: "Verified transaction does not match charge" }), {
          status: 409,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: sub, error: subError } = await admin
        .from("subscriptions")
        .select(
          "plan, status, updated_at, trial_ends_at, cancel_at_period_end, billing_cycle, pending_billing_cycle, current_period_start, current_period_end, grace_period_end, paystack_subscription_code, paystack_plan_code, paystack_customer_id"
        )
        .eq("user_id", userId)
        .maybeSingle();
      if (subError) throw new Error(`Subscription lookup failed: ${subError.message}`);

      const now = new Date();
      const stacksOnTrial = isTrialStacking(sub?.status, sub?.trial_ends_at, now);
      const successTransition = resolveSuccessfulChargeTransition({
        purchasedTier: tier,
        currentPlan: sub?.plan,
        trialEndsAt: sub?.trial_ends_at,
        trialIsActive: stacksOnTrial,
      });
      const cadence = planKeyToCadence(planKey);
      const paymentTimeRaw = [data.paid_at, data.transaction_date, data.created_at]
        .find((value) => typeof value === "string" && !Number.isNaN(Date.parse(value)));
      const paymentTime = typeof paymentTimeRaw === "string" ? new Date(paymentTimeRaw) : now;
      const trialEndAnchor = stacksOnTrial && sub?.trial_ends_at
        ? new Date(sub.trial_ends_at)
        : null;
      const periodCalculationTime = trialEndAnchor && trialEndAnchor > paymentTime
        ? trialEndAnchor
        : paymentTime;
      const period = standardChargePeriod(periodCalculationTime, cadence, {
        currentPeriodEnd: sub?.current_period_end,
        status: sub?.status,
        gracePeriodEnd: sub?.grace_period_end,
      });
      const pendingBillingCycle = sub?.pending_billing_cycle === cadence
        ? null
        : (sub?.pending_billing_cycle ?? null);
      const metadata = data.metadata && typeof data.metadata === "object"
        ? data.metadata as Record<string, unknown>
        : {};
      const momoPhone = (metadata.momo_phone as string) || null;
      const momoProvider = (metadata.momo_provider as string) || null;
      const verifiedSubCode = data.subscription?.subscription_code as string | undefined;
      const verifiedPlanCode = data.plan?.plan_code as string | undefined;
      const verifiedCustomerCode = data.customer?.customer_code as string | undefined;
      const updatedAt = now.toISOString();
      const statePatch = standardChargeStatePatch({
        plan: successTransition.plan,
        status: successTransition.status,
        pendingTier: successTransition.pending_tier,
        pendingTierStartDate: successTransition.pending_tier_start_date,
        trialEndsAt: successTransition.trial_ends_at,
        periodStart: period.startIso,
        periodEnd: period.endIso,
        billingCycle: cadence,
        pendingBillingCycle,
        cancelAtPeriodEnd: sub?.cancel_at_period_end ?? false,
        updatedAt,
      });
      const { data: applyResult, error: applyError } = await admin.rpc(
        "apply_paystack_subscription_charge",
        {
          p_reference: reference,
          p_user_id: userId,
          p_subscription_patch: {
            ...statePatch,
            paystack_customer_id: verifiedCustomerCode ?? sub?.paystack_customer_id ?? null,
            paystack_subscription_code: verifiedSubCode ?? sub?.paystack_subscription_code ?? null,
            paystack_plan_code: verifiedPlanCode ?? sub?.paystack_plan_code ?? null,
            payment_preference: "momo",
            momo_phone: momoPhone,
            momo_provider: momoProvider && ["mtn", "vod", "tgo"].includes(momoProvider)
              ? momoProvider
              : null,
            paid_period_evidence: {
              plan_key: planKey,
              billing_cycle: cadence,
              period_start: period.startIso,
              period_end: period.endIso,
              amount_pesewas: paidPesewas,
              currency: "GHS",
              source: "momo_status",
            },
            checkout_reservation_reference: attempt.idempotency_key,
          },
          p_expected_snapshot: sub ? subscriptionChargeSnapshot(sub) : null,
        },
      );
      if (applyError) throw new Error(`Subscription apply failed: ${applyError.message}`);
      if (applyResult === "stale") {
        return new Response(JSON.stringify({
          outcome: "pending",
          reference,
          retryable: true,
          error: "Subscription changed; retry payment status",
        }), {
          status: 409,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { error: attemptError } = await admin
        .from("momo_charge_attempts")
        .update({
          status: "success",
          paystack_response: verifyData,
          updated_at: updatedAt,
          error_message: null,
        })
        .eq("paystack_reference", reference)
        .eq("user_id", userId);
      if (attemptError) throw new Error(`MoMo attempt update failed: ${attemptError.message}`);

      console.log("[paystack-momo-status] verified charge applied", {
        reference,
        result: applyResult,
        user: userId.slice(0, 8),
      });
    }

    return new Response(
      JSON.stringify({
        outcome,
        reference,
        paystack_status: gatewayStatus,
        paid_at: data?.paid_at,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[paystack-momo-status]", err);
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Internal error",
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
