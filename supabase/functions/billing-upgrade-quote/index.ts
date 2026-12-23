/**
 * Quote for upgrade / cadence change before Paystack checkout.
 * Auth: Bearer JWT (user). Server-authoritative amounts.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { PLAN_AMOUNT_PESEWAS, PLAN_CARD_INIT, PLAN_KEY_TO_TIER, PLAN_MOMO_CHARGE } from "../_shared/plans.ts";
import { resolveCardCheckoutPlan, resolveRecurringCardPlanForAmount } from "../_shared/cardCheckoutPlan.ts";
import {
  computeProratedTierUpgrade,
  pesewasToCheckoutGhs,
  planKeyToCadence,
  tierRank,
  type BillingCadence,
} from "../_shared/proration.ts";
import { subscriptionChargeSnapshot } from "../_shared/subscriptionTransitions.ts";
import { supportsServerIssuedCheckout } from "../_shared/checkoutProtocol.ts";
import { isCheckoutAbandoned, blockedByLiveCard } from "../_shared/paystackLookups.ts";
import { canReconfirmLegacyMomoCadencePrice, hasContractPriceRecord, hasPaidPeriodRecord, hasPendingContractPriceRecord, hasRetainedPlanIdentity, resolveContractedPrice } from "../_shared/contractedPrice.ts";
import { recoverStaleMomoAttempt } from "../_shared/momoAttemptRecovery.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const QUOTE_TTL_MS = 5 * 60 * 1000;

function fullPricePesewas(planKey: string): number {
  return PLAN_MOMO_CHARGE[planKey]?.amount_pesewas ?? 0;
}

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

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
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

    const { data: userData, error: userErr } = await authClient.auth.getUser(
      token
    );
    if (userErr || !userData?.user?.id) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = userData.user.id;
    const body = await req.json().catch(() => ({}));
    if (!supportsServerIssuedCheckout(body?.checkout_protocol)) {
      return new Response(JSON.stringify({ ok: false, error: "app_update_required" }), {
        status: 426,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const targetPlanKey = String(body?.target_plan_key ?? "").trim();
    if (!targetPlanKey || !PLAN_KEY_TO_TIER[targetPlanKey]) {
      return new Response(
        JSON.stringify({ ok: false, error: "invalid_target_plan_key" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const recoverUnsubmittedMomoAttempt = (ownerId: string) => recoverStaleMomoAttempt(ownerId, {
      async findPending(userId) {
        const { data, error } = await admin.from("momo_charge_attempts")
          .select("idempotency_key,status,request_fingerprint,amount_pesewas,paystack_reference")
          .eq("user_id", userId).eq("status", "pending").limit(1).maybeSingle();
        return { attempt: data, failed: !!error };
      },
      async findFailedWithoutProviderReference(userId) {
        const { data: reservation, error: reservationError } = await admin
          .from("subscription_checkout_reservations")
          .select("reference")
          .eq("user_id", userId).eq("channel", "momo").eq("status", "reserved")
          .maybeSingle();
        if (reservationError) return { attempt: null, failed: true };
        if (!reservation?.reference) return { attempt: null, failed: false };
        const { data, error } = await admin.from("momo_charge_attempts")
          .select("idempotency_key,status,request_fingerprint,amount_pesewas,paystack_reference")
          .eq("user_id", userId).eq("idempotency_key", reservation.reference)
          .eq("status", "failed").is("amount_pesewas", null)
          .is("paystack_reference", null).limit(1).maybeSingle();
        return { attempt: data, failed: !!error };
      },
      async retirePending(userId, attempt) {
        const { data, error } = await admin.from("momo_charge_attempts")
          .update({ status: "failed", error_message: "legacy_pre_submit_attempt_retired", updated_at: new Date().toISOString() })
          .eq("idempotency_key", attempt.idempotency_key).eq("user_id", userId)
          .eq("status", "pending").eq("request_fingerprint", attempt.request_fingerprint)
          .is("amount_pesewas", null).is("paystack_reference", null)
          .select("idempotency_key").maybeSingle();
        return { updated: !!data, failed: !!error };
      },
      async releaseReservation(userId, idempotencyKey) {
        const { error } = await admin.rpc("release_subscription_checkout", {
          p_user_id: userId,
          p_reference: idempotencyKey,
        });
        return { failed: !!error };
      },
    });

    const { data: sub, error: subErr } = await admin
      .from("subscriptions")
      .select(
        "plan, status, updated_at, trial_ends_at, pending_tier, billing_cycle, pending_billing_cycle, current_period_start, current_period_end, next_billing_date, payment_preference, grace_period_end, cancel_at_period_end, paystack_subscription_code"
      )
      .eq("user_id", userId)
      .maybeSingle();

    if (subErr) {
      console.error("[billing-upgrade-quote]", subErr);
      return new Response(JSON.stringify({ ok: false, error: "db_error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const targetTier = PLAN_KEY_TO_TIER[targetPlanKey];
    const targetCadence = planKeyToCadence(targetPlanKey);
    const now = new Date();
    const expiresAt = new Date(Date.now() + QUOTE_TTL_MS).toISOString();

    const currentTier = (sub?.plan ?? "free") as string;
    const currentCadence = (sub?.billing_cycle ?? "monthly") as BillingCadence;
    const issueCheckoutIntent = async (
      amountPesewas: number,
      intentKind: "immediate_full" | "immediate_proration",
      pendingBillingCycleAfter: BillingCadence | undefined = undefined,
      contractPricePesewas: number | undefined = undefined,
      pendingContractPlanKey: string | undefined = undefined,
      pendingContractPricePesewas: number | undefined = undefined,
    ): Promise<string> => {
      // Any new payment on top of a live card subscription is paid for twice.
      const blocked = await blockedByLiveCard(admin, Deno.env.get("PAYSTACK_SECRET_KEY"), userId);
      if (blocked) throw new Error(blocked);
      const { error: retireExpiredError } = await admin.from("paystack_checkout_intents")
        .update({ released_at: now.toISOString() })
        .eq("user_id", userId)
        .is("consumed_at", null)
        .is("released_at", null)
        .lte("expires_at", now.toISOString());
      if (retireExpiredError) throw new Error("Could not reserve checkout");
      const { data: activeIntent, error: activeIntentError } = await admin.from("paystack_checkout_intents")
        .select("reference")
        .eq("user_id", userId)
        .is("consumed_at", null)
        .is("released_at", null)
        .gt("expires_at", now.toISOString())
        .maybeSingle();
      if (activeIntentError) throw new Error("Could not reserve checkout");
      if (activeIntent) {
        // A closed or failed popup leaves its quote behind; release it once Paystack confirms that.
        const staleReference = String(activeIntent.reference);
        const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");
        if (!paystackSecretKey || !await isCheckoutAbandoned(paystackSecretKey, staleReference)) {
          throw new Error("checkout_already_pending");
        }
        const { data: releasedIntent, error: releaseIntentError } = await admin.from("paystack_checkout_intents")
          .update({ released_at: now.toISOString() })
          .eq("reference", staleReference)
          .eq("user_id", userId)
          .is("consumed_at", null)
          .is("released_at", null)
          .select("reference")
          .maybeSingle();
        if (releaseIntentError) throw new Error("Could not reserve checkout");
        if (!releasedIntent) {
          const { data: currentIntent, error: currentIntentError } = await admin.from("paystack_checkout_intents")
            .select("consumed_at,released_at")
            .eq("reference", staleReference).eq("user_id", userId).maybeSingle();
          if (currentIntentError || !currentIntent || currentIntent.consumed_at || !currentIntent.released_at) {
            throw new Error("checkout_already_pending");
          }
        }
        const { error: releaseError } = await admin.rpc("release_subscription_checkout", {
          p_user_id: userId,
          p_reference: staleReference,
        });
        if (releaseError) throw new Error("Could not reserve checkout");
      }
      const momoRecovery = await recoverUnsubmittedMomoAttempt(userId);
      if (momoRecovery.kind === "blocked") throw new Error("checkout_already_pending");
      if (momoRecovery.kind === "changed") throw new Error("checkout_already_pending");
      if (momoRecovery.kind === "error") throw new Error("Could not reserve checkout");
      const reference = `cedi_${crypto.randomUUID()}`;
      const { data: reservation, error: reservationError } = await admin.rpc("reserve_subscription_checkout", {
        p_user_id: userId,
        p_reference: reference,
        p_channel: "card",
        p_plan_key: targetPlanKey,
        p_expires_at: expiresAt,
      });
      if (reservationError) throw new Error("Could not reserve checkout");
      if (reservation !== "reserved") throw new Error(String(reservation));
      const { data: latestSubscription, error: latestSubscriptionError } = await admin.from("subscriptions")
        .select("plan,status,updated_at,trial_ends_at,pending_tier,pending_billing_cycle,billing_cycle,current_period_start,current_period_end,next_billing_date,payment_preference,grace_period_end,cancel_at_period_end,paystack_subscription_code")
        .eq("user_id", userId).maybeSingle();
      const currentSnapshot = sub ? subscriptionChargeSnapshot(sub) : null;
      const latestSnapshot = latestSubscription ? subscriptionChargeSnapshot(latestSubscription) : null;
      if (latestSubscriptionError || JSON.stringify(currentSnapshot) !== JSON.stringify(latestSnapshot)) {
        await admin.rpc("release_subscription_checkout", { p_user_id: userId, p_reference: reference });
        throw new Error("subscription_changed_refresh_quote");
      }
      const { error } = await admin.from("paystack_checkout_intents").insert({
        reference,
        user_id: userId,
        plan_key: targetPlanKey,
        intent_kind: intentKind,
        amount_pesewas: amountPesewas,
        currency: "GHS",
        quoted_period_start: sub?.current_period_start ?? null,
        quoted_period_end: sub?.current_period_end ?? null,
        billing_cycle: sub?.billing_cycle ?? null,
        pending_billing_cycle_after: pendingBillingCycleAfter ?? null,
        contract_price_pesewas: contractPricePesewas ?? null,
        pending_contract_plan_key: pendingContractPlanKey ?? null,
        pending_contract_price_pesewas: pendingContractPricePesewas ?? null,
        subscription_snapshot: sub ? subscriptionChargeSnapshot(sub) : null,
        expires_at: expiresAt,
        released_at: null,
      });
      if (error) {
        await admin.rpc("release_subscription_checkout", { p_user_id: userId, p_reference: reference });
        if (error.code === "23505") throw new Error("checkout_already_pending");
        throw new Error(`Could not persist checkout quote: ${error.message}`);
      }
      return reference;
    };
    const trialEnds = sub?.trial_ends_at ? new Date(sub.trial_ends_at) : null;
    const onTrial =
      sub?.status === "trial" &&
      trialEnds !== null &&
      !isNaN(trialEnds.getTime()) &&
      trialEnds > now;

    const cardCheckout = resolveCardCheckoutPlan({
      paymentMethod: body?.payment_method,
      onTrial,
      subStatus: sub?.status ?? null,
      paymentPreference: sub?.payment_preference ?? null,
      hasProviderSubscription: !!sub?.paystack_subscription_code,
      configuredPlanCode: Deno.env.get(PLAN_CARD_INIT[targetPlanKey].plan_code_env),
    });
    if (!cardCheckout.ok) {
      return new Response(JSON.stringify({ ok: false, error: cardCheckout.error }), {
        status: 409,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const recurringCardPlanForAmount = (amountPesewas: number) => {
      if (body?.payment_method !== "card") return { ok: true as const, planCode: undefined };
      return resolveRecurringCardPlanForAmount({
        planCode: cardCheckout.planCode,
        quotedAmountPesewas: amountPesewas,
        configuredAmountPesewas: fullPricePesewas(targetPlanKey),
      });
    };
    const cardPriceMismatchResponse = () => new Response(JSON.stringify({
      ok: false,
      error: "card_renewal_price_mismatch",
    }), { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    if (onTrial) {
      if (sub.pending_tier === "budget" || sub.pending_tier === "sme") {
        return new Response(JSON.stringify({ ok: false, error: "trial_payment_already_scheduled" }), {
          status: 409,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const pesewas = fullPricePesewas(targetPlanKey);
      if (!pesewas) {
        return new Response(JSON.stringify({ ok: false, error: "invalid_plan" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const checkoutReference = await issueCheckoutIntent(pesewas, "immediate_full");
      return new Response(
        JSON.stringify({
          ok: true,
          kind: "immediate_full",
          plan_key: targetPlanKey,
          amount_pesewas: pesewas,
          amount_ghs: pesewasToCheckoutGhs(pesewas),
          currency: "GHS",
          checkout_reference: checkoutReference,
          expires_at: expiresAt,
          paystack_plan_code: cardCheckout.planCode ?? undefined,
          reason: "trial",
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (sub && ["active", "grace_period"].includes(String(sub.status)) && currentTier === targetTier && currentCadence !== targetCadence &&
      sub.pending_billing_cycle === targetCadence && sub.payment_preference === "momo") {
      const nextBilling = sub.next_billing_date ? Date.parse(sub.next_billing_date) : Number.NaN;
      const due = (Number.isFinite(nextBilling) && nextBilling <= now.getTime() + 3 * 86400000) ||
        (!!sub.current_period_end && Date.parse(sub.current_period_end) <= now.getTime());
      if (due) {
        const contract = await resolveContractedPrice(admin, {
          userId, planKey: targetPlanKey,
          periodStart: sub.current_period_start, periodEnd: sub.current_period_end,
        });
        const hasStoredContract = await hasContractPriceRecord(admin, userId);
        const hasTargetPaidPeriod = await hasPaidPeriodRecord(admin, {
          userId, planKey: targetPlanKey, periodStart: sub.current_period_start, periodEnd: sub.current_period_end,
        });
        const hasPendingContract = await hasPendingContractPriceRecord(admin, userId, targetPlanKey);
        const currentContract = hasStoredContract ? await resolveContractedPrice(admin, {
          userId, planKey: `${currentTier}_${currentCadence}`,
          periodStart: sub.current_period_start, periodEnd: sub.current_period_end,
        }) : null;
        if (!contract && (hasTargetPaidPeriod || hasPendingContract || (hasStoredContract && !currentContract))) return new Response(JSON.stringify({ ok: false, error: "renewal_price_requires_reconciliation" }), {
          status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
        const amountPesewas = contract?.amount_pesewas ?? fullPricePesewas(targetPlanKey);
        if (!Number.isSafeInteger(amountPesewas) || amountPesewas <= 0) return new Response(JSON.stringify({ ok: false, error: "invalid_plan" }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
        const cardPlan = recurringCardPlanForAmount(amountPesewas);
        if (!cardPlan.ok) return cardPriceMismatchResponse();
        const checkoutReference = await issueCheckoutIntent(amountPesewas, "immediate_full");
        return new Response(JSON.stringify({
          ok: true, kind: "immediate_full", plan_key: targetPlanKey,
          amount_pesewas: amountPesewas,
          amount_ghs: pesewasToCheckoutGhs(amountPesewas), currency: "GHS",
          checkout_reference: checkoutReference, expires_at: expiresAt,
          paystack_plan_code: cardPlan.planCode,
          reason: contract ? "scheduled_momo_renewal" : "scheduled_momo_price_reconfirmation",
        }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
    }

    if (sub?.pending_billing_cycle && currentTier === targetTier && targetCadence !== sub.pending_billing_cycle &&
      ["active", "grace_period", "expired"].includes(String(sub.status))) {
      const error = sub.payment_preference === "card" || sub.paystack_subscription_code
        ? "card_cadence_change_requires_provider"
        : "scheduled_cadence_conflict";
      return new Response(JSON.stringify({ ok: false, error }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const retainedLapsedPlanMatch = sub && ["grace_period", "expired"].includes(String(sub.status)) &&
      sub.payment_preference === "momo" && await hasRetainedPlanIdentity(admin, userId, targetPlanKey, sub.pending_billing_cycle ?? sub.billing_cycle);
    if (sub && ["grace_period", "expired"].includes(String(sub.status)) && sub.payment_preference === "momo" &&
      retainedLapsedPlanMatch) {
      const contract = await resolveContractedPrice(admin, {
        userId,
        planKey: targetPlanKey,
        ...(currentTier === targetTier
          ? { periodStart: sub.current_period_start, periodEnd: sub.current_period_end }
          : {}),
      });
      const hasTargetPaidPeriod = await hasPaidPeriodRecord(admin, {
        userId, planKey: targetPlanKey,
        ...(currentTier === targetTier ? { periodStart: sub.current_period_start, periodEnd: sub.current_period_end } : {}),
      });
      const hasStoredContract = await hasContractPriceRecord(admin, userId);
      const hasPendingContract = await hasPendingContractPriceRecord(admin, userId, targetPlanKey);
      const currentPlanContract = hasStoredContract
        ? await resolveContractedPrice(admin, {
          userId,
          planKey: `${targetTier}_${sub.billing_cycle}`,
        })
        : null;
      const canReconfirmScheduledPrice = canReconfirmLegacyMomoCadencePrice({
        status: String(sub.status),
        paymentPreference: sub.payment_preference,
        targetTierMatchesRetainedPlan: retainedLapsedPlanMatch,
        targetCadence,
        pendingCadence: sub.pending_billing_cycle,
        hasTargetPriceEvidence: hasTargetPaidPeriod || hasPendingContract,
        hasStoredContract,
        currentContractIsVerified: currentPlanContract !== null,
      });
      if (!contract && (hasTargetPaidPeriod || hasPendingContract || (hasStoredContract && !canReconfirmScheduledPrice))) return new Response(JSON.stringify({ ok: false, error: "renewal_price_requires_reconciliation" }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      const amountPesewas = contract?.amount_pesewas ?? fullPricePesewas(targetPlanKey);
      if (!Number.isSafeInteger(amountPesewas) || amountPesewas <= 0) return new Response(JSON.stringify({ ok: false, error: "invalid_plan" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      const cardPlan = recurringCardPlanForAmount(amountPesewas);
      if (!cardPlan.ok) return cardPriceMismatchResponse();
      const checkoutReference = await issueCheckoutIntent(amountPesewas, "immediate_full");
      return new Response(JSON.stringify({
        ok: true, kind: "immediate_full", plan_key: targetPlanKey,
        amount_pesewas: amountPesewas,
        amount_ghs: pesewasToCheckoutGhs(amountPesewas), currency: "GHS",
        checkout_reference: checkoutReference, expires_at: expiresAt,
        paystack_plan_code: cardPlan.planCode,
        reason: contract ? "momo_renewal" : canReconfirmScheduledPrice ? "scheduled_momo_price_reconfirmation" : "momo_price_reconfirmation",
      }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (sub && currentTier === targetTier && currentCadence === targetCadence &&
      ["active", "grace_period", "expired"].includes(String(sub?.status))) {
      const nextBilling = sub.next_billing_date ? Date.parse(sub.next_billing_date) : Number.NaN;
      const renewalWindowOpen = sub.payment_preference === "momo" &&
        (sub.status !== "active" || (Number.isFinite(nextBilling) && nextBilling <= now.getTime() + 3 * 86400000) ||
          (!!sub.current_period_end && Date.parse(sub.current_period_end) <= now.getTime()));
      if (renewalWindowOpen) {
        const contract = await resolveContractedPrice(admin, {
          userId, planKey: targetPlanKey,
          periodStart: sub.current_period_start, periodEnd: sub.current_period_end,
        });
        const hasTargetPaidPeriod = await hasPaidPeriodRecord(admin, {
          userId, planKey: targetPlanKey, periodStart: sub.current_period_start, periodEnd: sub.current_period_end,
        });
        if (!contract && (await hasContractPriceRecord(admin, userId) || hasTargetPaidPeriod)) return new Response(JSON.stringify({ ok: false, error: "renewal_price_requires_reconciliation" }), {
          status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
        const amountPesewas = contract?.amount_pesewas ?? fullPricePesewas(targetPlanKey);
        if (!Number.isSafeInteger(amountPesewas) || amountPesewas <= 0) return new Response(JSON.stringify({ ok: false, error: "invalid_plan" }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
        const cardPlan = recurringCardPlanForAmount(amountPesewas);
        if (!cardPlan.ok) return cardPriceMismatchResponse();
        const checkoutReference = await issueCheckoutIntent(amountPesewas, "immediate_full");
        return new Response(JSON.stringify({
          ok: true, kind: "immediate_full", plan_key: targetPlanKey,
          amount_pesewas: amountPesewas,
          amount_ghs: pesewasToCheckoutGhs(amountPesewas), currency: "GHS",
          checkout_reference: checkoutReference, expires_at: expiresAt,
          paystack_plan_code: cardPlan.planCode,
          reason: contract ? "momo_renewal" : "momo_price_reconfirmation",
        }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      return new Response(
        JSON.stringify({ ok: false, error: "already_on_plan" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (tierRank(targetTier) < tierRank(currentTier)) {
      return new Response(
        JSON.stringify({ ok: false, error: "use_downgrade_flow" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (
      sub?.status === "active" &&
      currentTier === targetTier &&
      currentCadence !== targetCadence &&
      !!sub.current_period_end && Date.parse(sub.current_period_end) > now.getTime()
    ) {
      if (sub.payment_preference === "card" || sub.paystack_subscription_code) return new Response(JSON.stringify({
        ok: false, error: "card_cadence_change_requires_provider",
      }), { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      const nextPrice = fullPricePesewas(targetPlanKey);
      return new Response(
        JSON.stringify({
          ok: true,
          kind: "deferred_cadence",
          pending_billing_cycle: targetCadence,
          current_period_end: sub.current_period_end,
          next_amount_pesewas: nextPrice,
          next_amount_ghs: pesewasToCheckoutGhs(nextPrice),
          message:
            `Cadence will switch after this billing period. Your next ${targetCadence} payment will be GHS ${pesewasToCheckoutGhs(nextPrice).toFixed(2)}. No charge today.`,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (
      sub?.status !== "active" ||
      currentTier === "free" ||
      !sub?.current_period_start ||
      !sub?.current_period_end
    ) {
      const pesewas = fullPricePesewas(targetPlanKey);
      if (!pesewas) {
        return new Response(JSON.stringify({ ok: false, error: "invalid_plan" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const checkoutReference = await issueCheckoutIntent(pesewas, "immediate_full");
      return new Response(
        JSON.stringify({
          ok: true,
          kind: "immediate_full",
          plan_key: targetPlanKey,
          amount_pesewas: pesewas,
          amount_ghs: pesewasToCheckoutGhs(pesewas),
          currency: "GHS",
          checkout_reference: checkoutReference,
          expires_at: expiresAt,
          paystack_plan_code: cardCheckout.planCode ?? undefined,
          reason: "new_or_inactive",
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (currentTier === "budget" && targetTier === "sme") {
      if (Date.parse(sub.current_period_end) <= now.getTime()) {
        const pesewas = fullPricePesewas(targetPlanKey);
        const checkoutReference = await issueCheckoutIntent(pesewas, "immediate_full");
        return new Response(JSON.stringify({
          ok: true, kind: "immediate_full", plan_key: targetPlanKey, amount_pesewas: pesewas,
          amount_ghs: pesewasToCheckoutGhs(pesewas), currency: "GHS", checkout_reference: checkoutReference,
          expires_at: expiresAt, paystack_plan_code: cardCheckout.planCode ?? undefined, reason: "period_expired",
        }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const paid = await resolveContractedPrice(admin, {
        userId, planKey: `budget_${currentCadence}`,
        periodStart: sub.current_period_start, periodEnd: sub.current_period_end,
        allowContract: false,
      });
      if (!paid) {
        return new Response(JSON.stringify({ ok: false, error: "current_payment_requires_reconciliation" }), {
          status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const pr = computeProratedTierUpgrade({
        fromTier: "budget",
        toTier: "sme",
        periodCadence: currentCadence,
        periodStartIso: sub.current_period_start,
        periodEndIso: sub.current_period_end,
        paidAmountPesewas: paid.amount_pesewas,
        now,
      });

      if (!pr) {
        const periodStartMs = Date.parse(sub.current_period_start);
        const periodEndMs = Date.parse(sub.current_period_end);
        const targetCurrentPlanKey = `${targetTier}_${currentCadence}`;
        const targetCurrentPrice = PLAN_AMOUNT_PESEWAS[targetCurrentPlanKey];
        const effectiveNextCadence = targetCadence === currentCadence
          ? (sub.pending_billing_cycle ?? currentCadence)
          : targetCadence;
        const nextPrice = PLAN_AMOUNT_PESEWAS[`${targetTier}_${effectiveNextCadence}`];
        if (Number.isFinite(periodStartMs) && Number.isFinite(periodEndMs) && periodEndMs > now.getTime() &&
          Number.isSafeInteger(targetCurrentPrice) && targetCurrentPrice > 0 &&
          Number.isSafeInteger(nextPrice) && nextPrice > 0 && paid.amount_pesewas >= targetCurrentPrice) {
          if (body?.payment_method !== "momo" || sub.payment_preference !== "momo") {
            return new Response(JSON.stringify({ ok: false, error: "no_charge_upgrade_requires_momo" }), {
              status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
          }
          const blocked = await blockedByLiveCard(admin, Deno.env.get("PAYSTACK_SECRET_KEY"), userId);
          if (blocked) return new Response(JSON.stringify({ ok: false, error: blocked }), {
            status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
          const { error: releaseExpiredError } = await admin.from("subscription_credit_upgrade_intents").update({ released_at: now.toISOString() })
            .eq("user_id", userId).is("applied_at", null).is("released_at", null).lte("expires_at", now.toISOString());
          if (releaseExpiredError) throw new Error("Could not release expired upgrade confirmation");
          const momoRecovery = await recoverUnsubmittedMomoAttempt(userId);
          if (momoRecovery.kind === "blocked" || momoRecovery.kind === "changed") {
            return new Response(JSON.stringify({ ok: false, error: "checkout_already_pending" }), {
              status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
          }
          if (momoRecovery.kind === "error") throw new Error("Could not reserve upgrade confirmation");
          const [{ data: pendingCard, error: pendingCardError }, { data: pendingMomo, error: pendingMomoError }, { data: pendingReservation, error: pendingReservationError }] = await Promise.all([
            admin.from("paystack_checkout_intents").select("reference").eq("user_id", userId)
              .is("consumed_at", null).is("released_at", null).gt("expires_at", now.toISOString()).limit(1).maybeSingle(),
            admin.from("momo_charge_attempts").select("idempotency_key").eq("user_id", userId).eq("status", "pending").limit(1).maybeSingle(),
            admin.from("subscription_checkout_reservations").select("reference").eq("user_id", userId)
              .eq("status", "reserved").gt("expires_at", now.toISOString()).limit(1).maybeSingle(),
          ]);
          if (pendingCardError || pendingMomoError || pendingReservationError) throw new Error("Could not reserve upgrade confirmation");
          if (pendingCard || pendingMomo || pendingReservation) return new Response(JSON.stringify({ ok: false, error: "checkout_already_pending" }), {
            status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
          const { data: creditIntent, error: creditError } = await admin.from("subscription_credit_upgrade_intents").insert({
            user_id: userId,
            from_plan_key: `budget_${currentCadence}`,
            target_plan_key: `${targetTier}_${effectiveNextCadence}`,
            current_billing_cycle: currentCadence,
            target_billing_cycle: effectiveNextCadence,
            original_paid_reference: paid.reference,
            verified_paid_amount_pesewas: paid.amount_pesewas,
            target_current_amount_pesewas: targetCurrentPrice,
            target_next_amount_pesewas: nextPrice,
            currency: "GHS",
            subscription_snapshot: subscriptionChargeSnapshot(sub),
            period_start: sub.current_period_start,
            period_end: sub.current_period_end,
            expires_at: expiresAt,
          }).select("id").single();
          if (creditError || !creditIntent?.id) {
            if (creditError?.code === "23505") return new Response(JSON.stringify({ ok: false, error: "upgrade_confirmation_pending" }), {
              status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
            throw new Error("Could not persist upgrade confirmation");
          }
          return new Response(JSON.stringify({
            ok: true, kind: "immediate_credit_upgrade", plan_key: targetPlanKey,
            amount_pesewas: 0, amount_ghs: 0, currency: "GHS", confirmation_reference: creditIntent.id,
            next_amount_pesewas: nextPrice, next_amount_ghs: pesewasToCheckoutGhs(nextPrice),
            pending_billing_cycle_after: effectiveNextCadence === currentCadence ? null : effectiveNextCadence,
            expires_at: expiresAt,
          }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        return new Response(JSON.stringify({ ok: false, error: "proration_requires_reconciliation" }), {
          status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const pendingAfter = targetCadence !== currentCadence
        ? targetCadence
        : (sub.pending_billing_cycle ?? undefined);
      const targetPeriodPlanKey = `${targetTier}_${currentCadence}`;
      const pendingPlanKey = pendingAfter ? `${targetTier}_${pendingAfter}` : undefined;
      const checkoutReference = await issueCheckoutIntent(
        pr.amountPesewas,
        "immediate_proration",
        pendingAfter,
        PLAN_AMOUNT_PESEWAS[targetPeriodPlanKey],
        pendingPlanKey,
        pendingPlanKey ? PLAN_AMOUNT_PESEWAS[pendingPlanKey] : undefined,
      );

      return new Response(
        JSON.stringify({
          ok: true,
          kind: "immediate_proration",
          plan_key: targetPlanKey,
          amount_pesewas: pr.amountPesewas,
          amount_ghs: pesewasToCheckoutGhs(pr.amountPesewas),
          currency: "GHS",
          checkout_reference: checkoutReference,
          period_end: sub.current_period_end,
          billing_cycle: currentCadence,
          pending_billing_cycle_after: pendingAfter,
          expires_at: expiresAt,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const pesewas = fullPricePesewas(targetPlanKey);
    const checkoutReference = await issueCheckoutIntent(pesewas, "immediate_full");
    return new Response(
      JSON.stringify({
        ok: true,
        kind: "immediate_full",
        plan_key: targetPlanKey,
        amount_pesewas: pesewas,
        amount_ghs: pesewasToCheckoutGhs(pesewas),
        currency: "GHS",
        checkout_reference: checkoutReference,
        expires_at: expiresAt,
        paystack_plan_code: cardCheckout.planCode ?? undefined,
        reason: "fallback_full",
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[billing-upgrade-quote]", err);
    if (err instanceof Error && ["checkout_already_pending", "trial_payment_already_scheduled", "card_subscription_active", "card_subscription_unverified"].includes(err.message)) {
      return new Response(JSON.stringify({ ok: false, error: err.message }), {
        status: 409,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Internal error",
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
