import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isCheckoutAbandoned } from "../_shared/paystackLookups.ts";
import { releaseOwnedCheckout } from "../_shared/checkoutRelease.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  const authorization = req.headers.get("authorization");
  if (!url || !anon || !service || !secret) return Response.json({ error: "Server misconfigured" }, { status: 503, headers: corsHeaders });
  if (!authorization?.startsWith("Bearer ")) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
  const auth = createClient(url, anon, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: userData, error: authError } = await auth.auth.getUser(authorization.slice(7));
  if (authError || !userData.user) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
  const body = await req.json().catch(() => ({}));
  const reference = typeof body?.reference === "string" ? body.reference : "";
  if (!/^cedi_[0-9a-f-]{36}$/i.test(reference)) return Response.json({ error: "Invalid reference" }, { status: 400, headers: corsHeaders });
  const admin = createClient(url, service, { auth: { autoRefreshToken: false, persistSession: false } });
  const result = await releaseOwnedCheckout(userData.user.id, reference, {
    async readIntent(ownerId, checkoutReference) {
      const { data, error } = await admin.from("paystack_checkout_intents")
        .select("consumed_at,released_at")
        .eq("reference", checkoutReference).eq("user_id", ownerId).maybeSingle();
      return {
        intent: data ? { consumedAt: data.consumed_at, releasedAt: data.released_at } : null,
        failed: !!error,
      };
    },
    isProviderCheckoutAbandoned: (checkoutReference) => isCheckoutAbandoned(secret, checkoutReference),
    async markIntentReleased(ownerId, checkoutReference) {
      const { data, error } = await admin.from("paystack_checkout_intents")
        .update({ released_at: new Date().toISOString() })
        .eq("reference", checkoutReference).eq("user_id", ownerId)
        .is("consumed_at", null).is("released_at", null)
        .select("reference").maybeSingle();
      return { updated: !!data, failed: !!error };
    },
    async readIntentState(ownerId, checkoutReference) {
      const { data, error } = await admin.from("paystack_checkout_intents")
        .select("consumed_at,released_at")
        .eq("reference", checkoutReference).eq("user_id", ownerId).maybeSingle();
      return {
        intent: data ? { consumedAt: data.consumed_at, releasedAt: data.released_at } : null,
        failed: !!error,
      };
    },
    async releaseReservation(ownerId, checkoutReference) {
      const { error } = await admin.rpc("release_subscription_checkout", {
        p_user_id: ownerId,
        p_reference: checkoutReference,
      });
      return { failed: !!error };
    },
    async readReservationStatus(ownerId, checkoutReference) {
      const { data, error } = await admin.from("subscription_checkout_reservations")
        .select("status").eq("user_id", ownerId).eq("reference", checkoutReference).maybeSingle();
      return { status: data?.status ?? null, failed: !!error };
    },
  });
  return Response.json(result.body, { status: result.status, headers: corsHeaders });
});
