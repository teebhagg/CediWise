import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { shouldClearUnconfirmedCardCadence } from "../_shared/cardCadenceReconciliation.ts";
import { liveSubscriptionCodes } from "../_shared/paystackLookups.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store, private" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond(405, { error: "method_not_allowed" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const paystackSecret = Deno.env.get("PAYSTACK_SECRET_KEY");
  const authHeader = req.headers.get("authorization");
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !paystackSecret) {
    return respond(503, { error: "server_misconfigured" });
  }
  if (!authHeader?.startsWith("Bearer ")) return respond(401, { error: "unauthorized" });

  const auth = createClient(supabaseUrl, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: authData, error: authError } = await auth.auth.getUser(authHeader.slice(7));
  if (authError || !authData.user) return respond(401, { error: "unauthorized" });
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: subscription, error: readError } = await admin.from("subscriptions")
    .select("paystack_subscription_code, paystack_plan_code, payment_preference, status, pending_billing_cycle, updated_at")
    .eq("user_id", authData.user.id)
    .maybeSingle();
  if (readError) return respond(500, { error: "subscription_read_failed" });
  if (!subscription) return respond(404, { error: "subscription_not_found" });
  if (!["card", "momo"].includes(subscription.payment_preference) || !["active", "grace_period"].includes(subscription.status)) {
    return respond(409, { error: "card_subscription_not_manageable" });
  }
  let subscriptionCode = subscription.paystack_subscription_code;
  if (subscription.payment_preference === "momo") {
    // Paid by Mobile Money since, but an earlier card subscription is still billing.
    const { data: owned, error: ownedError } = await admin.from("paystack_recurring_bindings")
      .select("subscription_code").eq("user_id", authData.user.id).limit(20);
    if (ownedError) return respond(500, { error: "provider_binding_read_failed" });
    subscriptionCode = (await liveSubscriptionCodes(paystackSecret, (owned ?? []).map((row) => row.subscription_code)))?.[0];
  }
  if (typeof subscriptionCode !== "string" || !/^SUB_[A-Za-z0-9]+$/.test(subscriptionCode)) {
    return respond(409, { error: "provider_subscription_unavailable" });
  }
  const { data: binding, error: bindingError } = await admin.from("paystack_recurring_bindings")
    .select("subscription_code")
    .eq("subscription_code", subscriptionCode)
    .eq("user_id", authData.user.id)
    .maybeSingle();
  if (bindingError) return respond(500, { error: "provider_binding_read_failed" });
  if (!binding) return respond(409, { error: "verified_provider_binding_required" });

  try {
    const providerSubscriptionResponse = await fetch(
      `https://api.paystack.co/subscription/${encodeURIComponent(subscriptionCode)}`,
      { headers: { Authorization: `Bearer ${paystackSecret}` }, signal: AbortSignal.timeout(10_000) },
    );
    const providerSubscription = await providerSubscriptionResponse.json().catch(() => null);
    if (!providerSubscriptionResponse.ok || providerSubscription?.status !== true ||
      providerSubscription?.data?.subscription_code !== subscriptionCode) {
      console.warn("[billing-paystack-manage-link] Provider ownership verification failed", {
        status: providerSubscriptionResponse.status,
      });
      return respond(409, { error: "provider_subscription_owner_mismatch" });
    }

    // A legacy card cadence row was only local state. Clear it only when
    // Paystack confirms the subscription still uses the recorded provider plan.
    const providerPlanCode = providerSubscription?.data?.plan?.plan_code;
    if (shouldClearUnconfirmedCardCadence({
      paymentPreference: subscription.payment_preference,
      pendingBillingCycle: subscription.pending_billing_cycle,
      recordedProviderPlanCode: subscription.paystack_plan_code,
      currentProviderPlanCode: typeof providerPlanCode === "string" ? providerPlanCode : null,
    })) {
      const { data: cleared, error: clearError } = await admin.from("subscriptions")
        .update({ pending_billing_cycle: null, updated_at: new Date().toISOString() })
        .eq("user_id", authData.user.id).eq("updated_at", subscription.updated_at)
        .eq("pending_billing_cycle", subscription.pending_billing_cycle)
        .eq("paystack_subscription_code", subscriptionCode).select("user_id");
      if (clearError) return respond(500, { error: "stale_cadence_reconcile_failed" });
      if (!cleared?.length) return respond(409, { error: "subscription_changed_retry" });
    }

    const providerResponse = await fetch(
      `https://api.paystack.co/subscription/${encodeURIComponent(subscriptionCode)}/manage/link`,
      { headers: { Authorization: `Bearer ${paystackSecret}` }, signal: AbortSignal.timeout(10_000) },
    );
    const payload = await providerResponse.json().catch(() => null);
    const link = payload?.data?.link;
    if (!providerResponse.ok || payload?.status !== true || typeof link !== "string") {
      console.error("[billing-paystack-manage-link] Provider rejected manage-link request", {
        status: providerResponse.status,
      });
      return respond(502, { error: "provider_manage_link_unavailable" });
    }
    const parsedLink = new URL(link);
    if (parsedLink.protocol !== "https:" || parsedLink.hostname !== "paystack.com") {
      console.error("[billing-paystack-manage-link] Provider returned an unexpected manage-link host");
      return respond(502, { error: "provider_manage_link_unavailable" });
    }
    return respond(200, { url: parsedLink.toString() });
  } catch (error) {
    console.error("[billing-paystack-manage-link] Provider request failed", {
      message: error instanceof Error ? error.message : "unknown_error",
    });
    return respond(502, { error: "provider_manage_link_unavailable" });
  }
});
