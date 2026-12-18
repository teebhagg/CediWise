/**
 * Quote for upgrade / cadence change before Paystack checkout.
 * Auth: Bearer JWT (user). Server-authoritative amounts.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { PLAN_CARD_INIT, PLAN_KEY_TO_TIER, PLAN_MOMO_CHARGE } from "../_shared/plans.ts";
import { resolveCardCheckoutPlan } from "../_shared/cardCheckoutPlan.ts";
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
        const { error: releaseIntentError } = await admin.from("paystack_checkout_intents")
          .update({ released_at: now.toISOString() })
          .eq("reference", staleReference)
          .is("consumed_at", null);
        if (releaseIntentError) throw new Error("Could not reserve checkout");
        const { error: releaseError } = await admin.rpc("release_subscription_checkout", {
          p_user_id: userId,
          p_reference: staleReference,
        });
        if (releaseError) throw new Error("Could not reserve checkout");
      }
      const { data: pendingMomo, error: pendingMomoError } = await admin.from("momo_charge_attempts")
        .select("idempotency_key")
        .eq("user_id", userId)
        .eq("status", "pending")
        .limit(1)
        .maybeSingle();
      if (pendingMomoError) throw new Error("Could not reserve checkout");
      if (pendingMomo) throw new Error("checkout_already_pending");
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

    if (
      currentTier === targetTier &&
      currentCadence === targetCadence &&
      sub?.status === "active"
    ) {
      const nextBilling = sub.next_billing_date ? Date.parse(sub.next_billing_date) : Number.NaN;
      const renewalWindowOpen = sub.payment_preference === "momo" &&
        Number.isFinite(nextBilling) && nextBilling <= now.getTime() + 3 * 86400000;
      if (renewalWindowOpen) {
        const pesewas = fullPricePesewas(targetPlanKey);
        const checkoutReference = await issueCheckoutIntent(pesewas, "immediate_full");
        return new Response(JSON.stringify({
          ok: true,
          kind: "immediate_full",
          plan_key: targetPlanKey,
          amount_pesewas: pesewas,
          amount_ghs: pesewasToCheckoutGhs(pesewas),
          currency: "GHS",
          checkout_reference: checkoutReference,
          expires_at: expiresAt,
          reason: "momo_renewal",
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
      currentCadence !== targetCadence
    ) {
      return new Response(
        JSON.stringify({
          ok: true,
          kind: "deferred_cadence",
          pending_billing_cycle: targetCadence,
          current_period_end: sub.current_period_end,
          message:
            "Cadence will switch after this billing period ends. Confirm to schedule — no charge now.",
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
      const pr = computeProratedTierUpgrade({
        fromTier: "budget",
        toTier: "sme",
        periodCadence: currentCadence,
        periodStartIso: sub.current_period_start,
        periodEndIso: sub.current_period_end,
        now,
      });

      if (!pr) {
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
            reason: "period_ended_or_ineligible_proration",
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const pendingAfter =
        targetCadence !== currentCadence ? targetCadence : undefined;
      const checkoutReference = await issueCheckoutIntent(
        pr.amountPesewas,
        "immediate_proration",
        pendingAfter,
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
