/**
 * Initiate Paystack Mobile Money charge (Ghana).
 * Auth: Bearer JWT — verified via supabase.auth.getUser (anon key).
 * Idempotency: client UUID in momo_charge_attempts.
 *
 * Does not set subscriptions.status = pending_payment (webhook is source of truth).
 * Subscription state changes only after verified atomic charge application.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  resolveCustomerDisplayName,
  splitDisplayName,
} from "../_shared/customerDisplayName.ts";
import { PLAN_KEY_TO_TIER, PLAN_MOMO_CHARGE } from "../_shared/plans.ts";
import { blockedByLiveCard } from "../_shared/paystackLookups.ts";
import { hasRetainedPlanIdentity, resolveContractedPrice } from "../_shared/contractedPrice.ts";
import {
  canRetireNeverSubmittedMomoAttempt,
  recoverStaleMomoAttempt,
  type LegacyMomoAttemptCandidate,
} from "../_shared/momoAttemptRecovery.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type MomoProvider = "mtn" | "vod" | "tgo";

const LOG = "[paystack-momo-charge]";

function maskPhone(digits: string): string {
  if (digits.length < 5) return "***";
  return `${digits.slice(0, 3)}…${digits.slice(-2)}`;
}

function safeJsonPreview(value: unknown, maxChars = 1800): string {
  try {
    const s = JSON.stringify(value);
    if (s.length <= maxChars) return s;
    return `${s.slice(0, maxChars)}…(truncated,len=${s.length})`;
  } catch {
    return String(value);
  }
}

async function createRequestFingerprint(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function normalizeGhanaPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (!digits.length) return null;
  if (digits.startsWith("233")) {
    const rest = digits.slice(3).replace(/^0+/, "");
    if (rest.length < 9) return null;
    return `0${rest}`;
  }
  if (digits.startsWith("0") && digits.length >= 10) return digits.slice(0, 10);
  if (digits.length === 9) return `0${digits}`;
  return null;
}

function detectProvider(normalized: string): MomoProvider | null {
  if (normalized.length < 3) return null;
  const prefix3 = normalized.slice(0, 3);
  const prefix2 = normalized.slice(0, 2);
  if (["024", "054", "055", "059", "023", "053"].includes(prefix3)) return "mtn";
  if (["020", "050"].includes(prefix3)) return "vod";
  if (["027", "057", "026", "056"].includes(prefix3)) return "tgo";
  if (["24", "54", "55", "59", "23", "53"].includes(prefix2)) return "mtn";
  return null;
}

function resolveProvider(
  phone: string,
  override: string | undefined
): MomoProvider | null {
  const o = override?.toLowerCase().trim();
  if (o === "mtn" || o === "vod" || o === "tgo") return o;
  if (o === "atl" || o === "airteltigo") return "tgo";
  return detectProvider(phone);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    console.warn(`${LOG} reject method=${req.method}`);
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  console.log(`${LOG} POST begin`);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");

    console.log(`${LOG} env`, {
      hasSupabaseUrl: !!supabaseUrl,
      hasAnonKey: !!anonKey,
      hasServiceRoleKey: !!serviceRoleKey,
      hasPaystackSecretKey: !!paystackSecretKey,
    });

    if (!supabaseUrl || !anonKey || !serviceRoleKey || !paystackSecretKey) {
      console.error(`${LOG} FATAL missing env`);
      return new Response(JSON.stringify({ error: "Server misconfigured" }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authHeader = req.headers.get("authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      console.warn(`${LOG} 401 missing Bearer`);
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
      console.warn(`${LOG} 401 getUser`, {
        message: authError?.message ?? null,
        hasUser: !!userData?.user,
      });
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = userData.user.id;
    console.log(`${LOG} auth ok userId=${userId}`);

    const body = await req.json().catch((e) => {
      console.warn(`${LOG} JSON parse failed`, e instanceof Error ? e.message : e);
      return {};
    });
    const planKey = body?.plan_key as string;
    const idempotencyKey = body?.idempotency_key as string;
    const phoneRaw = body?.phone as string;
    const providerOverride = body?.provider_override as string | undefined;

    console.log(`${LOG} body`, {
      planKey: planKey ?? null,
      planKeyValid: !!(planKey && PLAN_MOMO_CHARGE[planKey]),
      idempotencyKey: idempotencyKey
        ? `${String(idempotencyKey).slice(0, 8)}…`
        : null,
      phoneRawLen: phoneRaw?.length ?? 0,
      providerOverride: providerOverride ?? null,
    });

    if (
      !planKey ||
      !PLAN_MOMO_CHARGE[planKey] ||
      !idempotencyKey ||
      !phoneRaw
    ) {
      console.warn(`${LOG} 400 invalid body`, {
        hasPlanKey: !!planKey,
        inPlanMap: !!(planKey && PLAN_MOMO_CHARGE[planKey]),
        hasIdempotencyKey: !!idempotencyKey,
        hasPhone: !!phoneRaw,
      });
      return new Response(
        JSON.stringify({
          error:
            "Invalid body: require plan_key, phone, idempotency_key (UUID)",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const normalized = normalizeGhanaPhone(phoneRaw);
    if (!normalized) {
      console.warn(`${LOG} 400 invalid phone`, {
        digitsLen: phoneRaw.replace(/\D/g, "").length,
      });
      return new Response(JSON.stringify({ error: "Invalid phone number" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log(`${LOG} phone normalized=${maskPhone(normalized)}`);

    const provider = resolveProvider(normalized, providerOverride);
    if (!provider) {
      console.warn(`${LOG} 400 unknown provider`, {
        prefix3: normalized.slice(0, 3),
        override: providerOverride ?? null,
      });
      return new Response(
        JSON.stringify({
          error:
            "Could not detect MoMo provider; pass provider_override (mtn, vod, tgo)",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    console.log(`${LOG} provider=${provider}`);

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: existing } = await admin
      .from("momo_charge_attempts")
      .select("idempotency_key,status,paystack_reference,paystack_response,error_message,request_fingerprint,amount_pesewas")
      .eq("idempotency_key", idempotencyKey)
      .eq("user_id", userId)
      .maybeSingle();

    const requestFingerprint = await createRequestFingerprint(
      paystackSecretKey,
      `${planKey}|${normalized}|${provider}`,
    );
    if (existing && existing.request_fingerprint !== requestFingerprint) {
      console.warn(`${LOG} idempotency key reused with different or legacy request details`, {
        reference: existing.paystack_reference,
        hasStoredFingerprint: !!existing.request_fingerprint,
      });
      return new Response(JSON.stringify({ error: "This charge attempt cannot be changed or safely replayed" }), {
        status: 409,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const momoAttemptRecoveryRepository = {
      async findPending(ownerId: string) {
        const { data, error } = await admin.from("momo_charge_attempts")
          .select("idempotency_key,status,request_fingerprint,amount_pesewas,paystack_reference")
          .eq("user_id", ownerId).eq("status", "pending").limit(1).maybeSingle();
        return { attempt: data, failed: !!error };
      },
      async findFailedWithoutProviderReference(ownerId: string) {
        const { data: reservation, error: reservationError } = await admin
          .from("subscription_checkout_reservations")
          .select("reference")
          .eq("user_id", ownerId).eq("channel", "momo").eq("status", "reserved")
          .maybeSingle();
        if (reservationError) return { attempt: null, failed: true };
        if (!reservation?.reference) return { attempt: null, failed: false };
        const { data, error } = await admin.from("momo_charge_attempts")
          .select("idempotency_key,status,request_fingerprint,amount_pesewas,paystack_reference")
          .eq("user_id", ownerId).eq("idempotency_key", reservation.reference)
          .eq("status", "failed").is("amount_pesewas", null)
          .is("paystack_reference", null).limit(1).maybeSingle();
        return { attempt: data, failed: !!error };
      },
      async retirePending(ownerId: string, attempt: LegacyMomoAttemptCandidate) {
        const { data, error } = await admin.from("momo_charge_attempts")
          .update({ status: "failed", error_message: "legacy_pre_submit_attempt_retired", updated_at: new Date().toISOString() })
          .eq("idempotency_key", attempt.idempotency_key).eq("user_id", ownerId)
          .eq("status", "pending").eq("request_fingerprint", attempt.request_fingerprint)
          .is("amount_pesewas", null).is("paystack_reference", null)
          .select("idempotency_key").maybeSingle();
        return { updated: !!data, failed: !!error };
      },
      async releaseReservation(ownerId: string, key: string) {
        const { error } = await admin.rpc("release_subscription_checkout", { p_user_id: ownerId, p_reference: key });
        return { failed: !!error };
      },
    };
    if (existing && canRetireNeverSubmittedMomoAttempt(existing, requestFingerprint)) {
      const recovered = await recoverStaleMomoAttempt(userId, momoAttemptRecoveryRepository, existing);
      if (recovered.kind === "error") return new Response(JSON.stringify({ error: "Could not release legacy charge reservation" }), {
        status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      if (recovered.kind === "changed") return new Response(JSON.stringify({ error: "charge_attempt_changed_retry" }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      if (recovered.kind === "retired" && recovered.wasPending) {
        return new Response(JSON.stringify({ error: "legacy_attempt_retired_retry_with_new_key" }), {
          status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    } else if (!existing) {
      const recovered = await recoverStaleMomoAttempt(userId, momoAttemptRecoveryRepository);
      if (recovered.kind === "blocked") return new Response(JSON.stringify({ error: "charge_already_pending" }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      if (recovered.kind === "changed") return new Response(JSON.stringify({ error: "charge_attempt_changed_retry" }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      if (recovered.kind === "error") return new Response(JSON.stringify({ error: "Could not release legacy charge reservation" }), {
        status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: currentSubscription, error: currentSubscriptionError } = await admin.from("subscriptions")
      .select("plan,status,billing_cycle,pending_billing_cycle,current_period_start,current_period_end,next_billing_date,updated_at")
      .eq("user_id", userId).maybeSingle();
    if (currentSubscriptionError) return new Response(JSON.stringify({ error: "Could not verify subscription state" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
    const cadence = planKey.endsWith("_yearly") ? "yearly" : planKey.endsWith("_quarterly") ? "quarterly" : "monthly";
    let isSameContractRenewal = currentSubscription?.plan === PLAN_KEY_TO_TIER[planKey] &&
      (currentSubscription?.pending_billing_cycle
        ? currentSubscription.pending_billing_cycle === cadence
        : currentSubscription?.billing_cycle === cadence) &&
      ["active", "grace_period", "expired"].includes(String(currentSubscription.status));
    if (!isSameContractRenewal && currentSubscription?.status === "expired" && currentSubscription.plan === "free") {
      isSameContractRenewal = await hasRetainedPlanIdentity(admin, userId, planKey, currentSubscription.pending_billing_cycle ?? currentSubscription.billing_cycle);
    }
    const isPaidSubscription = currentSubscription &&
      ["budget", "sme"].includes(String(currentSubscription.plan)) &&
      ["active", "grace_period", "expired", "pending_payment", "trial"].includes(String(currentSubscription.status));
    if (isPaidSubscription && !isSameContractRenewal && !existing) {
      return new Response(JSON.stringify({ error: "use_billing_quote" }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    let selectedAmount = PLAN_MOMO_CHARGE[planKey].amount_pesewas;
    if (isSameContractRenewal && !existing && currentSubscription) {
      const status = String(currentSubscription?.status);
      const nextBilling = currentSubscription?.next_billing_date
        ? Date.parse(currentSubscription.next_billing_date)
        : Number.NaN;
      const periodEnd = currentSubscription?.current_period_end
        ? Date.parse(currentSubscription.current_period_end)
        : Number.NaN;
      const dueWindowEnd = Date.now() + 3 * 24 * 60 * 60 * 1000;
      const periodEnded = Number.isFinite(periodEnd) && periodEnd <= Date.now();
      const renewalDue = status !== "active" || periodEnded ||
        (Number.isFinite(nextBilling) && nextBilling <= dueWindowEnd);
      if (!renewalDue) return new Response(JSON.stringify({ error: "renewal_not_due" }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      const contract = await resolveContractedPrice(admin, {
        userId, planKey,
        ...(currentSubscription.plan === PLAN_KEY_TO_TIER[planKey]
          ? { periodStart: currentSubscription.current_period_start, periodEnd: currentSubscription.current_period_end }
          : {}),
      });
      if (!contract) return new Response(JSON.stringify({ error: "use_billing_quote" }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      selectedAmount = contract.amount_pesewas;
    }

    if (!existing) {
      const { data: subscription, error: subscriptionError } = await admin.from("subscriptions")
        .select("status, pending_tier")
        .eq("user_id", userId)
        .maybeSingle();
      if (subscriptionError) return new Response(JSON.stringify({ error: "Could not verify subscription state" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      if (subscription?.status === "trial" &&
        (subscription.pending_tier === "budget" || subscription.pending_tier === "sme")) {
        return new Response(JSON.stringify({ error: "trial_payment_already_scheduled" }), {
          status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const blocked = await blockedByLiveCard(admin, paystackSecretKey, userId);
      if (blocked) {
        return new Response(JSON.stringify({ error: blocked }), {
          status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const nowIso = new Date().toISOString();
      const [{ data: activeCardIntent, error: activeCardIntentError }] = await Promise.all([
        admin.from("paystack_checkout_intents").select("reference")
          .eq("user_id", userId).is("consumed_at", null).is("released_at", null)
          .gt("expires_at", nowIso).limit(1).maybeSingle(),
      ]);
      if (activeCardIntentError) return new Response(JSON.stringify({ error: "Could not reserve charge" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      if (activeCardIntent) return new Response(JSON.stringify({ error: "charge_already_pending" }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (existing?.status === "pending" && existing.paystack_reference) {
      const lookup = await fetch(
        `https://api.paystack.co/charge/${encodeURIComponent(existing.paystack_reference)}`,
        { headers: { Authorization: `Bearer ${paystackSecretKey}` } },
      );
      const lookupData = await lookup.json().catch(() => null);
      if (lookup.ok && lookupData?.status && lookupData.data?.reference === existing.paystack_reference) {
        console.log(`${LOG} recovered provider charge`, { reference: existing.paystack_reference });
        await admin.from("momo_charge_attempts")
          .update({ paystack_response: lookupData, updated_at: new Date().toISOString() })
          .eq("idempotency_key", idempotencyKey)
          .eq("user_id", userId)
          .eq("paystack_reference", existing.paystack_reference)
          .eq("status", "pending");
        return new Response(JSON.stringify({
          outcome: "pending", reference: existing.paystack_reference, cached: true,
        }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const notFound = lookup.status === 404 || /not found|does not exist/i.test(String(lookupData?.message ?? ""));
      if (!notFound) {
        console.warn(`${LOG} provider reference lookup unavailable`, {
          status: lookup.status, reference: existing.paystack_reference,
        });
        return new Response(JSON.stringify({ error: "Could not confirm the pending charge; retry shortly" }), {
          status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    if (existing?.status === "success") {
      console.log(`${LOG} idempotency cache success`, {
        reference: existing.paystack_reference,
      });
      return new Response(
        JSON.stringify({
          outcome: "success",
          reference: existing.paystack_reference,
          cached: true,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (existing?.status === "failed") {
      console.log(`${LOG} idempotency cache failed`, {
        reference: existing.paystack_reference,
        message: existing.error_message,
      });
      return new Response(
        JSON.stringify({
          outcome: "failed",
          reference: existing.paystack_reference,
          message: existing.error_message,
          cached: true,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const planConfig = PLAN_MOMO_CHARGE[planKey];
    const billingCycle = cadence;

    const { data: profile } = await admin
      .from("profiles")
      .select("email")
      .eq("id", userId)
      .single();

    const email =
      profile?.email ||
      userData.user.email ||
      `${userId}@cediwise.phone`;

    const emailSource = profile?.email
      ? "profile"
      : userData.user.email
        ? "auth_user"
        : "synthetic";

    const displayName = await resolveCustomerDisplayName(admin, userId);

    console.log(`${LOG} charge context`, {
      planKey,
      billingCycle,
      amountPesewas: planConfig.amount_pesewas,
      emailSource,
      emailDomain: email.includes("@") ? email.split("@")[1] : "?",
      hasCustomerDisplayName: !!displayName,
    });

    if (!existing) {
      const reservationExpiry = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      const { data: reservation, error: reservationError } = await admin.rpc("reserve_subscription_checkout", {
        p_user_id: userId,
        p_reference: idempotencyKey,
        p_channel: "momo",
        p_plan_key: planKey,
        p_expires_at: reservationExpiry,
      });
      if (reservationError) return new Response(JSON.stringify({ error: "Could not reserve charge" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      if (reservation !== "reserved") return new Response(JSON.stringify({ error: reservation }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      const { data: lockedSubscription, error: lockedSubscriptionError } = await admin.from("subscriptions")
        .select("plan,status,billing_cycle,pending_billing_cycle,updated_at")
        .eq("user_id", userId).maybeSingle();
      if (lockedSubscriptionError || lockedSubscription?.updated_at !== currentSubscription?.updated_at ||
        lockedSubscription?.plan !== currentSubscription?.plan || lockedSubscription?.status !== currentSubscription?.status ||
        lockedSubscription?.billing_cycle !== currentSubscription?.billing_cycle ||
        lockedSubscription?.pending_billing_cycle !== currentSubscription?.pending_billing_cycle) {
        await admin.rpc("release_subscription_checkout", { p_user_id: userId, p_reference: idempotencyKey });
        return new Response(JSON.stringify({ error: "subscription_changed_refresh_quote" }), {
          status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      console.log(`${LOG} idempotency insert new row`);
      const { error: insErr } = await admin.from("momo_charge_attempts").insert({
        idempotency_key: idempotencyKey,
        user_id: userId,
        plan_key: planKey,
        request_fingerprint: requestFingerprint,
        amount_pesewas: selectedAmount,
        status: "pending",
      });
      if (insErr) {
        await admin.rpc("release_subscription_checkout", { p_user_id: userId, p_reference: idempotencyKey });
        console.error(`${LOG} idempotency insert failed`, insErr);
        return new Response(JSON.stringify({ error: insErr.code === "23505" ? "charge_already_pending" : "Could not start charge" }), {
          status: insErr.code === "23505" ? 409 : 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    } else {
      console.log(`${LOG} idempotency retry pending row (no reference yet)`);
    }

    const chargeAmount = existing ? Number(existing.amount_pesewas) : selectedAmount;
    if (!Number.isSafeInteger(chargeAmount) || chargeAmount <= 0) {
      return new Response(JSON.stringify({ error: "charge_requires_reconciliation" }), { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const reference = existing?.paystack_reference ?? `cedi_momo_${crypto.randomUUID()}`;
    if (!existing?.paystack_reference) {
      const { data: boundAttempt, error: bindError } = await admin
        .from("momo_charge_attempts")
        .update({ paystack_reference: reference, updated_at: new Date().toISOString() })
        .eq("idempotency_key", idempotencyKey)
        .eq("user_id", userId)
        .eq("status", "pending")
        .eq("request_fingerprint", requestFingerprint)
        .is("paystack_reference", null)
        .select("idempotency_key")
        .maybeSingle();
      if (bindError || !boundAttempt) {
        console.error(`${LOG} reference binding failed`, bindError?.message ?? "attempt not bindable");
        return new Response(JSON.stringify({ error: "Could not securely bind charge reference" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    const paystackPayload: Record<string, unknown> = {
      email,
      reference,
      amount: chargeAmount,
      currency: "GHS",
      metadata: {
        userId,
        planKey,
        billingCycle,
        momo_phone: normalized,
        momo_provider: provider,
        ...(displayName
          ? {
              full_name: displayName,
              customer_name: displayName,
            }
          : {}),
      },
      mobile_money: {
        phone: normalized,
        provider,
      },
    };

    if (displayName) {
      const { first_name, last_name } = splitDisplayName(displayName);
      if (first_name) paystackPayload.first_name = first_name;
      if (last_name) paystackPayload.last_name = last_name;
    }

    console.log(`${LOG} Paystack POST /charge`, {
      amount: paystackPayload.amount,
      currency: paystackPayload.currency,
      provider: (paystackPayload.mobile_money as { provider: string }).provider,
      phone: maskPhone(normalized),
      metadataKeys: Object.keys(paystackPayload.metadata as object),
    });

    const paystackRes = await fetch("https://api.paystack.co/charge", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${paystackSecretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(paystackPayload),
    });

    console.log(`${LOG} Paystack HTTP status=${paystackRes.status}`);

    const paystackData = await paystackRes.json();
    const returnedReference = paystackData.data?.reference as string | undefined;
    const payStatus = paystackData.data?.status as string | undefined;

    console.log(`${LOG} Paystack body summary`, {
      ok: !!paystackData.status,
      message: paystackData.message ?? null,
      reference: returnedReference ?? null,
      dataStatus: payStatus ?? null,
      preview: safeJsonPreview(paystackData),
    });

    if (!paystackData.status) {
      const msg = paystackData.message || "Paystack error";
      if (paystackRes.status >= 500) {
        console.warn(`${LOG} provider error after reference submission; keep attempt retryable`, {
          httpStatus: paystackRes.status,
          reference,
        });
        return new Response(JSON.stringify({ error: "Provider status is uncertain; retry shortly" }), {
          status: 503,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const duplicateLookup = await fetch(
        `https://api.paystack.co/charge/${encodeURIComponent(reference)}`,
        { headers: { Authorization: `Bearer ${paystackSecretKey}` } },
      ).catch(() => null);
      const duplicateData = await duplicateLookup?.json().catch(() => null);
      if (
        duplicateLookup?.ok && duplicateData?.status &&
        duplicateData.data?.reference === reference
      ) {
        const verifiedDuplicateStatus = duplicateData.data?.status;
        if (verifiedDuplicateStatus === "failed" || verifiedDuplicateStatus === "abandoned") {
          const { error: failedRecoveryError } = await admin
            .from("momo_charge_attempts")
            .update({ status: "failed", paystack_response: duplicateData, error_message: "provider_confirmed_failure", updated_at: new Date().toISOString() })
            .eq("idempotency_key", idempotencyKey)
            .eq("user_id", userId)
            .eq("paystack_reference", reference)
            .neq("status", "success");
          if (failedRecoveryError) return new Response(JSON.stringify({ error: "Provider status is uncertain; retry shortly" }), { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } });
          const { error: reservationReleaseError } = await admin.rpc("release_subscription_checkout", {
            p_user_id: userId,
            p_reference: idempotencyKey,
          });
          if (reservationReleaseError) return new Response(JSON.stringify({ error: "Provider status is uncertain; retry shortly" }), { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } });
          return new Response(JSON.stringify({ outcome: "failed", reference, cached: true }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        const { error: recoveryError } = await admin
          .from("momo_charge_attempts")
          .update({ paystack_response: duplicateData, status: "pending", updated_at: new Date().toISOString() })
          .eq("idempotency_key", idempotencyKey)
          .eq("user_id", userId)
          .eq("paystack_reference", reference)
          .eq("status", "pending");
        if (recoveryError) {
          console.error(`${LOG} duplicate-reference recovery persistence failed`, recoveryError.message);
          return new Response(JSON.stringify({ error: "Provider charge is pending reconciliation; retry shortly" }), {
            status: 503,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ outcome: "pending", reference, cached: true }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      console.warn(`${LOG} provider response could not be safely classified`, {
        message: msg,
        httpStatus: paystackRes.status,
      });
      return new Response(
        JSON.stringify({ outcome: "pending", message: "Provider status is uncertain; retry shortly" }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`${LOG} Paystack accepted charge init`, {
      reference,
      paystackDataStatus: payStatus,
    });

    if (returnedReference !== reference) {
      const { error: mismatchError } = await admin
        .from("momo_charge_attempts")
        .update({
          status: "failed",
          paystack_response: paystackData,
          error_message: "Paystack reference did not match preallocated reference",
          updated_at: new Date().toISOString(),
        })
        .eq("idempotency_key", idempotencyKey)
        .eq("user_id", userId)
        .eq("paystack_reference", reference)
        .eq("status", "pending");
      if (mismatchError) throw new Error(`Could not persist reference mismatch: ${mismatchError.message}`);
      return new Response(JSON.stringify({ error: "Paystack charge reference mismatch" }), {
        status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: updatedAttempt, error: updateError } = await admin
      .from("momo_charge_attempts")
      .update({
        paystack_response: paystackData,
        status: "pending",
        updated_at: new Date().toISOString(),
      })
      .eq("idempotency_key", idempotencyKey)
      .eq("user_id", userId)
      .eq("paystack_reference", reference)
      .eq("status", "pending")
      .select("idempotency_key")
      .maybeSingle();
    if (updateError || !updatedAttempt) {
      console.error(`${LOG} accepted charge persistence failed`, updateError?.message ?? "attempt missing");
      return new Response(JSON.stringify({ error: "Charge accepted but local status needs reconciliation", reference }), {
        status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const outcome = "pending";
    console.log(`${LOG} charge accepted; awaiting verified application`, {
      outcome,
      reference,
      paystackStatus: payStatus ?? null,
    });

    return new Response(
      JSON.stringify({
        outcome,
        reference,
        display_text: paystackData.data?.display_text,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error(`${LOG} unhandled exception`, err);
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Internal error",
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
