/**
 * ai-analyze-budget — JWT-authenticated Groq JSON analysis with 6h server cache.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { assembleUserContext } from "../_shared/ai/aiContextAssembly.ts";
import { estimateGroqCostWithFallbackAllowance, estimateMaximumGroqCostUsd, reserveAICost, releaseAICost, settleAICost } from "../_shared/ai/aiCostTracker.ts";
import { ANALYSIS_SYSTEM_PROMPT } from "../_shared/ai/aiPromptTemplates.ts";
import { analysisDraftSchema, analysisInput, completeAnalysis, type Finding } from "../_shared/ai/aiAnalysisResult.ts";
import type { CycleForecast } from "../_shared/ai/aiContextFacts.ts";
import { stripJsonFence } from "../_shared/ai/aiResponseValidation.ts";
import { corsHeaders } from "../_shared/ai/cors.ts";
import { getAITier } from "../_shared/ai/aiEntitlement.ts";
import { monthlyCostCapUsd } from "../_shared/ai/aiPolicy.ts";
import { sha256Hex } from "../_shared/ai/hash.ts";
import { costAfterFailure, groqChatCompletion } from "../_shared/ai/groqClient.ts";
import { safeAIErrorName } from "../_shared/ai/aiSafeDiagnostics.ts";
import { checkAIConsent, isSameAIConsentEvent } from "../_shared/ai/aiConsent.ts";
import { AI_CONSENT_POLICY_VERSION } from "../_shared/ai/aiPolicy.ts";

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
  const groqKey = Deno.env.get("GROQ_API_KEY") ?? "";
  const groqModel = Deno.env.get("GROQ_MODEL") ?? "openai/gpt-oss-120b";
  const groqFallback = Deno.env.get("GROQ_FALLBACK_MODEL") ??
    "openai/gpt-oss-20b";
  const groqUrl = Deno.env.get("GROQ_API_URL") ??
    "https://api.groq.com/openai/v1/chat/completions";

  if (!supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ error: "Server misconfigured" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  if (!groqKey) {
    return new Response(JSON.stringify({ error: "AI provider unavailable" }), {
      status: 503,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const jwt = authHeader.replace("Bearer ", "");
  const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
  if (userErr || !userData.user) {
    return new Response(
      JSON.stringify({ error: "Invalid or expired session" }),
      { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  const userId = userData.user.id;
  const aiConsent = await checkAIConsent(admin, userId);
  if (aiConsent.unavailable) {
    return new Response(JSON.stringify({ error: "ai_consent_status_unavailable" }), {
      status: 503,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  if (!aiConsent.consented) {
    return new Response(JSON.stringify({ error: "ai_consent_required" }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let contextText = "";
  let cycleId: string | null = null;
  let forecast: CycleForecast | null = null;
  let findings: Finding[] = [];
  try {
    const assembled = await assembleUserContext(admin, userId);
    contextText = analysisInput(assembled.findings, assembled.memory);
    cycleId = assembled.cycleId;
    forecast = assembled.forecast;
    findings = assembled.findings;
  } catch (e) {
    console.error("[ai-analyze-budget] Context assembly failed", safeAIErrorName(e));
    return new Response(
      JSON.stringify({ error: "context_failed", detail: "Your budget context could not be loaded. Please try again." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  if (!forecast) {
    return new Response(JSON.stringify({ error: "no_budget_cycle" }), {
      status: 409,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const inputHash = await sha256Hex(`v3\n${contextText}`); // Older saved results hold facts written by the model.
  const { data: cacheHit } = await admin
    .from("ai_analysis_cache")
    .select("result, model_used, expires_at")
    .eq("user_id", userId)
    .eq("analysis_type", "budget_summary")
    .eq("input_hash", inputHash)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (cacheHit?.result) {
    return new Response(
      JSON.stringify({
        cached: true,
        result: cacheHit.result,
        modelUsed: cacheHit.model_used,
        inputHash,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  const started = Date.now();
  const requestId = crypto.randomUUID();
  let reserved = false;
  let reservedUsd = 0;
  let providerAttempted = false;
  try {
    reservedUsd = estimateMaximumGroqCostUsd(
      ANALYSIS_SYSTEM_PROMPT.length + contextText.length,
      1200,
      [groqModel, groqFallback],
    );
    const aiTier = await getAITier(admin, userId);
    if (aiTier.unavailable) {
      return new Response(JSON.stringify({ error: "ai_plan_unavailable" }), { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (aiTier.tier === "free") {
      return new Response(JSON.stringify({ error: "ai_plan_required" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const reservation = await reserveAICost(
      admin,
      userId,
      requestId,
      reservedUsd,
      monthlyCostCapUsd(aiTier.tier),
    );
    if (reservation.unavailable) {
      return new Response(JSON.stringify({ error: "ai_cost_budget_unavailable" }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!reservation.allowed) {
      return new Response(JSON.stringify({ error: "ai_monthly_cost_limit_reached" }), {
        status: 429,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    reserved = true;

    const consentBeforeProvider = await checkAIConsent(admin, userId);
    if (!consentBeforeProvider.consented || consentBeforeProvider.unavailable) {
      await releaseAICost(admin, requestId);
      reserved = false;
      return new Response(JSON.stringify({ error: consentBeforeProvider.unavailable ? "ai_consent_status_unavailable" : "ai_consent_required" }), {
        status: consentBeforeProvider.unavailable ? 503 : 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const groqResult = await groqChatCompletion({
      apiKey: groqKey,
      apiUrl: groqUrl,
      model: groqModel,
      fallbackModel: groqFallback,
      beforeAttempt: async () => {
        const consent = await checkAIConsent(admin, userId);
        const allowed = isSameAIConsentEvent(consent, aiConsent.eventId);
        providerAttempted = providerAttempted || allowed;
        return allowed;
      },
      stream: false,
      jsonMode: true,
      maxTokens: 1200,
      messages: [
        { role: "system", content: ANALYSIS_SYSTEM_PROMPT },
        { role: "user", content: contextText },
      ],
    });

    const elapsed = Date.now() - started;
    const costUsd = estimateGroqCostWithFallbackAllowance(
      groqModel,
      groqResult.model,
      groqResult.inputTokens,
      groqResult.outputTokens,
      ANALYSIS_SYSTEM_PROMPT.length + contextText.length,
      1200,
      groqResult.primaryNotBilled,
    );
    await settleAICost(admin, {
      requestId,
      endpoint: "ai-analyze-budget",
      model: groqResult.model,
      inputTokens: groqResult.inputTokens,
      outputTokens: groqResult.outputTokens,
      costUsd,
      responseTimeMs: elapsed,
    });
    reserved = false;

    const consentAfterInference = await checkAIConsent(admin, userId);
    if (!isSameAIConsentEvent(consentAfterInference, aiConsent.eventId)) {
      return new Response(JSON.stringify({ error: "ai_consent_required" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const parsed = JSON.parse(stripJsonFence(groqResult.content));
    const validated = completeAnalysis(analysisDraftSchema.parse(parsed).r, findings, forecast);

    const { error: cacheError } = await admin.rpc("persist_ai_content", {
      p_user_id: userId,
      p_policy_version: AI_CONSENT_POLICY_VERSION,
      p_content_kind: "analysis_cache",
      p_payload: {
        expected_consent_event_id: aiConsent.eventId,
        cycle_id: cycleId,
        analysis_type: "budget_summary",
        input_hash: inputHash,
        model_used: groqResult.model,
        result: validated,
      },
    });
    if (cacheError) throw cacheError;

    return new Response(
      JSON.stringify({
        cached: false,
        result: validated,
        modelUsed: groqResult.model,
        inputHash,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    const elapsed = Date.now() - started;
    console.error("[ai-analyze-budget] Request failed", safeAIErrorName(e));
    if (reserved && providerAttempted) {
      try {
        await settleAICost(admin, {
          requestId,
          endpoint: "ai-analyze-budget",
          model: groqModel,
          inputTokens: null,
          outputTokens: null,
          costUsd: costAfterFailure(e, reservedUsd),
          responseTimeMs: elapsed,
          status: "error",
        });
        reserved = false;
      } catch (settlementError) {
        console.error("[ai-analyze-budget] Cost settlement failed", safeAIErrorName(settlementError));
      }
    } else if (reserved) {
      await releaseAICost(admin, requestId).catch((releaseError) => {
        console.error("[ai-analyze-budget] Cost reservation release failed", safeAIErrorName(releaseError));
      });
    }
    return new Response(JSON.stringify({ error: "analyze_failed", detail: "The budget analysis could not be completed. Please try again." }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
