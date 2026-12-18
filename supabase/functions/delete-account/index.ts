/**
 * delete-account — authenticated user deletes their own auth user + cascaded data.
 * Deploy: `supabase functions deploy delete-account --project-ref <ref>`
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { cancelSubscriptions } from "../_shared/paystackLookups.ts";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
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

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "Missing authorization" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ error: "Server misconfigured" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const jwt = authHeader.replace("Bearer ", "");
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
  if (userErr || !userData.user) {
    return new Response(
      JSON.stringify({ error: "Invalid or expired session" }),
      {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  const userId = userData.user.id;

  // Stop card billing first: once the user is gone nothing links them to it.
  // shortcut: only subscriptions on record; unlinked ones sit in paystack_charge_reconciliation.
  const [row, bound] = await Promise.all([
    admin.from("subscriptions").select("paystack_subscription_code").eq("user_id", userId).maybeSingle(),
    admin.from("paystack_recurring_bindings").select("subscription_code").eq("user_id", userId),
  ]);
  const codes = [...new Set<string>(
    [row.data?.paystack_subscription_code, ...(bound.data ?? []).map((b) => b.subscription_code)].filter(Boolean),
  )];
  const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");
  const stopped = !row.error && !bound.error &&
    (codes.length === 0 || (!!paystackSecretKey && await cancelSubscriptions(paystackSecretKey, codes)));
  if (!stopped) {
    return new Response(
      JSON.stringify({
        error:
          "We couldn't cancel your card subscription, so your account was not deleted. Try again in a moment or contact support.",
      }),
      { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  const { error: delErr } = await admin.auth.admin.deleteUser(userId);
  if (delErr) {
    console.error("auth.admin.deleteUser:", delErr);
    return new Response(
      JSON.stringify({
        error:
          delErr.message ??
          "Could not delete account. If you use an admin account that created announcements, contact support.",
      }),
      {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
