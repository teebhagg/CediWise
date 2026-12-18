import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getProviderDowngradeError } from "../_shared/providerDowngradePolicy.ts";
import { liveSubscriptionCodes } from "../_shared/paystackLookups.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const tierRank: Record<string, number> = { free: 0, budget: 1, sme: 2 };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond(405, { error: "method_not_allowed" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authHeader = req.headers.get("authorization");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return respond(503, { error: "server_misconfigured" });
  if (!authHeader?.startsWith("Bearer ")) return respond(401, { error: "unauthorized" });

  const auth = createClient(supabaseUrl, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: authData, error: authError } = await auth.auth.getUser(authHeader.slice(7));
  if (authError || !authData.user) return respond(401, { error: "unauthorized" });
  const body = await req.json().catch(() => ({}));
  const targetTier = body?.target_tier;
  const action = body?.action ?? "schedule";
  if (action !== "schedule" && action !== "keep_plan") return respond(400, { error: "invalid_action" });
  if (targetTier !== "budget" && targetTier !== "free") return respond(400, { error: "invalid_target_tier" });
  if (action === "keep_plan" && targetTier !== "free") return respond(400, { error: "invalid_target_tier" });

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: subscription, error: readError } = await admin.from("subscriptions")
    .select("plan, status, current_period_end, grace_period_end, trial_ends_at, updated_at, payment_preference, paystack_subscription_code, cancel_at_period_end, pending_tier")
    .eq("user_id", authData.user.id)
    .maybeSingle();
  if (readError) return respond(500, { error: "subscription_read_failed" });
  if (!subscription) return respond(404, { error: "subscription_not_found" });
  const { data: bindings, error: bindingError } = await admin.from("paystack_recurring_bindings")
      .select("subscription_code")
      .eq("user_id", authData.user.id)
      .limit(20);
  if (bindingError) return respond(500, { error: "provider_binding_read_failed" });
  const ownedBindingCodes = (bindings ?? [])
    .map((binding) => binding.subscription_code)
    .filter((code): code is string => typeof code === "string");
  // Only subscriptions Paystack can still charge matter; old cancelled ones stay on record.
  const currentCode = subscription.paystack_subscription_code;
  const paystackSecret = Deno.env.get("PAYSTACK_SECRET_KEY");
  const toCheck = [...new Set([currentCode, ...ownedBindingCodes])]
    .filter((code): code is string => !!code && (subscription.payment_preference === "momo" || code !== currentCode));
  const liveCodes = paystackSecret ? await liveSubscriptionCodes(paystackSecret, toCheck) : null;
  const providerDowngradeError = getProviderDowngradeError({
    paymentPreference: subscription.payment_preference,
    subscriptionCode: currentCode,
    ownedBindingCodes: liveCodes && subscription.payment_preference === "card"
      ? ownedBindingCodes.filter((code) => code === currentCode || liveCodes.includes(code))
      : ownedBindingCodes,
    liveCodes,
    targetTier,
  });
  if (action === "keep_plan") {
    if (subscription.payment_preference === "card" && providerDowngradeError === "provider_cancellation_required") {
      return respond(409, { error: "card_reactivation_requires_provider_confirmation" });
    }
    if (providerDowngradeError) return respond(409, { error: providerDowngradeError });
    if (subscription.status !== "active") return respond(409, { error: "subscription_not_active" });
    if (subscription.payment_preference !== "momo") return respond(409, { error: "provider_state_unverified" });
    if (!subscription.cancel_at_period_end || subscription.pending_tier !== "free") {
      return respond(409, { error: "cancellation_not_scheduled" });
    }

    let keepQuery = admin.from("subscriptions").update({
      pending_tier: null,
      pending_tier_start_date: null,
      cancel_at_period_end: false,
      updated_at: new Date().toISOString(),
    }).eq("user_id", authData.user.id)
      .eq("status", "active")
      .eq("plan", subscription.plan)
      .eq("updated_at", subscription.updated_at)
      .eq("cancel_at_period_end", true)
      .eq("pending_tier", "free");
    keepQuery = subscription.current_period_end === null
      ? keepQuery.is("current_period_end", null)
      : keepQuery.eq("current_period_end", subscription.current_period_end);
    const { data: kept, error: keepError } = await keepQuery.select("user_id");
    if (keepError) return respond(500, { error: "downgrade_schedule_failed" });
    if (!kept?.length) return respond(409, { error: "subscription_changed_retry" });
    return respond(200, { ok: true, action: "kept_plan", effective_at: subscription.current_period_end });
  }

  if (providerDowngradeError) return respond(409, { error: providerDowngradeError });
  if (subscription.status !== "active" && subscription.status !== "grace_period") {
    return respond(409, { error: "subscription_not_active" });
  }
  if (subscription.status === "grace_period" && targetTier !== "free") {
    return respond(409, { error: "subscription_not_active" });
  }
  const currentTierRank = tierRank[subscription.plan ?? "free"];
  if (currentTierRank === undefined) return respond(409, { error: "subscription_tier_invalid" });
  if (tierRank[targetTier] >= currentTierRank) return respond(400, { error: "target_is_not_a_downgrade" });

  const scheduledAt = subscription.status === "grace_period"
    ? subscription.grace_period_end
    : subscription.current_period_end;
  if (!scheduledAt || !Number.isFinite(Date.parse(scheduledAt)) || Date.parse(scheduledAt) <= Date.now()) {
    return respond(409, { error: "billing_end_date_unavailable" });
  }

  let updateQuery = admin.from("subscriptions").update({
    pending_tier: targetTier,
    pending_tier_start_date: scheduledAt,
    cancel_at_period_end: targetTier === "free",
    updated_at: new Date().toISOString(),
  }).eq("user_id", authData.user.id)
    .eq("plan", subscription.plan)
    .eq("status", subscription.status)
    .eq("updated_at", subscription.updated_at);
  const scheduleQuery = subscription.status === "grace_period"
    ? updateQuery.eq("grace_period_end", subscription.grace_period_end)
    : updateQuery.eq("current_period_end", subscription.current_period_end);
  const { data: updated, error: updateError } = await scheduleQuery
    .select("user_id");
  if (updateError) return respond(500, { error: "downgrade_schedule_failed" });
  if (!updated?.length) return respond(409, { error: "subscription_changed_retry" });
  return respond(200, { ok: true, target_tier: targetTier, effective_at: scheduledAt });
});
