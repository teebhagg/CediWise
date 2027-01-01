import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildMemoryMarkdown, MEMORY_PROFILE_COLUMNS } from "../_shared/ai/aiUserMemory.ts";
import { AI_CONSENT_POLICY_VERSION, AI_PRIVATE_DATA_RETENTION_DAYS, AI_PROVIDER_RELIABILITY_RETENTION_DAYS } from "../_shared/ai/aiPolicy.ts";
import { safeAIErrorName } from "../_shared/ai/aiSafeDiagnostics.ts";
import { corsHeaders } from "../_shared/ai/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "method_not_allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "missing_authorization" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    return new Response(JSON.stringify({ error: "server_misconfigured" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const jwt = authHeader.slice("Bearer ".length).trim();
  const { data: userData, error: authError } = await admin.auth.getUser(jwt);
  if (authError || !userData.user) {
    return new Response(JSON.stringify({ error: "invalid_or_expired_session" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "invalid_json" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  // The signed-in user can read what the AI remembers about them.
  if ((body as Record<string, unknown> | null)?.memory === true) {
    const [profile, memory] = await Promise.all([
      admin.from("profiles").select(MEMORY_PROFILE_COLUMNS).eq("id", userData.user.id).maybeSingle(),
      admin.from("ai_user_context").select("preferences, key_facts, session_summaries").eq("user_id", userData.user.id).eq("context_type", "general").maybeSingle(),
    ]);
    const failed = profile.error || memory.error;
    return new Response(JSON.stringify(failed ? { error: "memory_unavailable" } : { memory_md: buildMemoryMarkdown(profile.data, memory.data) }), {
      status: failed ? 503 : 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (body === null || typeof body !== "object" || Array.isArray(body) || typeof (body as Record<string, unknown>).consent !== "boolean") {
    return new Response(JSON.stringify({ error: "consent_must_be_boolean" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const request = body as { consent: boolean; policy_version?: unknown };
  const granted = request.consent;
  if (granted && request.policy_version !== AI_CONSENT_POLICY_VERSION) {
    return new Response(JSON.stringify({ error: "consent_policy_version_mismatch" }), {
      status: 409,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const { error } = await admin.rpc("set_ai_privacy_consent", {
    p_user_id: userData.user.id,
    p_policy_version: AI_CONSENT_POLICY_VERSION,
    p_granted: granted,
  });
  if (error) {
    console.error("AI consent update failed", safeAIErrorName(error));
    return new Response(JSON.stringify({ error: "consent_update_failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify({
    consented: granted,
    policy_version: AI_CONSENT_POLICY_VERSION,
    app_data_retention_days: AI_PRIVATE_DATA_RETENTION_DAYS,
    provider_reliability_access_up_to_days: AI_PROVIDER_RELIABILITY_RETENTION_DAYS,
  }), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
