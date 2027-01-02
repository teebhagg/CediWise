/**
 * ai-suggest-profile — JWT-authenticated Groq JSON profile suggestions.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { estimateGroqCostWithFallbackAllowance, estimateMaximumGroqCostUsd, reserveAICost, releaseAICost, settleAICost } from "../_shared/ai/aiCostTracker.ts";
import {
  SUGGEST_PROFILE_SYSTEM_PROMPT,
  convertToMonthlyIncome,
  formatSuggestProfileUserPrompt,
  type SuggestProfileInput,
} from "../_shared/ai/aiSuggestPrompt.ts";
import { normalizeProfileSuggestion } from "../_shared/ai/normalizeProfileSuggestion.ts";
import { stripJsonFence, profileSuggestionSchema } from "../_shared/ai/aiResponseValidation.ts";
import { safeAIErrorName } from "../_shared/ai/aiSafeDiagnostics.ts";
import { checkAIConsent, isSameAIConsentEvent } from "../_shared/ai/aiConsent.ts";
import { corsHeaders } from "../_shared/ai/cors.ts";
import { getAITier } from "../_shared/ai/aiEntitlement.ts";
import { monthlyCostCapUsd } from "../_shared/ai/aiPolicy.ts";
import { costAfterFailure, groqChatCompletion } from "../_shared/ai/groqClient.ts";
import type { GroqCompletionResult } from "../_shared/ai/groqClient.ts";

function bodyToSuggestProfileInput(body: Record<string, unknown>): Partial<SuggestProfileInput> {
  const out: Partial<SuggestProfileInput> = {};
  if (typeof body.salary === "number" && Number.isFinite(body.salary)) out.salary = body.salary;
  if (typeof body.autoTax === "boolean") out.autoTax = body.autoTax;
  if (body.incomeFrequency === null || typeof body.incomeFrequency === "string") {
    out.incomeFrequency = body.incomeFrequency;
  }
  if (body.lifeStage === null || typeof body.lifeStage === "string") out.lifeStage = body.lifeStage;
  if (body.spendingStyle === null || typeof body.spendingStyle === "string") {
    out.spendingStyle = body.spendingStyle;
  }
  if (body.financialPriority === null || typeof body.financialPriority === "string") {
    out.financialPriority = body.financialPriority;
  }
  if (Array.isArray(body.interests)) {
    out.interests = body.interests.filter((x): x is string => typeof x === "string");
  }
  if (Array.isArray(body.priorityExpenses)) {
    out.priorityExpenses = body.priorityExpenses.filter((x): x is string => typeof x === "string");
  }
  if (Array.isArray(body.existingRecurring)) {
    out.existingRecurring = body.existingRecurring.filter((x): x is string => typeof x === "string");
  }
  if (typeof body.country === "string") out.country = body.country;
  if (
    typeof body.monthlyBudgetIncome === "number" &&
    Number.isFinite(body.monthlyBudgetIncome) &&
    body.monthlyBudgetIncome > 0
  ) {
    out.monthlyBudgetIncome = body.monthlyBudgetIncome;
  }
  return out;
}

const MAX_OUTPUT_TOKENS = 2_000;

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
  const groqUrl = Deno.env.get("GROQ_API_URL") ?? "https://api.groq.com/openai/v1/chat/completions";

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

  const started = Date.now();
  let userId = userData.user.id;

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

  let profileBody: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return new Response(
        JSON.stringify({
          error: "invalid_body",
          detail: "Request body must be a JSON object",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    profileBody = parsed as Record<string, unknown>;
  } catch {
    return new Response(JSON.stringify({ error: "invalid_json", detail: "Request body must be valid JSON." }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const requestId = crypto.randomUUID();
  let reserved = false;
  let providerAttempted = false;
  let promptCharacters = 0;
  let reservedUsd = 0;
  let providerResult: GroqCompletionResult | null = null;
  try {
    const promptInput = bodyToSuggestProfileInput(profileBody);
    const userPrompt = formatSuggestProfileUserPrompt(promptInput);
    promptCharacters = SUGGEST_PROFILE_SYSTEM_PROMPT.length + userPrompt.length;

    reservedUsd = estimateMaximumGroqCostUsd(SUGGEST_PROFILE_SYSTEM_PROMPT.length + userPrompt.length, MAX_OUTPUT_TOKENS, [groqModel, groqFallback]);
    const aiTier = await getAITier(admin, userId);
    if (aiTier.unavailable) {
      return new Response(JSON.stringify({ error: "ai_plan_unavailable" }), { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const reservation = await reserveAICost(
      admin,
      userId,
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
    reserved = true;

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
      maxTokens: MAX_OUTPUT_TOKENS,
      messages: [
        { role: "system", content: SUGGEST_PROFILE_SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
    });
    providerResult = groqResult;

    const rawContent = stripJsonFence(groqResult.content);
    let parsed;
    try {
      parsed = JSON.parse(rawContent);
    } catch {
      throw new Error("AI response JSON parse failed");
    }

    const validated = profileSuggestionSchema.parse(parsed);
    const monthlyIncome =
      typeof promptInput.monthlyBudgetIncome === "number" &&
      Number.isFinite(promptInput.monthlyBudgetIncome) &&
      promptInput.monthlyBudgetIncome > 0
        ? promptInput.monthlyBudgetIncome
        : convertToMonthlyIncome(
            promptInput.salary ?? 0,
            promptInput.incomeFrequency,
          );
    const normalized = normalizeProfileSuggestion(
      validated,
      monthlyIncome,
      promptInput.lifeStage,
    );
    const elapsed = Date.now() - started;

    // Track costs
    const costUsd = estimateGroqCostWithFallbackAllowance(
      groqModel,
      groqResult.model,
      groqResult.inputTokens,
      groqResult.outputTokens,
      SUGGEST_PROFILE_SYSTEM_PROMPT.length + userPrompt.length,
      MAX_OUTPUT_TOKENS,
      groqResult.primaryNotBilled,
    );
    await settleAICost(admin, {
      requestId,
      endpoint: "ai-suggest-profile",
      model: groqResult.model,
      inputTokens: groqResult.inputTokens,
      outputTokens: groqResult.outputTokens,
      costUsd,
      responseTimeMs: elapsed,
    });
    reserved = false;
    const consentAfterInference = await checkAIConsent(admin, userId);
    if (!isSameAIConsentEvent(consentAfterInference, aiConsent.eventId)) {
      return new Response(JSON.stringify({ error: consentAfterInference.unavailable ? "ai_consent_status_unavailable" : "ai_consent_required" }), {
        status: consentAfterInference.unavailable ? 503 : 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(
      JSON.stringify({
        suggestions: normalized,
        economicContext: {
          inflationRate: 0,
          snapshotDate: new Date().toISOString(),
          currencySymbol: "₵",
        },
        modelUsed: groqResult.model,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    const elapsed = Date.now() - started;

    if (reserved) {
      try {
        if (providerResult) {
          await settleAICost(admin, {
            requestId,
            endpoint: "ai-suggest-profile",
            model: providerResult.model,
            inputTokens: providerResult.inputTokens,
            outputTokens: providerResult.outputTokens,
            costUsd: estimateGroqCostWithFallbackAllowance(
              groqModel,
              providerResult.model,
              providerResult.inputTokens,
              providerResult.outputTokens,
              promptCharacters,
              MAX_OUTPUT_TOKENS,
              providerResult.primaryNotBilled,
            ),
            responseTimeMs: elapsed,
            status: "error",
          });
        } else if (providerAttempted) {
          await settleAICost(admin, {
            requestId,
            endpoint: "ai-suggest-profile",
            model: groqModel,
            inputTokens: null,
            outputTokens: null,
            costUsd: costAfterFailure(e, reservedUsd),
            responseTimeMs: elapsed,
            status: "error",
          });
        } else {
          await releaseAICost(admin, requestId);
        }
      } catch (costError) {
        console.error("[ai-suggest-profile] Cost finalization failed", safeAIErrorName(costError));
      }
    }

    if (e && typeof e === "object" && "issues" in e) {
      const issueCount = Array.isArray(e.issues) ? e.issues.length : 0;
      console.error("[ai-suggest-profile] Validation failed", issueCount);
      return new Response(JSON.stringify({
        error: "validation_failed",
        detail: "The AI response did not match the expected format",
      }), {
        status: 422,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } else {
      console.error(
        "[ai-suggest-profile] Internal error:",
        safeAIErrorName(e),
      );
    }

    return new Response(
      JSON.stringify({
        error: "suggestion_failed",
        detail: "An internal error occurred",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
