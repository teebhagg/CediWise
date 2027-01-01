/**
 * ai-rebalance-plan — JWT-authenticated Groq JSON trim suggestions for over-budget plans.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/ai/cors.ts";
import { getAITier } from "../_shared/ai/aiEntitlement.ts";
import { monthlyCostCapUsd } from "../_shared/ai/aiPolicy.ts";
import { costAfterFailure, groqChatCompletion } from "../_shared/ai/groqClient.ts";
import { estimateGroqCostWithFallbackAllowance, estimateMaximumGroqCostUsd, reserveAICost, releaseAICost, settleAICost } from "../_shared/ai/aiCostTracker.ts";
import { stripJsonFence } from "../_shared/ai/aiResponseValidation.ts";
import { safeAIErrorName } from "../_shared/ai/aiSafeDiagnostics.ts";
import { checkAIConsent, isSameAIConsentEvent } from "../_shared/ai/aiConsent.ts";

const SYSTEM_PROMPT = `You are a Ghana-focused budget assistant. Reallocate category limits so the plan fits within take-home pay.

Rules:
- Categories with locked=true or listed in lockedCategoryIds must keep their limit exactly — never change them.
- Never set ECG, Ghana Water, or Utilities to 0 when they have locked recurring amounts.
- Total proposed limits across ALL categories must be <= takeHome.
- Each bucket's category limits should stay within bucketEnvelopes when possible.
- Trim underspent discretionary (wants) before needs; respect financialPriority:
  - savings_growth: protect savings, trim wants first
  - lifestyle: protect wants, trim savings first
  - conservative spendingStyle: trim wants before needs
- Life stage (enforce strictly unless category is locked or has spent > 0):
  - young_professional, family, retiree: proposed_limit=0 for School Fees (students only)
  - student: prioritize School Fees and Transport; zero Childcare and Family Outings
  - family: prioritize Groceries and Healthcare (not School Fees)
  - retiree: zero Childcare, Skills & Courses
- Categories in irrelevantCategoryIds must stay at 0
- Never split one expense across alias duplicates (e.g. put all data/airtime/internet into Data Bundles only, not Data + Data Bundles; Groceries not Groceries + Food)
- duplicateMerges lists loser lines already merged — keep losers at 0
- Only adjust categories where locked=false
- Return JSON only: {"adjustments":[{"category_id":"uuid","proposed_limit":number}],"rationale":"one short sentence"}`;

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
  const groqFallback = Deno.env.get("GROQ_FALLBACK_MODEL") ?? "openai/gpt-oss-20b";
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
    return new Response(JSON.stringify({ error: "Invalid session" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const aiConsent = await checkAIConsent(admin, userData.user.id);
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

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const userPrompt = JSON.stringify(body);
  if (userPrompt.length > 20_000) {
    return new Response(JSON.stringify({ error: "request_too_large" }), {
      status: 413,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const started = Date.now();
  const requestId = crypto.randomUUID();
  const reservedUsd = estimateMaximumGroqCostUsd(SYSTEM_PROMPT.length + userPrompt.length, 1200, [groqModel, groqFallback]);
  let providerAttempted = false;
  const aiTier = await getAITier(admin, userData.user.id);
  if (aiTier.unavailable) {
    return new Response(JSON.stringify({ error: "ai_plan_unavailable" }), { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  if (aiTier.tier === "free") {
    return new Response(JSON.stringify({ error: "ai_plan_required" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  const reservation = await reserveAICost(
    admin,
    userData.user.id,
    requestId,
    reservedUsd,
    monthlyCostCapUsd(aiTier.tier),
  );
  if (reservation.unavailable || !reservation.allowed) {
    return new Response(JSON.stringify({ error: reservation.unavailable ? "ai_cost_budget_unavailable" : "ai_monthly_cost_limit_reached" }), {
      status: reservation.unavailable ? 503 : 429,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let content = "";
  let modelUsed = groqModel;
  let inputTokens = 0;
  let outputTokens = 0;
  let primaryNotBilled: boolean | undefined;

  const consentBeforeProvider = await checkAIConsent(admin, userData.user.id);
  if (!consentBeforeProvider.consented || consentBeforeProvider.unavailable) {
    await releaseAICost(admin, requestId);
    return new Response(JSON.stringify({ error: consentBeforeProvider.unavailable ? "ai_consent_status_unavailable" : "ai_consent_required" }), {
      status: consentBeforeProvider.unavailable ? 503 : 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const res = await groqChatCompletion({
      apiKey: groqKey,
      apiUrl: groqUrl,
      model: groqModel,
      fallbackModel: groqFallback,
      beforeAttempt: async () => {
        const consent = await checkAIConsent(admin, userData.user.id);
        const allowed = isSameAIConsentEvent(consent, aiConsent.eventId);
        providerAttempted = providerAttempted || allowed;
        return allowed;
      },
      stream: false,
      jsonMode: true,
      maxTokens: 1200,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
    });
    content = res.content;
    modelUsed = res.model;
    inputTokens = res.inputTokens;
    outputTokens = res.outputTokens;
    primaryNotBilled = res.primaryNotBilled;
  } catch (e) {
    if (providerAttempted) {
      await settleAICost(admin, {
        requestId,
        endpoint: "ai-rebalance-plan",
        model: groqModel,
        inputTokens: null,
        outputTokens: null,
        costUsd: costAfterFailure(e, reservedUsd),
        responseTimeMs: Date.now() - started,
        status: "error",
      }).catch((settlementError) => {
        console.error("AI rebalance cost settlement failed", safeAIErrorName(settlementError));
      });
    } else {
      await releaseAICost(admin, requestId).catch((releaseError) => {
        console.error("AI rebalance cost reservation release failed", safeAIErrorName(releaseError));
      });
    }
    console.error("AI rebalance request failed", safeAIErrorName(e));
    return new Response(JSON.stringify({ error: "ai_failed", detail: "The AI service could not complete this request. Please try again." }), {
      status: 502,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let parsed: { adjustments?: unknown[]; rationale?: string };
  try {
    parsed = JSON.parse(stripJsonFence(content));
  } catch {
    await settleAICost(admin, {
      requestId,
      endpoint: "ai-rebalance-plan",
      model: modelUsed,
      inputTokens,
      outputTokens,
      costUsd: estimateGroqCostWithFallbackAllowance(
        groqModel, modelUsed, inputTokens, outputTokens,
        SYSTEM_PROMPT.length + userPrompt.length, 1200, primaryNotBilled,
      ),
      responseTimeMs: Date.now() - started,
      status: "error",
    });
    return new Response(JSON.stringify({ error: "invalid_ai_json" }), {
      status: 502,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  await settleAICost(admin, {
    requestId,
    endpoint: "ai-rebalance-plan",
    model: modelUsed,
    inputTokens,
    outputTokens,
    costUsd: estimateGroqCostWithFallbackAllowance(
      groqModel, modelUsed, inputTokens, outputTokens,
      SYSTEM_PROMPT.length + userPrompt.length, 1200, primaryNotBilled,
    ),
    responseTimeMs: Date.now() - started,
  });

  const consentAfterInference = await checkAIConsent(admin, userData.user.id);
  if (!isSameAIConsentEvent(consentAfterInference, aiConsent.eventId)) {
    return new Response(JSON.stringify({ error: consentAfterInference.unavailable ? "ai_consent_status_unavailable" : "ai_consent_required" }), {
      status: consentAfterInference.unavailable ? 503 : 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  return new Response(
    JSON.stringify({
      adjustments: parsed.adjustments ?? [],
      rationale: parsed.rationale ?? null,
    }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
});
