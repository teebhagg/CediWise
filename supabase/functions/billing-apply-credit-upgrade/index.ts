import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { blockedByLiveCard } from "../_shared/paystackLookups.ts";
import { resolveContractedPrice } from "../_shared/contractedPrice.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), {
    status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) return new Response(JSON.stringify({ error: "Server misconfigured" }), {
      status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
    const bearer = req.headers.get("authorization");
    if (!bearer?.startsWith("Bearer ")) return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
    const auth = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: userData, error: authError } = await auth.auth.getUser(bearer.slice(7));
    if (authError || !userData.user) return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
    const userId = userData.user.id;
    const body = await req.json().catch(() => ({}));
    const confirmationReference = typeof body?.confirmation_reference === "string" ? body.confirmation_reference : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(confirmationReference)) {
      return new Response(JSON.stringify({ error: "Invalid confirmation reference" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: intent, error: intentError } = await admin.from("subscription_credit_upgrade_intents")
      .select("id,from_plan_key,target_plan_key,current_billing_cycle,original_paid_reference,verified_paid_amount_pesewas,period_start,period_end,expires_at,applied_at,released_at")
      .eq("id", confirmationReference).eq("user_id", userId).maybeSingle();
    if (intentError) throw new Error("Could not verify upgrade confirmation");
    if (!intent) return new Response(JSON.stringify({ error: "confirmation_not_found" }), {
      status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
    if (body?.cancel === true) {
      const { data: released, error } = await admin.rpc("release_subscription_credit_upgrade", {
        p_user_id: userId, p_intent_id: confirmationReference,
      });
      if (error) throw new Error("Could not release upgrade confirmation");
      return new Response(JSON.stringify({ ok: released === "released", result: released }), {
        status: released === "released" || released === "already_applied" ? 200 : 409,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!intent.applied_at) {
      if (intent.released_at || Date.parse(intent.expires_at) <= Date.now() || Date.parse(intent.period_end) <= Date.now()) {
        return new Response(JSON.stringify({ error: "confirmation_expired" }), {
          status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const paid = await resolveContractedPrice(admin, {
        userId,
        planKey: intent.from_plan_key,
        periodStart: intent.period_start,
        periodEnd: intent.period_end,
        allowContract: false,
      });
      if (!paid || paid.reference !== intent.original_paid_reference || paid.amount_pesewas !== intent.verified_paid_amount_pesewas) {
        return new Response(JSON.stringify({ error: "payment_requires_reconciliation" }), {
          status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const blocked = await blockedByLiveCard(admin, Deno.env.get("PAYSTACK_SECRET_KEY"), userId);
      if (blocked) return new Response(JSON.stringify({ error: blocked }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const { data: result, error } = await admin.rpc("apply_subscription_credit_upgrade", {
      p_user_id: userId,
      p_intent_id: confirmationReference,
    });
    if (error) throw new Error("Could not apply upgrade confirmation");
    if (result === "applied" || result === "duplicate") return new Response(JSON.stringify({ ok: true, result }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
    const status = result === "not_found" ? 404 : 409;
    return new Response(JSON.stringify({ ok: false, error: result }), {
      status, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("[billing-apply-credit-upgrade]", error);
    return new Response(JSON.stringify({ error: "Upgrade confirmation failed" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
