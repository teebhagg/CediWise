/**
 * Paystack webhook handler.
 * Receives payment events and updates subscriptions.
 * The database trigger syncs subscription data to profiles automatically.
 *
 * - charge.success idempotent by Paystack transaction reference (paystack_applied_charges)
 * - MoMo: preserves paystack_subscription_code when charge has no subscription object
 * - Trial stack: only when DB status is still trial
 */

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolveCustomerDisplayName } from "../_shared/customerDisplayName.ts";
import { PLAN_AMOUNT_PESEWAS, PLAN_CARD_INIT, PLAN_KEY_TO_TIER } from "../_shared/plans.ts";
import {
  isCheckoutIntentEvidenceValid,
  isPaystackPlanChargeValid,
  isTrialStacking,
  proratedUpgradeStatePatch,
  resolveFailedChargeTransition,
  resolveNotRenewTransition,
  resolveSuccessfulChargeTransition,
  resolveSubscriptionDisableTransition,
  subscriptionChargeSnapshot,
  subscriptionChargeSnapshotMatches,
  standardChargePeriod,
  standardChargeStatePatch,
} from "../_shared/subscriptionTransitions.ts";
import { planKeyToCadence } from "../_shared/proration.ts";
import { verifyLegacyPaystackSignature, verifyPaystackSigningSecret } from "../_shared/paystackWebhookSignature.ts";
import { chargePlanCode, findChargeSubscriptions, fetchBoundSubscriptionAmount } from "../_shared/paystackLookups.ts";
import { verifiedMomoAttemptAmount } from "../_shared/verifiedMomoAmount.ts";

const WEBHOOK_LOG = "[webhook]";
type AdminClient = SupabaseClient<any, "public", "public", any, any>;

function safePreview(value: unknown, maxChars = 800): string {
  try {
    const s = JSON.stringify(value);
    if (s.length <= maxChars) return s;
    return `${s.slice(0, maxChars)}…(len=${s.length})`;
  } catch {
    return String(value);
  }
}

function shortId(id: string | undefined | null): string {
  if (!id) return "?";
  return `${String(id).slice(0, 8)}…`;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-paystack-signature, paystack-signature",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function normalizePeriodEndForCompare(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.trim();
  return d.toISOString();
}

function paystackChargeAmountPesewas(data: Record<string, unknown>): number {
  const raw = data.amount ?? data.paid_amount;
  if (typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 0) return raw;
  if (typeof raw === "string" && /^\d+$/.test(raw)) return Number(raw);
  return 0;
}

function paystackPaymentDate(data: Record<string, unknown>, fallback: Date): Date {
  for (const value of [data.paid_at, data.transaction_date, data.created_at]) {
    if (typeof value === "string") {
      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
  }
  return fallback;
}

async function providerEventKey(eventType: string, data: Record<string, unknown>, rawBody: string) {
  const providerId = data.id;
  if (typeof providerId === "string" || typeof providerId === "number") {
    return `${eventType}:${String(providerId)}`;
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rawBody));
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${eventType}:sha256:${hash}`;
}

async function recordPaymentLifecycleEvent(
  admin: AdminClient,
  input: {
    eventType: string;
    data: Record<string, unknown>;
    rawBody: string;
    userId?: string | null;
    reference?: string | null;
  },
) {
  const transaction = input.data.transaction && typeof input.data.transaction === "object"
    ? input.data.transaction as Record<string, unknown>
    : null;
  const reference = input.reference ??
    (typeof input.data.reference === "string" ? input.data.reference : null) ??
    (typeof input.data.transaction_reference === "string" ? input.data.transaction_reference : null) ??
    (typeof transaction?.reference === "string" ? transaction.reference : null);
  let userId = input.userId ?? null;
  if (!userId && reference) {
    const { data: applied, error } = await admin.from("paystack_applied_charges")
      .select("user_id").eq("reference", reference).maybeSingle();
    if (error) throw new Error(`Payment event owner lookup failed: ${error.message}`);
    userId = applied?.user_id ?? null;
  }
  const providerStatus = typeof input.data.status === "string" ? input.data.status : null;
  const createdAt = typeof input.data.created_at === "string" ? input.data.created_at : null;
  const amount = paystackChargeAmountPesewas(input.data);
  const { error } = await admin.from("subscription_payment_events").upsert({
    provider_event_key: await providerEventKey(input.eventType, input.data, input.rawBody),
    user_id: userId,
    reference,
    event_type: input.eventType,
    provider_status: providerStatus,
    amount_pesewas: amount > 0 ? amount : null,
    currency: typeof input.data.currency === "string" ? input.data.currency.toUpperCase() : null,
    provider_created_at: createdAt && !Number.isNaN(Date.parse(createdAt)) ? new Date(createdAt).toISOString() : null,
    metadata: {
      provider_data_id: input.data.id == null ? null : String(input.data.id),
      refund_id: input.data.refund && typeof input.data.refund === "object"
        ? String((input.data.refund as Record<string, unknown>).id ?? "") || null
        : null,
      dispute_id: input.data.dispute && typeof input.data.dispute === "object"
        ? String((input.data.dispute as Record<string, unknown>).id ?? "") || null
        : null,
    },
  }, { onConflict: "provider_event_key", ignoreDuplicates: true });
  if (error) throw new Error(`Payment event recording failed: ${error.message}`);
}

async function recurringBindingOwner(admin: AdminClient, subscriptionCode: string): Promise<string | null> {
  const { data, error } = await admin.from("paystack_recurring_bindings")
    .select("user_id")
    .eq("subscription_code", subscriptionCode)
    .maybeSingle();
  if (error) throw new Error(`Verified recurring binding lookup failed: ${error.message}`);
  return data?.user_id ? String(data.user_id) : null;
}

function permanentError(reason: string) {
  console.warn(`${WEBHOOK_LOG} Permanent error (no retry): ${reason}`);
  return new Response(JSON.stringify({ received: true, ignored: reason }), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function recordPaidIntentReconciliation(
  admin: AdminClient,
  input: {
    reference: string;
    userId: string;
    planKey: string;
    intentKind: string;
    amountPesewas: number;
    observedAmountPesewas?: number;
    observedCurrency?: string;
    reason: string;
  },
) {
  const { error } = await admin.from("paystack_charge_reconciliation").upsert({
    reference: input.reference,
    user_id: input.userId,
    plan_key: input.planKey,
    intent_kind: input.intentKind,
    amount_pesewas: input.amountPesewas,
    observed_amount_pesewas: input.observedAmountPesewas && input.observedAmountPesewas > 0
      ? input.observedAmountPesewas
      : null,
    observed_currency: input.observedCurrency ?? null,
    reason: input.reason,
    status: "open",
    last_seen_at: new Date().toISOString(),
  }, { onConflict: "reference" });
  if (error) throw new Error(`Could not record paid checkout reconciliation: ${error.message}`);
}

async function recordUnboundChargeReconciliation(
  admin: AdminClient,
  input: { reference: string; amountPesewas: number; currency: string },
) {
  const { error } = await admin.from("paystack_charge_reconciliation").upsert({
    reference: input.reference,
    user_id: null,
    plan_key: null,
    intent_kind: null,
    amount_pesewas: input.amountPesewas > 0 ? input.amountPesewas : null,
    observed_currency: input.currency || null,
    reason: "unbound_provider_charge_requires_manual_review",
    status: "open",
    last_seen_at: new Date().toISOString(),
  }, { onConflict: "reference" });
  if (error) throw new Error(`Could not record unbound provider charge: ${error.message}`);
}

function authErrorResponse(reason: string) {
  console.warn(`${WEBHOOK_LOG} Auth/signature: ${reason}`);
  return new Response(JSON.stringify({ error: reason }), {
    status: 401,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function reconcileMomoByReference(
  admin: AdminClient,
  reference: string | undefined,
  userId: string | undefined,
  outcome: "success" | "failed",
  paystackPayload: unknown,
  errorMessage: string | null
) {
  if (!reference) return;
  let update = admin
    .from("momo_charge_attempts")
    .update({
      status: outcome,
      paystack_response: paystackPayload,
      error_message: errorMessage,
      updated_at: new Date().toISOString(),
    })
    .eq("paystack_reference", reference);
  if (userId) update = update.eq("user_id", userId);
  if (outcome === "failed") update = update.neq("status", "success");
  const { error } = await update;
  if (error) {
    console.warn(`${WEBHOOK_LOG} momo_charge_attempts reconcile failed`, {
      reference,
      outcome,
      message: error.message,
    });
  } else {
    console.log(`${WEBHOOK_LOG} momo_charge_attempts reconciled`, {
      reference,
      outcome,
    });
  }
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
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");
    const webhookSecret = Deno.env.get("PAYSTACK_WEBHOOK_SECRET") ?? paystackSecretKey;

    if (!supabaseUrl || !serviceRoleKey || !paystackSecretKey || !webhookSecret) {
      return new Response(JSON.stringify({ error: "Server misconfigured" }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const rawBody = await req.text();

    const signingSecretSignature = req.headers.get("paystack-signature");
    const legacySignature = req.headers.get("x-paystack-signature");
    if (!signingSecretSignature && !legacySignature) {
      return authErrorResponse("Missing Paystack signature header");
    }

    const isValid =
      (!!signingSecretSignature && await verifyPaystackSigningSecret(rawBody, signingSecretSignature, webhookSecret)) ||
      (!!legacySignature && await verifyLegacyPaystackSignature(rawBody, legacySignature, paystackSecretKey));
    if (!isValid) {
      return authErrorResponse("Invalid webhook signature");
    }

    const event = JSON.parse(rawBody);
    const eventType = event.event as string;
    const evData = event.data as Record<string, unknown> | undefined;

    console.log(`${WEBHOOK_LOG} Event received`, {
      eventType,
      dataReference: (evData?.reference as string) ?? null,
      dataId: evData?.id ?? null,
      domain: (evData?.domain as string) ?? null,
    });

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    switch (eventType) {
      case "subscription.create": {
        const data = event.data;
        const subscriptionCode = data?.subscription_code as string;
        console.log(`${WEBHOOK_LOG} subscription.create observed; waiting for verified charge.success`, {
          hasSubscriptionCode: !!subscriptionCode,
          dataId: event.data?.id ?? null,
        });
        break;
      }

      case "charge.success": {
        const data = event.data;
        const metadata = (data?.metadata || {}) as Record<string, unknown>;
        const reference = typeof data?.reference === "string" ? data.reference : "";
        if (!reference.trim()) return permanentError("charge.success: missing reference");
        const { data: appliedReference, error: appliedLookupError } = await admin
          .from("paystack_applied_charges")
          .select("reference, user_id")
          .eq("reference", reference)
          .maybeSingle();
        if (appliedLookupError) throw new Error(`Applied reference lookup failed: ${appliedLookupError.message}`);
        if (appliedReference) {
          await reconcileMomoByReference(admin, reference, String(appliedReference.user_id), "success", data, null);
          await recordPaymentLifecycleEvent(admin, {
            eventType,
            data: data as Record<string, unknown>,
            rawBody,
            userId: String(appliedReference.user_id),
            reference,
          });
          break;
        }

        let checkoutIntent: Record<string, unknown> | null = null;
        let source: "intent" | "momo_attempt" | "recurring" | null = null;
        let userId: string | undefined;
        let planKey: string | undefined;
        let checkoutReservationReference: string | undefined;
        let momoExpectedAmount: number | null = null;
        let recurringExpectedAmount: number | null = null;
        let verifiedRecurringCode: string | null = null;
        let verifiedRecurringPlanCode: string | null = null;
        const { data: intentRow, error: intentFetchError } = await admin
          .from("paystack_checkout_intents")
          .select("reference, user_id, plan_key, intent_kind, amount_pesewas, currency, quoted_period_start, quoted_period_end, billing_cycle, pending_billing_cycle_after, contract_price_pesewas, pending_contract_plan_key, pending_contract_price_pesewas, subscription_snapshot, created_at, expires_at, consumed_at, released_at")
          .eq("reference", reference)
          .maybeSingle();
        if (intentFetchError) throw new Error(`Checkout intent lookup failed: ${intentFetchError.message}`);
        if (intentRow) {
          checkoutIntent = intentRow as Record<string, unknown>;
          source = "intent";
          userId = String(intentRow.user_id);
          planKey = String(intentRow.plan_key);
          const paid = paystackChargeAmountPesewas(data as Record<string, unknown>);
          if (intentRow.released_at) {
            await recordPaidIntentReconciliation(admin, {
              reference, userId, planKey,
              intentKind: String(intentRow.intent_kind),
              amountPesewas: Number(intentRow.amount_pesewas),
              observedAmountPesewas: paid,
              observedCurrency: String(data?.currency ?? ""),
              reason: "paid_charge_on_released_checkout_intent_manual_review",
            });
            return permanentError("charge.success: payment arrived for released checkout intent; reconciliation required");
          }
          const createdAt = String(data?.created_at ?? data?.transaction_date ?? "");
          if (!isCheckoutIntentEvidenceValid({
            intentReference: String(intentRow.reference),
            eventReference: reference,
            expectedAmountPesewas: Number(intentRow.amount_pesewas),
            eventAmountPesewas: paid,
            intentCurrency: String(intentRow.currency),
            eventCurrency: String(data?.currency ?? ""),
            intentCreatedAt: String(intentRow.created_at),
            intentExpiresAt: String(intentRow.expires_at),
            transactionCreatedAt: createdAt,
            consumedAt: intentRow.consumed_at ? String(intentRow.consumed_at) : null,
            releasedAt: intentRow.released_at ? String(intentRow.released_at) : null,
          })) {
            await recordPaidIntentReconciliation(admin, {
              reference, userId, planKey,
              intentKind: String(intentRow.intent_kind),
              amountPesewas: Number(intentRow.amount_pesewas),
              observedAmountPesewas: paid,
              observedCurrency: String(data?.currency ?? ""),
              reason: "paid_charge_intent_evidence_mismatch_manual_review",
            });
            return permanentError("charge.success: invalid, expired, or consumed checkout intent");
          }
        } else {
          const { data: momoAttempt, error: momoError } = await admin
            .from("momo_charge_attempts")
            .select("user_id, plan_key, idempotency_key, amount_pesewas")
            .eq("paystack_reference", reference)
            .maybeSingle();
          if (momoError) throw new Error(`MoMo attempt lookup failed: ${momoError.message}`);
          if (momoAttempt) {
            const providerAmount = paystackChargeAmountPesewas(data as Record<string, unknown>);
            const currency = String(data?.currency ?? "").toUpperCase();
            const knownPlan = PLAN_KEY_TO_TIER[String(momoAttempt.plan_key)];
            const eventReference = String(data?.reference ?? "");
            const supportedAmount = knownPlan && eventReference === reference
              ? verifiedMomoAttemptAmount(momoAttempt.amount_pesewas, providerAmount, currency)
              : null;
            if (momoAttempt.amount_pesewas == null && supportedAmount !== null) {
              const { error: bindError } = await admin.from("momo_charge_attempts")
                .update({ amount_pesewas: supportedAmount, updated_at: new Date().toISOString() })
                .eq("paystack_reference", reference).eq("user_id", momoAttempt.user_id)
                .is("amount_pesewas", null);
              if (bindError) throw new Error(`Legacy MoMo amount binding failed: ${bindError.message}`);
              const { data: boundAttempt, error: boundError } = await admin.from("momo_charge_attempts")
                .select("amount_pesewas").eq("paystack_reference", reference).eq("user_id", momoAttempt.user_id).maybeSingle();
              if (boundError) throw new Error(`Legacy MoMo amount verification failed: ${boundError.message}`);
              momoExpectedAmount = boundAttempt?.amount_pesewas === supportedAmount ? supportedAmount : null;
            } else {
              momoExpectedAmount = momoAttempt.amount_pesewas;
            }
            source = "momo_attempt";
            userId = String(momoAttempt.user_id);
            planKey = String(momoAttempt.plan_key);
            checkoutReservationReference = String(momoAttempt.idempotency_key);
          } else {
            let subscriptionCode = (data?.subscription as Record<string, unknown> | undefined)?.subscription_code;
            if (!subscriptionCode) {
              // Renewal charges name no subscription: take the one bound here among the customer's matches.
              const codes = (await findChargeSubscriptions(paystackSecretKey, data)).map((s) => s.code);
              if (codes.length) {
                const { data: bound, error: boundError } = await admin.from("paystack_recurring_bindings")
                  .select("subscription_code").in("subscription_code", codes);
                if (boundError) throw new Error(`Recurring subscription lookup failed: ${boundError.message}`);
                if (bound?.length === 1) subscriptionCode = bound[0].subscription_code;
              }
            }
            if (typeof subscriptionCode === "string" && subscriptionCode) {
              const { data: binding, error: recurringError } = await admin
                .from("paystack_recurring_bindings")
                .select("user_id,initial_reference")
                .eq("subscription_code", subscriptionCode)
                .maybeSingle();
              if (recurringError) throw new Error(`Recurring subscription lookup failed: ${recurringError.message}`);
              if (binding) {
                const recurringUserId = String(binding.user_id);
                const { data: recurringSub, error: subscriptionError } = await admin.from("subscriptions")
                  .select("paystack_plan_code")
                  .eq("user_id", recurringUserId)
                  .eq("paystack_subscription_code", subscriptionCode)
                  .maybeSingle();
                if (subscriptionError) throw new Error(`Recurring subscription lookup failed: ${subscriptionError.message}`);
                if (recurringSub) {
                  const { data: paidPeriod, error: periodError } = await admin
                    .from("subscription_paid_periods")
                    .select("plan_key,billing_cycle")
                    .eq("reference", binding.initial_reference)
                    .eq("user_id", recurringUserId)
                    .maybeSingle();
                  if (periodError) throw new Error(`Recurring payment evidence lookup failed: ${periodError.message}`);
                  const storedCode = recurringSub.paystack_plan_code;
                  const eventCode = chargePlanCode(data);
                  const cadence = paidPeriod?.billing_cycle;
                  if (typeof storedCode === "string" && (!eventCode || eventCode === storedCode) &&
                    paidPeriod && PLAN_KEY_TO_TIER[paidPeriod.plan_key] &&
                    (cadence === "monthly" || cadence === "quarterly" || cadence === "yearly") &&
                    paidPeriod.plan_key.endsWith(`_${cadence}`)) {
                    recurringExpectedAmount = await fetchBoundSubscriptionAmount(paystackSecretKey, subscriptionCode, storedCode, cadence);
                    verifiedRecurringCode = subscriptionCode;
                    verifiedRecurringPlanCode = storedCode;
                    source = "recurring";
                    userId = recurringUserId;
                    planKey = paidPeriod.plan_key;
                  }
                }
              }
            }
          }
        }
        if (!userId || !planKey || !PLAN_KEY_TO_TIER[planKey] || !source) {
          await recordPaymentLifecycleEvent(admin, {
            eventType,
            data: data as Record<string, unknown>,
            rawBody,
            reference,
          });
          await recordUnboundChargeReconciliation(admin, {
            reference,
            amountPesewas: paystackChargeAmountPesewas(data as Record<string, unknown>),
            currency: String(data?.currency ?? ""),
          });
          return permanentError("charge.success: reference is not bound to an active server checkout");
        }

        await recordPaymentLifecycleEvent(admin, {
          eventType,
          data: data as Record<string, unknown>,
          rawBody,
          userId,
          reference,
        });

        console.log(`${WEBHOOK_LOG} charge.success authorized reference`, {
          user: shortId(userId), planKey, source, reference,
          metadataKeys: Object.keys(metadata),
        });

        const resolvedName = await resolveCustomerDisplayName(admin, userId);
        console.log(`${WEBHOOK_LOG} charge.success auth profile`, {
          user: shortId(userId),
          resolvedDisplayNameFromAuth: !!resolvedName,
        });

        const { data: sub, error: subFetchErr } = await admin
          .from("subscriptions")
          .select(
            "plan, status, payment_preference, updated_at, trial_ends_at, grace_period_days, paystack_subscription_code, paystack_plan_code, paystack_customer_id, cancel_at_period_end, billing_cycle, pending_billing_cycle, current_period_start, current_period_end, next_billing_date, grace_period_end"
          )
          .eq("user_id", userId)
          .single();

        if (subFetchErr) {
          console.warn(`${WEBHOOK_LOG} charge.success subscription fetch`, {
            user: shortId(userId),
            message: subFetchErr.message,
            code: subFetchErr.code,
          });
          if (subFetchErr.code !== "PGRST116") {
            throw new Error(`Subscription lookup failed: ${subFetchErr.message}`);
          }
        }
        if (source === "recurring" && (!sub ||
          sub.paystack_subscription_code !== verifiedRecurringCode ||
          sub.paystack_plan_code !== verifiedRecurringPlanCode)) {
          await recordPaidIntentReconciliation(admin, {
            reference, userId, planKey, intentKind: "immediate_full",
            amountPesewas: recurringExpectedAmount ?? 1,
            observedAmountPesewas: paystackChargeAmountPesewas(data as Record<string, unknown>),
            observedCurrency: String(data?.currency ?? ""),
            reason: "recurring_subscription_changed_manual_review",
          });
          return permanentError("charge.success: recurring subscription changed; reconciliation required");
        }
        console.log(`${WEBHOOK_LOG} charge.success current row`, {
          user: shortId(userId),
          hasRow: !!sub,
          plan: sub?.plan ?? null,
          status: sub?.status ?? null,
          hasTrialEnd: !!sub?.trial_ends_at,
          paystackSubCode: sub?.paystack_subscription_code
            ? `${String(sub.paystack_subscription_code).slice(0, 10)}…`
            : null,
        });

        const stacksOnTrial = isTrialStacking(
          sub?.status,
          sub?.trial_ends_at,
          new Date(),
        );

        const tier = PLAN_KEY_TO_TIER[planKey];
        if (!tier) {
          return permanentError(`charge.success: unknown planKey "${planKey}"`);
        }

        const billingIntent = checkoutIntent?.intent_kind === "immediate_proration";

        if (billingIntent) {
          if (!sub || !checkoutIntent) {
            if (checkoutIntent) await recordPaidIntentReconciliation(admin, {
              reference, userId, planKey,
              intentKind: "immediate_proration",
              amountPesewas: Number(checkoutIntent.amount_pesewas),
              reason: "paid_proration_subscription_missing_manual_refund_review",
            });
            return permanentError("charge.success proration: missing subscription or quote intent");
          }
          if (sub.status !== "active" || sub.plan !== "budget") {
            await recordPaidIntentReconciliation(admin, {
              reference, userId, planKey,
              intentKind: "immediate_proration",
              amountPesewas: Number(checkoutIntent.amount_pesewas),
              reason: "paid_proration_subscription_ineligible_manual_refund_review",
            });
            return permanentError("charge.success proration: invalid subscription state");
          }
          if (!subscriptionChargeSnapshotMatches(
            checkoutIntent.subscription_snapshot as ReturnType<typeof subscriptionChargeSnapshot> | null,
            subscriptionChargeSnapshot(sub),
          )) {
            await recordPaidIntentReconciliation(admin, {
              reference, userId, planKey,
              intentKind: "immediate_proration",
              amountPesewas: Number(checkoutIntent.amount_pesewas),
              reason: "proration_snapshot_changed_manual_refund_review",
            });
            return permanentError("charge.success proration: paid quote requires reconciliation");
          }
          const quotedStart = checkoutIntent.quoted_period_start as string | null;
          const quotedEnd = checkoutIntent.quoted_period_end as string | null;
          if (!quotedStart || !quotedEnd ||
            normalizePeriodEndForCompare(quotedStart) !== normalizePeriodEndForCompare(sub.current_period_start) ||
            normalizePeriodEndForCompare(quotedEnd) !== normalizePeriodEndForCompare(sub.current_period_end)) {
            await recordPaidIntentReconciliation(admin, {
              reference, userId, planKey,
              intentKind: "immediate_proration",
              amountPesewas: Number(checkoutIntent.amount_pesewas),
              reason: "paid_proration_period_mismatch_manual_refund_review",
            });
            return permanentError("charge.success proration: quoted period mismatch");
          }
          const currentCadence = (checkoutIntent.billing_cycle ?? "monthly") as "monthly" | "quarterly" | "yearly";
          const targetCadence = planKeyToCadence(planKey);
          const targetContractPlanKey = `${PLAN_KEY_TO_TIER[planKey]}_${currentCadence}`;
          const targetContractPricePesewas = Number(checkoutIntent.contract_price_pesewas);
          const pendingContractPlanKey = checkoutIntent.pending_contract_plan_key as string | null;
          const pendingContractPricePesewas = Number(checkoutIntent.pending_contract_price_pesewas);
          const pendingCycle = checkoutIntent.pending_billing_cycle_after as "monthly" | "quarterly" | "yearly" | null;
          const hasContractPriceEvidence = PLAN_KEY_TO_TIER[targetContractPlanKey] &&
            Number.isSafeInteger(targetContractPricePesewas) && targetContractPricePesewas > 0;
          if (hasContractPriceEvidence && ((pendingCycle && (pendingContractPlanKey !== `${PLAN_KEY_TO_TIER[planKey]}_${pendingCycle}` ||
            !Number.isSafeInteger(pendingContractPricePesewas) || pendingContractPricePesewas <= 0)) ||
            (!pendingCycle && pendingContractPlanKey !== null))) {
            await recordPaidIntentReconciliation(admin, {
              reference, userId, planKey,
              intentKind: "immediate_proration",
              amountPesewas: Number(checkoutIntent.amount_pesewas),
              reason: "proration_pending_contract_price_invalid_manual_review",
            });
            return permanentError("charge.success proration: invalid contract price evidence");
          }
          const prChannel = (data?.channel as string) || "";
          const prMomoPhone = (metadata.momo_phone as string) || null;
          const prMomoProvider = (metadata.momo_provider as string) || null;
          const prSubCode = data?.subscription?.subscription_code as string | undefined;
          const prPlanCode = data?.plan?.plan_code as string | undefined;
          const prCustCode = data?.customer?.customer_code as string | undefined;
          const prPaystackSub = prSubCode ?? sub.paystack_subscription_code ?? null;
          const prPaystackPlan = prPlanCode ?? sub.paystack_plan_code ?? null;
          const prPaystackCust = prCustCode ?? sub.paystack_customer_id ?? null;

          // "momo" means renewed by hand: a one-off card payment has nothing to renew it either.
          const prPaymentPreference = prChannel !== "mobile_money" &&
              (prSubCode || (sub.payment_preference === "card" && sub.paystack_subscription_code))
            ? "card"
            : "momo";

          const prNowISO = new Date().toISOString();
          const prStatePatch = proratedUpgradeStatePatch({
            currentCadence,
            targetCadence,
            currentPeriodStart: sub.current_period_start,
            currentPeriodEnd: sub.current_period_end,
            nextBillingDate: sub.next_billing_date ?? null,
            pendingBillingCycle: sub.pending_billing_cycle ?? null,
            cancelAtPeriodEnd: sub.cancel_at_period_end,
            updatedAt: prNowISO,
          });

          const { data: prApplyResult, error: prApplyErr } = await admin.rpc(
            "apply_paystack_subscription_charge_guarded",
            {
              p_reference: reference ?? null,
              p_user_id: userId,
              p_subscription_patch: {
                ...prStatePatch,
                paystack_customer_id: prPaystackCust,
                paystack_subscription_code: prPaystackSub,
                paystack_plan_code: prPaystackPlan,
                payment_preference: prPaymentPreference,
                ...(hasContractPriceEvidence ? { contract_price_evidence: {
                  plan_key: targetContractPlanKey,
                  amount_pesewas: targetContractPricePesewas,
                  reference_amount_pesewas: Number(checkoutIntent.amount_pesewas),
                  currency: "GHS",
                  reference,
                  pending_plan_key: pendingContractPlanKey,
                  pending_amount_pesewas: pendingCycle ? pendingContractPricePesewas : null,
                  pending_reference: pendingCycle ? reference : null,
                  pending_reference_amount_pesewas: pendingCycle ? Number(checkoutIntent.amount_pesewas) : null,
                  pending_effective_at: pendingCycle ? sub.current_period_end : null,
                } } : {}),
                momo_phone: prMomoPhone,
                momo_provider: prMomoProvider &&
                    ["mtn", "vod", "tgo"].includes(prMomoProvider)
                  ? prMomoProvider
                  : null,
                checkout_reservation_reference: checkoutReservationReference ?? reference,
              },
              p_expected_snapshot: sub ? subscriptionChargeSnapshot(sub) : null,
            },
          );

          if (prApplyErr) {
            throw new Error(`Proration apply failed: ${prApplyErr.message}`);
          }
          if (prApplyResult === "stale") {
            await recordPaidIntentReconciliation(admin, {
              reference, userId, planKey,
              intentKind: "immediate_proration",
              amountPesewas: Number(checkoutIntent.amount_pesewas),
              reason: "atomic_proration_snapshot_stale_retry_pending",
            });
            throw new Error("Proration subscription snapshot is stale; retry webhook");
          }
          if (prApplyResult === "released") {
            await recordPaidIntentReconciliation(admin, {
              reference, userId, planKey,
              intentKind: "immediate_proration",
              amountPesewas: Number(checkoutIntent.amount_pesewas),
              observedAmountPesewas: paystackChargeAmountPesewas(data as Record<string, unknown>),
              observedCurrency: String(data?.currency ?? ""),
              reason: "paid_charge_on_released_checkout_intent_manual_review",
            });
            return permanentError("charge.success: checkout was released before settlement; reconciliation required");
          }
          await reconcileMomoByReference(admin, reference, userId, "success", event.data, null);
          if (prApplyResult === "duplicate") {
            console.log(`${WEBHOOK_LOG} charge.success duplicate reference, skip`, {
              reference: reference ?? null,
              user: shortId(userId),
            });
            break;
          }

          console.log(`${WEBHOOK_LOG} charge.success proration ok`, {
            user: shortId(userId),
            appliedReference: reference ?? null,
          });

          // Older paid proration intents did not retain a renewal price. Apply the
          // already verified upgrade, but leave renewal pricing uncontracted so the
          // next renewal quote must show and obtain consent to a current price.

          break;
        }

        const expectedChargeAmount = source === "recurring" ? recurringExpectedAmount :
          source === "momo_attempt" ? momoExpectedAmount : Number(checkoutIntent?.amount_pesewas);
        const paidChargeAmount = paystackChargeAmountPesewas(
          data as Record<string, unknown>,
        );
        if (
          !expectedChargeAmount ||
          (source === "momo_attempt" && (String(data?.currency ?? "").toUpperCase() !== "GHS" || !Number.isSafeInteger(momoExpectedAmount) || !momoExpectedAmount || paidChargeAmount !== momoExpectedAmount)) ||
          (source === "recurring" && (String(data?.currency ?? "").toUpperCase() !== "GHS" || !recurringExpectedAmount || paidChargeAmount !== recurringExpectedAmount)) ||
          (source === "intent" && String(data?.currency ?? "").toUpperCase() !== "GHS")
        ) {
          console.warn(`${WEBHOOK_LOG} standard charge amount/currency mismatch`, {
            user: shortId(userId),
            expectedPesewas: expectedChargeAmount ?? null,
            paidPesewas: paidChargeAmount,
            currency: data?.currency ?? null,
          });
          await recordPaidIntentReconciliation(admin, {
            reference,
            userId,
            planKey,
            intentKind: "immediate_full",
            amountPesewas: expectedChargeAmount ?? 1,
            observedAmountPesewas: paidChargeAmount > 0 ? paidChargeAmount : undefined,
            observedCurrency: String(data?.currency ?? ""),
            reason: "paid_charge_amount_currency_mismatch_manual_review",
          });
          return permanentError("charge.success: amount or currency mismatch");
        }

        if (checkoutIntent && !subscriptionChargeSnapshotMatches(
          checkoutIntent.subscription_snapshot as ReturnType<typeof subscriptionChargeSnapshot> | null,
          sub ? subscriptionChargeSnapshot(sub) : null,
        )) {
          const currentTier = sub?.plan ?? "free";
          const targetTier = PLAN_KEY_TO_TIER[planKey];
          const rank: Record<string, number> = { free: 0, budget: 1, sme: 2 };
          if ((rank[targetTier] ?? -1) < (rank[currentTier] ?? 99)) {
            await recordPaidIntentReconciliation(admin, {
              reference, userId, planKey,
              intentKind: "immediate_full",
              amountPesewas: Number(checkoutIntent.amount_pesewas),
              reason: "full_price_quote_would_reduce_current_tier_manual_review",
            });
            return permanentError("charge.success: paid quote requires reconciliation");
          }
          console.warn(`${WEBHOOK_LOG} full-price checkout snapshot safely rebased`, {
            reference, user: shortId(userId), currentTier, targetTier,
          });
          checkoutIntent.subscription_snapshot = sub ? subscriptionChargeSnapshot(sub) : null;
        }

        const now = new Date();
        const paymentTime = paystackPaymentDate(data as Record<string, unknown>, now);
        const trialEndAnchor = stacksOnTrial && sub?.trial_ends_at
          ? new Date(sub.trial_ends_at)
          : null;
        const periodCalculationTime = trialEndAnchor && trialEndAnchor > paymentTime
          ? trialEndAnchor
          : paymentTime;
        const keyCadence = planKey.endsWith("_yearly") ? "yearly" : planKey.endsWith("_quarterly") ? "quarterly" : "monthly";
        const period = standardChargePeriod(periodCalculationTime, keyCadence, {
          currentPeriodEnd: sub?.current_period_end,
          status: sub?.status,
          gracePeriodEnd: sub?.grace_period_end,
        });
        const nowISO = now.toISOString();
        const periodEnd = period.endIso;
        const pendingBillingResolved =
          sub?.pending_billing_cycle === keyCadence
            ? null
            : (sub?.pending_billing_cycle ?? null);

        const channel = (data?.channel as string) || "";
        const momoPhone = (metadata.momo_phone as string) || null;
        const momoProvider = (metadata.momo_provider as string) || null;

        let subCode = data?.subscription?.subscription_code as string | undefined;
        const planCode = chargePlanCode(data);
        // "momo" means renewed by hand: a card charge with no plan has nothing to renew it either.
        const paymentPreference = channel !== "mobile_money" && (planCode || subCode) ? "card" : "momo";
        const needsBinding = source === "intent" && paymentPreference === "card" && !!planCode;
        if (needsBinding && !subCode) {
          const since = Date.parse(String(checkoutIntent?.created_at)) - 60_000;
          subCode = (await findChargeSubscriptions(paystackSecretKey, data)).find((s) => s.createdAt >= since)?.code;
        }
        const custCode = data?.customer?.customer_code as string | undefined;

        const paystack_subscription_code =
          subCode ?? sub?.paystack_subscription_code ?? null;
        const paystack_plan_code = planCode ?? sub?.paystack_plan_code ?? null;
        const paystack_customer_id = custCode ?? sub?.paystack_customer_id ?? null;

        const successTransition = resolveSuccessfulChargeTransition({
          purchasedTier: tier,
          currentPlan: sub?.plan,
          trialEndsAt: sub?.trial_ends_at,
          trialIsActive: stacksOnTrial,
        });
        const subPlan = successTransition.plan;
        const subStatus = successTransition.status;

        if (stacksOnTrial) {
          console.log(`${WEBHOOK_LOG} Trial active — stacking`, {
            tier,
            user: shortId(userId),
          });
        } else {
          console.log(`${WEBHOOK_LOG} Immediate activation`, {
            tier,
            user: shortId(userId),
          });
        }

        const preserveCancel = sub?.cancel_at_period_end ?? false;

        console.log(`${WEBHOOK_LOG} charge.success upsert payload`, {
          user: shortId(userId),
          subPlan,
          subStatus,
          isTrialStacking: stacksOnTrial,
          periodEnd,
          paymentPreference,
          preserveCancel,
          paystack_subscription_code: paystack_subscription_code
            ? `${String(paystack_subscription_code).slice(0, 12)}…`
            : null,
          paystack_plan_code: paystack_plan_code ?? null,
          reference: reference ?? null,
        });

        const standardStatePatch = standardChargeStatePatch({
          plan: subPlan,
          status: subStatus,
          pendingTier: successTransition.pending_tier,
          pendingTierStartDate: successTransition.pending_tier_start_date,
          trialEndsAt: successTransition.trial_ends_at,
          periodStart: period.startIso,
          periodEnd,
          billingCycle: keyCadence,
          pendingBillingCycle: pendingBillingResolved,
          cancelAtPeriodEnd: preserveCancel,
          updatedAt: nowISO,
        });

        const { data: applyResult, error: applyErr } = await admin.rpc(
          "apply_paystack_subscription_charge_guarded",
          {
            p_reference: reference ?? null,
            p_user_id: userId,
            p_subscription_patch: {
              ...standardStatePatch,
              paystack_customer_id,
              paystack_subscription_code,
              paystack_plan_code,
              payment_preference: paymentPreference,
              momo_phone: momoPhone,
              momo_provider: momoProvider &&
                  ["mtn", "vod", "tgo"].includes(momoProvider)
                ? momoProvider
                : null,
              paid_period_evidence: {
                plan_key: planKey,
                billing_cycle: keyCadence,
                period_start: period.startIso,
                period_end: periodEnd,
                amount_pesewas: paidChargeAmount,
                currency: "GHS",
                source: source === "intent" ? "checkout_intent" : source === "momo_attempt" ? "momo_attempt" : "recurring_charge",
              },
              recurring_binding: source === "intent" && paymentPreference === "card" && subCode &&
                  /^SUB_[A-Za-z0-9]+$/.test(subCode)
                ? { subscription_code: subCode }
                : null,
              checkout_reservation_reference: checkoutReservationReference ?? reference,
            },
            p_expected_snapshot: sub ? subscriptionChargeSnapshot(sub) : null,
          },
        );

        if (applyErr) {
          console.error(`${WEBHOOK_LOG} Subscription apply failed`, {
            user: shortId(userId),
            message: applyErr.message,
            code: applyErr.code,
            details: applyErr.details,
            hint: applyErr.hint,
          });
          throw new Error(`Subscription apply failed: ${applyErr.message}`);
        }
        if (applyResult === "stale") {
          if (checkoutIntent) {
            await recordPaidIntentReconciliation(admin, {
              reference, userId, planKey,
              intentKind: String(checkoutIntent.intent_kind),
              amountPesewas: Number(checkoutIntent.amount_pesewas),
              reason: "atomic_subscription_snapshot_stale_retry_pending",
            });
          }
          throw new Error("Subscription snapshot is stale; retry webhook");
        }
        if (applyResult === "released") {
          await recordPaidIntentReconciliation(admin, {
            reference, userId, planKey,
            intentKind: String(checkoutIntent?.intent_kind ?? "immediate_full"),
            amountPesewas: Number(checkoutIntent?.amount_pesewas ?? paidChargeAmount),
            observedAmountPesewas: paidChargeAmount,
            observedCurrency: String(data?.currency ?? ""),
            reason: "paid_charge_on_released_checkout_intent_manual_review",
          });
          return permanentError("charge.success: checkout was released before settlement; reconciliation required");
        }
        await reconcileMomoByReference(admin, reference, userId, "success", event.data, null);
        if (applyResult === "duplicate") {
          console.log(`${WEBHOOK_LOG} charge.success duplicate reference, skip`, {
            reference: reference ?? null,
            user: shortId(userId),
          });
          break;
        }

        if (needsBinding && !subCode) {
          // Access is granted either way; without a binding this subscription needs a person.
          await recordPaidIntentReconciliation(admin, {
            reference, userId, planKey,
            intentKind: String(checkoutIntent?.intent_kind),
            amountPesewas: Number(checkoutIntent?.amount_pesewas),
            reason: "card_subscription_unbound_manual_review",
          });
        }

        console.log(`${WEBHOOK_LOG} charge.success upsert ok`, {
          user: shortId(userId),
          appliedReference: reference ?? null,
        });

        break;
      }

      case "charge.failed": {
        const data = event.data;
        const reference = typeof data?.reference === "string" ? data.reference : "";
        if (!reference.trim()) return permanentError("charge.failed: missing reference");

        const { data: alreadyApplied, error: appliedError } = await admin
          .from("paystack_applied_charges")
          .select("reference")
          .eq("reference", reference)
          .maybeSingle();
        if (appliedError) throw new Error(`Failed-charge idempotency lookup failed: ${appliedError.message}`);
        if (alreadyApplied) {
          console.log(`${WEBHOOK_LOG} charge.failed ignored for applied reference`, { reference });
          break;
        }

        let userId: string | undefined;
        let failureSource: "intent" | "momo_attempt" | "recurring" | null = null;
        let failureReservationReference: string | undefined;
        const { data: intent, error: intentError } = await admin
          .from("paystack_checkout_intents")
          .select("user_id")
          .eq("reference", reference)
          .maybeSingle();
        if (intentError) throw new Error(`Failed checkout-intent lookup failed: ${intentError.message}`);
        if (intent) {
          userId = String(intent.user_id);
          failureSource = "intent";
        }

        if (!userId) {
          const { data: momoAttempt, error: momoError } = await admin
            .from("momo_charge_attempts")
            .select("user_id, idempotency_key")
            .eq("paystack_reference", reference)
            .maybeSingle();
          if (momoError) throw new Error(`Failed MoMo-attempt lookup failed: ${momoError.message}`);
          if (momoAttempt) {
            userId = String(momoAttempt.user_id);
            failureSource = "momo_attempt";
            failureReservationReference = String(momoAttempt.idempotency_key);
          }
        }

        if (!userId) {
          const subscriptionCode = (data?.subscription as Record<string, unknown> | undefined)?.subscription_code;
          if (typeof subscriptionCode === "string" && subscriptionCode) {
            const recurringUserId = await recurringBindingOwner(admin, subscriptionCode);
            if (recurringUserId) {
              userId = recurringUserId;
              failureSource = "recurring";
            }
          }
        }

        if (!userId) {
          console.log(`${WEBHOOK_LOG} charge.failed ignored: reference has no server binding`, { reference });
          break;
        }

        if (failureSource !== "recurring") {
          await reconcileMomoByReference(admin, reference, userId, "failed", event.data,
            (data?.gateway_response as string) || "charge.failed");
          const { error: releaseError } = await admin.rpc("release_subscription_checkout", {
            p_user_id: userId,
            p_reference: failureReservationReference ?? reference,
          });
          if (releaseError) throw new Error(`Failed checkout reservation release: ${releaseError.message}`);
          console.log(`${WEBHOOK_LOG} charge.failed recorded without changing subscription`, {
            source: failureSource,
            user: shortId(userId),
            reference,
          });
          break;
        }

        const subscriptionCode = (data?.subscription as Record<string, unknown> | undefined)?.subscription_code;
        const failedAtValue = data?.created_at ?? data?.transaction_date;
        const failedAtMs = typeof failedAtValue === "string" ? Date.parse(failedAtValue) : Number.NaN;

        const { data: sub, error: subFailFetchErr } = await admin
          .from("subscriptions")
          .select("status, plan, grace_period_days, updated_at, current_period_end, paystack_subscription_code")
          .eq("user_id", userId)
          .maybeSingle();
        if (subFailFetchErr) throw new Error(`charge.failed subscription fetch failed: ${subFailFetchErr.message}`);

        const currentPeriodEndMs = sub?.current_period_end ? Date.parse(sub.current_period_end) : Number.NaN;
        const updatedAtMs = sub?.updated_at ? Date.parse(sub.updated_at) : Number.NaN;
        if (
          !sub ||
          typeof subscriptionCode !== "string" ||
          subscriptionCode !== sub.paystack_subscription_code ||
          !Number.isFinite(failedAtMs) ||
          !Number.isFinite(currentPeriodEndMs) ||
          currentPeriodEndMs > failedAtMs ||
          (Number.isFinite(updatedAtMs) && updatedAtMs > failedAtMs)
        ) {
          console.log(`${WEBHOOK_LOG} charge.failed ignored: not the current due renewal`, {
            user: shortId(userId), reference,
          });
          break;
        }

        const failedTransition = resolveFailedChargeTransition(sub
          ? {
            plan: sub.plan,
            status: sub.status,
            gracePeriodDays: sub.grace_period_days,
            nowIso: new Date().toISOString(),
          }
          : null);

        if (failedTransition.kind === "no_subscription" || failedTransition.kind === "free_tier" || failedTransition.kind === "status_unchanged") {
          await reconcileMomoByReference(admin, reference, userId, "failed", event.data,
            (data?.gateway_response as string) || "charge.failed");
          console.log(`${WEBHOOK_LOG} charge.failed no subscription transition`, {
            user: shortId(userId), kind: failedTransition.kind,
          });
          break;
        }

        const { data: updated, error: upErr } = await admin
          .from("subscriptions")
          .update(failedTransition.patch)
          .eq("user_id", userId)
          .eq("updated_at", sub.updated_at)
          .eq("status", sub.status)
          .eq("current_period_end", sub.current_period_end)
          .eq("paystack_subscription_code", subscriptionCode)
          .in("status", ["active", "pending_payment"])
          .select("user_id")
          .maybeSingle();
        if (upErr) throw new Error(`charge.failed conditional update: ${upErr.message}`);
        if (!updated) {
          console.log(`${WEBHOOK_LOG} charge.failed ignored after concurrent subscription change`, {
            user: shortId(userId), reference,
          });
          break;
        }
        await reconcileMomoByReference(admin, reference, userId, "failed", event.data,
          (data?.gateway_response as string) || "charge.failed");
        console.log(`${WEBHOOK_LOG} charge.failed → grace_period`, { user: shortId(userId) });
        break;
      }

      case "invoice.payment_failed": {
        const data = event.data;
        const subscription = data?.subscription && typeof data.subscription === "object"
          ? data.subscription as Record<string, unknown>
          : null;
        const subscriptionCode = typeof subscription?.subscription_code === "string"
          ? subscription.subscription_code
          : "";
        if (!subscriptionCode) return permanentError("invoice.payment_failed: missing subscription_code");
        const ownerId = await recurringBindingOwner(admin, subscriptionCode);
        if (!ownerId) return permanentError("invoice.payment_failed: no verified recurring binding");
        const { data: sub, error: lookupError } = await admin.from("subscriptions")
          .select("user_id, plan, status, payment_preference, cancel_at_period_end, grace_period_days, current_period_end, updated_at")
          .eq("user_id", ownerId)
          .eq("paystack_subscription_code", subscriptionCode)
          .maybeSingle();
        if (lookupError) throw new Error(`invoice.payment_failed lookup failed: ${lookupError.message}`);
        if (!sub) return permanentError("invoice.payment_failed: subscription not found");
        const invoiceCode = typeof data?.invoice_code === "string" ? data.invoice_code : "";
        if (!invoiceCode) return permanentError("invoice.payment_failed: missing invoice_code");
        const invoiceResponse = await fetch(
          `https://api.paystack.co/subscription/${encodeURIComponent(subscriptionCode)}`,
          { headers: { Authorization: `Bearer ${paystackSecretKey}` }, signal: AbortSignal.timeout(10_000) },
        );
        const currentProviderState = await invoiceResponse.json().catch(() => null);
        const latestInvoice = currentProviderState?.data?.most_recent_invoice;
        if (!invoiceResponse.ok || currentProviderState?.status !== true) {
          throw new Error("Paystack latest invoice verification failed");
        }
        if (currentProviderState?.data?.subscription_code !== subscriptionCode ||
          latestInvoice?.invoice_code !== invoiceCode || !["failed", "attention"].includes(latestInvoice?.status)) {
          console.log(`${WEBHOOK_LOG} invoice.payment_failed ignored: event is not the current failed invoice`, {
            user: shortId(ownerId),
          });
          break;
        }
        await recordPaymentLifecycleEvent(admin, {
          eventType,
          data: data as Record<string, unknown>,
          rawBody,
          userId: ownerId,
          reference: invoiceCode,
        });
        if (sub.payment_preference !== "card" || sub.status !== "active" || sub.cancel_at_period_end) break;
        const now = new Date().toISOString();
        let failUpdate = admin.from("subscriptions").update({
          status: "grace_period",
          last_payment_failed_at: now,
          grace_period_end: new Date(Date.now() + (sub.grace_period_days ?? 5) * 86400000).toISOString(),
          updated_at: now,
        }).eq("user_id", sub.user_id)
          .eq("paystack_subscription_code", subscriptionCode)
          .eq("status", "active")
          .eq("updated_at", sub.updated_at)
          .eq("cancel_at_period_end", false);
        failUpdate = sub.current_period_end === null
          ? failUpdate.is("current_period_end", null)
          : failUpdate.eq("current_period_end", sub.current_period_end);
        const { data: changed, error: failError } = await failUpdate.select("user_id");
        if (failError) throw new Error(`invoice.payment_failed update failed: ${failError.message}`);
        if (!changed?.length) console.log(`${WEBHOOK_LOG} invoice.payment_failed ignored after concurrent change`);
        break;
      }

      case "subscription.disable": {
        const data = event.data;
        const subscriptionCode = data?.subscription_code as string;

        console.log(`${WEBHOOK_LOG} subscription.disable`, {
          subscriptionCode: subscriptionCode
            ? `${subscriptionCode.slice(0, 14)}…`
            : null,
        });

        if (!subscriptionCode) {
          return permanentError("subscription.disable: missing subscription_code");
        }

        const ownerId = await recurringBindingOwner(admin, subscriptionCode);
        if (!ownerId) return permanentError("subscription.disable: no verified recurring binding");
        const providerSubscriptionResponse = await fetch(
          `https://api.paystack.co/subscription/${encodeURIComponent(subscriptionCode)}`,
          { headers: { Authorization: `Bearer ${paystackSecretKey}` }, signal: AbortSignal.timeout(10_000) },
        );
        const providerSubscription = await providerSubscriptionResponse.json().catch(() => null);
        if (!providerSubscriptionResponse.ok || providerSubscription?.status !== true) {
          throw new Error("Paystack subscription state verification failed");
        }
        if (providerSubscription?.data?.subscription_code !== subscriptionCode ||
          !["cancelled", "completed", "complete", "disabled"].includes(providerSubscription?.data?.status)) {
          console.log(`${WEBHOOK_LOG} subscription.disable ignored: provider subscription is not disabled`);
          break;
        }

        const { data: sub, error: findErr } = await admin
          .from("subscriptions")
          .select(
            "user_id, cancel_at_period_end, pending_tier, grace_period_days, plan, payment_preference, status, updated_at, current_period_end"
          )
          .eq("user_id", ownerId)
          .eq("paystack_subscription_code", subscriptionCode)
          .maybeSingle();

        if (findErr) {
          console.error(`${WEBHOOK_LOG} subscription.disable lookup failed`, {
            message: findErr.message,
            code: findErr.code,
          });
          throw new Error(`subscription.disable lookup: ${findErr.message}`);
        }
        if (!sub) {
          return permanentError(`subscription.disable: sub ${subscriptionCode} not found`);
        }

        // Access now comes from a Mobile Money payment; ending the old card plan must not touch it.
        if (sub.payment_preference === "momo") break;

        const userId = sub.user_id;
        const now = new Date().toISOString();
        if (sub.payment_preference === "card" && sub.current_period_end && Date.parse(sub.current_period_end) > Date.now() && !sub.cancel_at_period_end) {
          const { data: scheduled, error: scheduleError } = await admin.from("subscriptions").update({
            cancel_at_period_end: true,
            pending_tier: "free",
            pending_tier_start_date: sub.current_period_end,
            updated_at: now,
          }).eq("user_id", userId)
            .eq("paystack_subscription_code", subscriptionCode)
            .eq("updated_at", sub.updated_at)
            .eq("status", sub.status)
            .eq("current_period_end", sub.current_period_end)
            .select("user_id");
          if (scheduleError) throw new Error(`subscription.disable cancel schedule failed: ${scheduleError.message}`);
          if (!scheduled?.length) console.log(`${WEBHOOK_LOG} subscription.disable cancellation schedule ignored after concurrent change`);
          break;
        }
        if (sub.cancel_at_period_end && sub.current_period_end && Date.parse(sub.current_period_end) > Date.now()) {
          console.log(`${WEBHOOK_LOG} subscription.disable confirmed cancellation; paid access remains through period end`, {
            user: shortId(userId),
          });
          break;
        }

        console.log(`${WEBHOOK_LOG} subscription.disable matched row`, {
          user: shortId(userId),
          plan: sub.plan,
          status: sub.status,
          cancel_at_period_end: sub.cancel_at_period_end,
        });

        const transition = resolveSubscriptionDisableTransition({
          cancelAtPeriodEnd: sub.cancel_at_period_end,
          pendingTier: sub.pending_tier,
          plan: sub.plan,
          status: sub.status,
        }, now, sub.grace_period_days, sub.payment_preference);

        if (transition.kind === "scheduled_downgrade") {
          const newTier = transition.newTier;
          console.log(`${WEBHOOK_LOG} Scheduled downgrade`, {
            user: shortId(userId),
            newTier,
          });

          let subUpdate = admin.from("subscriptions")
            .update(transition.patch)
            .eq("user_id", userId)
            .eq("paystack_subscription_code", subscriptionCode)
            .eq("updated_at", sub.updated_at)
            .eq("status", sub.status);
          subUpdate = sub.current_period_end === null
            ? subUpdate.is("current_period_end", null)
            : subUpdate.eq("current_period_end", sub.current_period_end);
          const { error: subError } = await subUpdate;

          if (subError) {
            console.error(`${WEBHOOK_LOG} Scheduled downgrade failed`, {
              user: shortId(userId),
              message: subError.message,
            });
            throw new Error(`Scheduled downgrade failed: ${subError.message}`);
          }
          console.log(`${WEBHOOK_LOG} Scheduled downgrade ok`, { user: shortId(userId) });
        } else if (transition.kind === "grace_period") {
          const graceDays = sub.grace_period_days ?? 5;
          console.log(`${WEBHOOK_LOG} subscription.disable → grace_period`, {
            user: shortId(userId),
            graceDays,
          });

          let subUpdate = admin.from("subscriptions")
            .update(transition.patch)
            .eq("user_id", userId)
            .eq("paystack_subscription_code", subscriptionCode)
            .eq("updated_at", sub.updated_at)
            .eq("status", sub.status);
          subUpdate = sub.current_period_end === null
            ? subUpdate.is("current_period_end", null)
            : subUpdate.eq("current_period_end", sub.current_period_end);
          const { error: subError } = await subUpdate;

          if (subError) {
            console.error(`${WEBHOOK_LOG} Grace start failed`, {
              user: shortId(userId),
              message: subError.message,
            });
            throw new Error(`Grace start failed: ${subError.message}`);
          }
          console.log(`${WEBHOOK_LOG} Grace start ok`, { user: shortId(userId) });
        } else {
          console.log(`${WEBHOOK_LOG} subscription.disable no-op`, {
            user: shortId(userId),
            plan: sub.plan,
            status: sub.status,
          });
        }
        break;
      }

      case "subscription.not_renew": {
        const subscriptionCode = typeof event.data?.subscription_code === "string"
          ? event.data.subscription_code
          : "";
        if (!subscriptionCode) return permanentError("subscription.not_renew: missing subscription_code");
        const ownerId = await recurringBindingOwner(admin, subscriptionCode);
        if (!ownerId) return permanentError("subscription.not_renew: no verified recurring binding");
        const providerSubscriptionResponse = await fetch(
          `https://api.paystack.co/subscription/${encodeURIComponent(subscriptionCode)}`,
          { headers: { Authorization: `Bearer ${paystackSecretKey}` }, signal: AbortSignal.timeout(10_000) },
        );
        const providerSubscription = await providerSubscriptionResponse.json().catch(() => null);
        if (!providerSubscriptionResponse.ok || providerSubscription?.status !== true) {
          throw new Error("Paystack subscription state verification failed");
        }
        if (providerSubscription?.data?.subscription_code !== subscriptionCode ||
          providerSubscription?.data?.status !== "non-renewing") {
          console.log(`${WEBHOOK_LOG} subscription.not_renew ignored: provider subscription is not non-renewing`);
          break;
        }
        const { data: sub, error: readError } = await admin.from("subscriptions")
          .select("user_id, plan, status, payment_preference, current_period_end, updated_at")
          .eq("user_id", ownerId)
          .eq("paystack_subscription_code", subscriptionCode)
          .maybeSingle();
        if (readError) throw new Error(`subscription.not_renew lookup failed: ${readError.message}`);
        if (!sub) return permanentError("subscription.not_renew: subscription not found");
        const periodEnd = typeof sub.current_period_end === "string" ? sub.current_period_end : null;
        const notRenewTransition = resolveNotRenewTransition({
          status: sub.status,
          paymentPreference: sub.payment_preference,
          currentPeriodEnd: periodEnd,
          nowIso: new Date().toISOString(),
        });
        if (notRenewTransition.kind === "noop") break;
        const { data: updated, error: updateError } = await admin.from("subscriptions").update(notRenewTransition.patch)
          .eq("user_id", sub.user_id)
          .eq("paystack_subscription_code", subscriptionCode)
          .eq("status", sub.status)
          .eq("updated_at", sub.updated_at)
          .eq("current_period_end", periodEnd)
          .select("user_id");
        if (updateError) throw new Error(`subscription.not_renew update failed: ${updateError.message}`);
        if (!updated?.length) console.log(`${WEBHOOK_LOG} subscription.not_renew ignored after concurrent change`);
        break;
      }

      case "refund.pending":
      case "refund.processing":
      case "refund.processed":
      case "refund.failed":
      case "charge.dispute.create":
      case "charge.dispute.remind":
      case "charge.dispute.resolve": {
        if (!evData) return permanentError(`${eventType}: missing event data`);
        await recordPaymentLifecycleEvent(admin, {
          eventType,
          data: evData,
          rawBody,
        });
        console.log(`${WEBHOOK_LOG} payment lifecycle event recorded (record-only)`, {
          eventType,
          reference: typeof evData.reference === "string" ? evData.reference : null,
        });
        break;
      }

      default:
        console.log(`${WEBHOOK_LOG} Unhandled event`, {
          eventType,
          preview: safePreview(event.data, 400),
        });
    }

    console.log(`${WEBHOOK_LOG} handler complete`, { eventType });
    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error(`${WEBHOOK_LOG} Transient error`, {
      err: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
    return new Response(JSON.stringify({ error: "Internal error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
