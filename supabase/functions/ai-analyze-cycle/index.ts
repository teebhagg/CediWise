/**
 * ai-analyze-cycle — Background worker that analyzes a completed cycle
 * and appends a compressed insight to the user's ai_user_context.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/ai/cors.ts";
import { getAITier } from "../_shared/ai/aiEntitlement.ts";
import { monthlyCostCapUsd } from "../_shared/ai/aiPolicy.ts";
import { estimateGroqCostUsd, estimateMaximumGroqCostUsd, reserveAICost, releaseAICost, settleAICost, estimateTokens, wasNotBilled } from "../_shared/ai/aiCostTracker.ts";
import { safeAIErrorName } from "../_shared/ai/aiSafeDiagnostics.ts";
import { readAIMemoryGeneration } from "../_shared/ai/aiMemoryGeneration.ts";
import { checkAIConsent, isSameAIConsentEvent } from "../_shared/ai/aiConsent.ts";
import { AI_CONSENT_POLICY_VERSION } from "../_shared/ai/aiPolicy.ts";
import { capSessionSummaries, freshAIMemoryEntries, lastingAIMemoryEntries, freshAIMemorySummary, memoryEntryText, mergeAIMemoryEntries } from "../_shared/ai/aiMemoryRetention.ts";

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

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const groqKey = Deno.env.get("GROQ_API_KEY") ?? "";
  const groqModel = "openai/gpt-oss-20b";
  const groqUrl = Deno.env.get("GROQ_API_URL") ?? "https://api.groq.com/openai/v1/chat/completions";
  const groqTimeoutParsed = Number(Deno.env.get("GROQ_FETCH_TIMEOUT_MS"));
  const groqFetchTimeoutMs =
    Number.isFinite(groqTimeoutParsed) && groqTimeoutParsed > 0 ? groqTimeoutParsed : 5000;

  // Internal/service calls: x-internal-service-token must match service role key (never send that key as Bearer).
  // User calls: Authorization Bearer JWT must belong to body.user_id.
  const internalToken = (req.headers.get("x-internal-service-token") ?? "").trim();
  const authHeader = req.headers.get("Authorization");
  const isInternalCall = internalToken !== "";

  if (!isInternalCall && !authHeader?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "Missing authorization" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (!supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ error: "Server misconfigured" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Use service role because this is an administrative background task.
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let authenticatedUserId: string | null = null;
  if (internalToken !== "") {
    if (internalToken !== serviceKey) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  } else {
    const jwt = (authHeader ?? "").slice("Bearer ".length).trim();
    const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    authenticatedUserId = userData.user.id;
  }

  let bodyParsed: unknown;
  let requestId: string | null = null;
  let reservedUsd = 0;
  let providerAttempted = false;
  try {
    bodyParsed = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (bodyParsed === null || typeof bodyParsed !== "object" || Array.isArray(bodyParsed)) {
    return new Response(JSON.stringify({ error: "Invalid request body" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const body = bodyParsed as Record<string, unknown>;
  const cycle_id = typeof body.cycle_id === "string" ? body.cycle_id.trim() : "";
  const user_id = typeof body.user_id === "string" ? body.user_id.trim() : "";
  if (!cycle_id || !user_id) {
    return new Response(JSON.stringify({ error: "Missing cycle_id or user_id" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (authenticatedUserId !== null && authenticatedUserId !== user_id) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const aiConsent = await checkAIConsent(admin, user_id);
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

  if (!groqKey) {
    return new Response(JSON.stringify({ error: "AI provider unavailable" }), {
      status: 503,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const skipped = (reason: string) =>
    new Response(JSON.stringify({ success: true, cycle_id, insight: "", skipped: reason }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  try {
    const started = Date.now();

    // 1. Fetch Cycle
    const { data: cycle, error: cycleErr } = await admin
      .from("budget_cycles")
      .select("start_date, end_date, needs_pct, wants_pct, savings_pct")
      .eq("id", cycle_id)
      .eq("user_id", user_id)
      .maybeSingle();

    if (cycleErr || !cycle) {
      return new Response(JSON.stringify({ error: "Cycle not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 2. Fetch Categories
    const { data: categories } = await admin
      .from("budget_categories")
      .select("id, name, bucket, limit_amount")
      .eq("cycle_id", cycle_id);

    // 3. Fetch Transactions
    const { data: txns } = await admin
      .from("budget_transactions")
      .select("amount, bucket, category_id")
      .eq("cycle_id", cycle_id);

    if (!categories || !txns) {
      return new Response(JSON.stringify({ error: "Could not fetch cycle details" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (txns.length === 0) return skipped("nothing_logged");

    // 4. Assemble Data
    let needsSpent = 0, wantsSpent = 0, savingsSpent = 0;
    const spentByCat: Record<string, number> = {};
    for (const cat of categories) spentByCat[cat.id] = 0;

    for (const tx of txns) {
      const amt = Number(tx.amount) || 0;
      if (tx.bucket === "needs") needsSpent += amt;
      else if (tx.bucket === "wants") wantsSpent += amt;
      else savingsSpent += amt;

      if (tx.category_id && spentByCat[tx.category_id] !== undefined) {
        spentByCat[tx.category_id] += amt;
      }
    }

    // Cycles start on payday, so the month of the start date can be the wrong one.
    const monthLabel = `${cycle.start_date} to ${cycle.end_date}`;

    // Checked before paying for an answer that would be thrown away.
    const readMemory = async () => {
      const { data, error } = await admin
        .from("ai_user_context")
        .select("session_summaries, summary, summary_updated_at, updated_at, preferences, key_facts")
        .eq("user_id", user_id)
        .eq("context_type", "general")
        .maybeSingle();
      if (error) {
        console.error("[ai-analyze-cycle] ai_user_context select failed", safeAIErrorName(error));
        throw new Error("ai_user_context read failed");
      }
      return data;
    };
    const now = new Date();
    const saved = freshAIMemoryEntries((await readMemory())?.session_summaries, now);
    if (saved.some((entry) => memoryEntryText(entry)?.startsWith(`[CYCLE INSIGHT - ${monthLabel}]`))) {
      return skipped("already_saved");
    }

    let dataString = `Cycle: ${monthLabel}\n`;
    dataString += `Spent: Needs ₵${needsSpent.toFixed(2)}, Wants ₵${wantsSpent.toFixed(2)}. Put aside for savings: ₵${savingsSpent.toFixed(2)}\n`;
    dataString += `Category Breakdown:\n`;
    
    for (const cat of categories) {
      const spent = spentByCat[cat.id] || 0;
      const lim = Number(cat.limit_amount) || 0;
      dataString += cat.bucket === "savings"
        ? `- ${cat.name}: put aside ₵${spent.toFixed(2)}, goal ₵${lim.toFixed(2)}\n`
        : `- ${cat.name}: spent ₵${spent.toFixed(2)}, limit ₵${lim.toFixed(2)}\n`;
    }

    // 5. LLM Analysis
    const prompt = `You are a financial analysis agent.
Analyze the following completed budget cycle data.
Identify 1-2 behavioral trends, overspending areas, or successes.
Putting aside more than a savings goal is a success, never overspending.
Compress this into a SINGLE plain sentence of at most 35 words, using only the figures below.
Do NOT use markdown. Do NOT use newlines. Use the ₵ symbol for GHS.

Data:
${dataString}`;

    requestId = crypto.randomUUID();
    reservedUsd = estimateMaximumGroqCostUsd(prompt.length, 400, [groqModel]);
    const aiTier = await getAITier(admin, user_id);
    if (aiTier.unavailable) {
      return new Response(JSON.stringify({ error: "ai_plan_unavailable" }), { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (aiTier.tier === "free") {
      return new Response(JSON.stringify({ error: "ai_plan_required" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const reservation = await reserveAICost(
      admin,
      user_id,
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

    const consentBeforeProvider = await checkAIConsent(admin, user_id);
    if (!isSameAIConsentEvent(consentBeforeProvider, aiConsent.eventId)) {
      await releaseAICost(admin, requestId);
      requestId = null;
      return new Response(JSON.stringify({ error: consentBeforeProvider.unavailable ? "ai_consent_status_unavailable" : "ai_consent_required" }), {
        status: consentBeforeProvider.unavailable ? 503 : 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const beforeFetchConsent = await checkAIConsent(admin, user_id);
    if (!isSameAIConsentEvent(beforeFetchConsent, aiConsent.eventId)) {
      await releaseAICost(admin, requestId);
      requestId = null;
      return new Response(JSON.stringify({ error: "ai_consent_required" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const timeoutSignal = AbortSignal.timeout(groqFetchTimeoutMs);

    let res: Response;
    try {
      providerAttempted = true;
      res = await fetch(groqUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${groqKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: groqModel,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.3,
          max_tokens: 400,
          // Without this the model can spend the whole limit thinking and answer nothing.
          reasoning_effort: "low",
        }),
        signal: timeoutSignal,
      });
    } catch (e) {
      const aborted =
        (e instanceof DOMException && e.name === "AbortError") ||
        (e instanceof Error && e.name === "AbortError");
      if (aborted) {
        await settleAICost(admin, {
          requestId,
          endpoint: "ai-analyze-cycle",
          model: groqModel,
          inputTokens: null,
          outputTokens: null,
          costUsd: reservedUsd,
          responseTimeMs: Date.now() - started,
          status: "error",
        });
        requestId = null;
        return new Response(
          JSON.stringify({
            error: "groq_request_timeout",
            detail: `Groq request exceeded ${groqFetchTimeoutMs}ms`,
          }),
          {
            status: 504,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }
      throw e;
    }

    if (!res.ok) {
      await settleAICost(admin, {
        requestId,
        endpoint: "ai-analyze-cycle",
        model: groqModel,
        inputTokens: null,
        outputTokens: null,
        costUsd: wasNotBilled(res.status) ? 0 : reservedUsd,
        responseTimeMs: Date.now() - started,
        status: "error",
      });
      requestId = null;
      throw new Error(`Groq HTTP error ${res.status}`);
    }

    const json = await res.json();
    let content = json.choices?.[0]?.message?.content || "";
    const rawInsight = content.trim();

    // Usage tracking
    const inputTokens = Number(json.usage?.prompt_tokens) > 0
      ? Number(json.usage.prompt_tokens)
      : estimateTokens(prompt.length);
    const outputTokens = Number(json.usage?.completion_tokens) > 0
      ? Number(json.usage.completion_tokens)
      : 400;
    const elapsed = Date.now() - started;

    const costUsd = estimateGroqCostUsd(groqModel, inputTokens, outputTokens);
    await settleAICost(admin, {
      requestId,
      endpoint: "ai-analyze-cycle",
      model: groqModel,
      inputTokens,
      outputTokens,
      costUsd,
      responseTimeMs: elapsed,
    });
    requestId = null;

    const consentAfterInference = await checkAIConsent(admin, user_id);
    if (!isSameAIConsentEvent(consentAfterInference, aiConsent.eventId)) {
      return new Response(JSON.stringify({ error: consentAfterInference.unavailable ? "ai_consent_status_unavailable" : "ai_consent_required" }), {
        status: consentAfterInference.unavailable ? 503 : 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!rawInsight) throw new Error("empty_insight");

    // 6. Upsert ai_user_context (insert row if missing)
    const insightStr = `[CYCLE INSIGHT - ${monthLabel}]: ${rawInsight}`;

    // Read again: the person may have edited or cleared their memory meanwhile.
    const saveInsight = async () => {
      const memoryGeneration = await readAIMemoryGeneration(admin, user_id);
      const ctx = await readMemory();
      const merged = capSessionSummaries(mergeAIMemoryEntries(
        freshAIMemoryEntries(ctx?.session_summaries, now),
        [insightStr],
        now,
      ));
      const summary = freshAIMemorySummary(ctx?.summary, ctx?.summary_updated_at, ctx?.updated_at, now);

      return await admin.rpc("persist_ai_content", {
        p_user_id: user_id,
        p_policy_version: AI_CONSENT_POLICY_VERSION,
        p_content_kind: "user_context",
        p_payload: {
          expected_consent_event_id: aiConsent.eventId,
          expected_memory_generation: memoryGeneration,
          context_type: "general",
          summary: summary ?? "User is managing their finances with CediWise AI.",
          summary_updated_at: summary ? ctx?.summary_updated_at ?? ctx?.updated_at : now.toISOString(),
          preferences: lastingAIMemoryEntries(ctx?.preferences),
          key_facts: lastingAIMemoryEntries(ctx?.key_facts),
          session_summaries: merged,
        },
      });
    };
    // Refused if they changed it between the read and the save, so try once more with what is left.
    let { data: upserted, error: upsertErr } = await saveInsight();
    if (!upsertErr && upserted !== true) ({ data: upserted, error: upsertErr } = await saveInsight());

    if (upsertErr || upserted !== true) {
      console.error("[ai-analyze-cycle] ai_user_context upsert failed", safeAIErrorName(upsertErr));
      throw new Error("ai_user_context upsert failed");
    }

    return new Response(JSON.stringify({ success: true, cycle_id, insight: rawInsight }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (e) {
    // A completed reservation is immutable; this only releases an unfinished one.
    if (requestId !== null) {
      if (providerAttempted) {
        await settleAICost(admin, {
          requestId,
          endpoint: "ai-analyze-cycle",
          model: groqModel,
          inputTokens: null,
          outputTokens: null,
          costUsd: reservedUsd,
          responseTimeMs: 0,
          status: "error",
        }).catch((settlementError) => console.error("[ai-analyze-cycle] Cost settlement failed", safeAIErrorName(settlementError)));
      } else {
        await releaseAICost(admin, requestId).catch((releaseError) => {
          console.error("[ai-analyze-cycle] Cost reservation release failed", safeAIErrorName(releaseError));
        });
      }
    }
    console.error("ai-analyze-cycle failed:", safeAIErrorName(e));
    return new Response(JSON.stringify({ error: "cycle_analysis_failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
