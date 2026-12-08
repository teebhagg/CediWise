import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { trialEndsAtIso } from "../_shared/trialPolicy.ts";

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

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const userId = authData.user.id;
  const { data: existing, error: readError } = await admin.from("subscriptions").select("user_id, plan, status, trial_ends_at").eq("user_id", userId).maybeSingle();
  if (readError) return respond(500, { error: "subscription_read_failed" });
  if (existing) return respond(200, { ok: true, created: false, subscription: existing });

  const trialEndsAt = trialEndsAtIso(Date.now());
  const { error: insertError } = await admin.from("subscriptions").insert({
    user_id: userId,
    plan: "sme",
    status: "trial",
    trial_ends_at: trialEndsAt,
  });
  if (insertError && insertError.code !== "23505") return respond(500, { error: "subscription_create_failed" });

  const { data: subscription, error: finalReadError } = await admin.from("subscriptions").select("user_id, plan, status, trial_ends_at").eq("user_id", userId).single();
  if (finalReadError || !subscription) return respond(500, { error: "subscription_create_failed" });
  return respond(200, { ok: true, created: !insertError, subscription });
});
