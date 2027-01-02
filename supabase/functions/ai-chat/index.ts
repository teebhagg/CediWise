/**
 * ai-chat — tier-limited conversational AI with SSE output (Groq streaming in, chunked JSON out).
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isActionReply, makeStreamUnescaper, replyFromStreamError, salvagePartialText } from "../_shared/ai/chatStreamText.ts";
import {
  assembleUserContext,
} from "../_shared/ai/aiContextAssembly.ts";
import { assembleSmeContext } from "../_shared/ai/smeContext.ts";
import {
  chatResponseSchema,
  stripJsonFence,
} from "../_shared/ai/aiResponseValidation.ts";
import {
  chatUnifiedSystemPrompt,
  formatExtractionMessage,
  MEMORY_EXTRACTION_PROMPT,
} from "../_shared/ai/aiPromptTemplates.ts";
import { resolveChatAction } from "../_shared/ai/aiActionResolution.ts";
import { corsHeaders } from "../_shared/ai/cors.ts";
import { recentHistory, worthRemembering } from "../_shared/ai/aiMemoryGate.ts";
import { getAITier } from "../_shared/ai/aiEntitlement.ts";
import {
  calendarDateInTimeZone,
} from "../_shared/ai/aiTimezone.ts";
import {
  chatLimitForTier,
} from "../_shared/ai/aiTierLimits.ts";
import { estimateGroqCostUsd, estimateGroqCostWithFallbackAllowance, estimateMaximumGroqCostUsd, estimateTokens, reserveAICost, releaseAICost, settleAICost, wasNotBilled } from "../_shared/ai/aiCostTracker.ts";
import { safeAIErrorName } from "../_shared/ai/aiSafeDiagnostics.ts";
import { readAIMemoryGeneration } from "../_shared/ai/aiMemoryGeneration.ts";
import { checkAIConsent, isSameAIConsentEvent } from "../_shared/ai/aiConsent.ts";
import { AI_CONSENT_POLICY_VERSION, monthlyCostCapUsd } from "../_shared/ai/aiPolicy.ts";
import { capSessionSummaries, lastingAIMemoryEntries, mergeAIMemoryEntries, mergeLastingAIMemoryEntries } from "../_shared/ai/aiMemoryRetention.ts";

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

type GroqStreamDelta = {
  choices?: Array<{ delta?: { content?: string }; finish_reason?: string | null }>;
};

// Global in-memory map for burst protection (R7)
// Since Deno isolates stay warm for some time, this offers simple but effective
// burst rate-limiting across sequential requests hitting the same instance.
const burstTracker = new Map<string, number[]>();

function checkBurstLimit(userId: string): boolean {
  const now = Date.now();
  const windowMs = 60000; // 1 minute
  const maxRequests = 5; // allow 5 requests per minute

  let timestamps = burstTracker.get(userId) || [];
  timestamps = timestamps.filter(t => now - t < windowMs);
  
  if (timestamps.length >= maxRequests) {
    burstTracker.set(userId, timestamps);
    return false; // Rate limited
  }
  
  timestamps.push(now);
  burstTracker.set(userId, timestamps);
  
  // Cleanup to prevent unbounded memory growth if many users hit the same isolate
  if (burstTracker.size > 10000) {
    for (const [k, v] of burstTracker.entries()) {
      if (!v.length || v[v.length - 1] < now - windowMs) {
        burstTracker.delete(k);
      }
    }
  }
  
  return true;
}

function sseLine(obj: Record<string, unknown>): string {
  return `data: ${JSON.stringify(obj)}\n\n`;
}

async function readGroqStreamToText(
  body: ReadableStream<Uint8Array> | null,
  onToken?: (token: string) => void,
): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  let full = "";
  let inputTokens = 0;
  let outputTokens = 0;
  if (!body) return { text: full, inputTokens, outputTokens };
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";

  // Better state machine for streaming JSON content
  let isStreamingText = false;
  // Once the "text" value has closed, later matches of "text" must not restart streaming (that re-sent the whole reply).
  let textDone = false;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data: ")) continue;
        const data = trimmed.slice(6).trim();
        if (data === "[DONE]") continue;
        try {
          const json = JSON.parse(data) as GroqStreamDelta & {
            usage?: { prompt_tokens?: number; completion_tokens?: number };
            error?: { code?: string };
          };
          if (json.error) {
            const recovered = replyFromStreamError(json.error);
            if (recovered) full = recovered;
            else console.error("Groq stream error:", json.error.code ?? "unknown");
          }
          if (json.usage) {
            inputTokens = Number(json.usage.prompt_tokens ?? inputTokens) || inputTokens;
            outputTokens = Number(json.usage.completion_tokens ?? outputTokens) ||
              outputTokens;
          }
          const piece = json.choices?.[0]?.delta?.content;
          if (piece) {
            full += piece;

            if (onToken) {
              if (!isStreamingText && !textDone && !isActionReply(full)) {
                // If we see "text":" start streaming
                const match = full.match(/"text"\s*:\s*"/);
                if (match) {
                  isStreamingText = true;
                  const startIdx = match.index! + match[0].length;
                  const initialPiece = full.slice(startIdx);
                  
                  let unescapedQuoteIdx = -1;
                  for (let i = 0; i < initialPiece.length; i++) {
                    if (initialPiece[i] === '"' && (i === 0 || initialPiece[i-1] !== '\\')) {
                      unescapedQuoteIdx = i;
                      break;
                    }
                  }

                  if (unescapedQuoteIdx !== -1) {
                    onToken(initialPiece.slice(0, unescapedQuoteIdx));
                    isStreamingText = false;
                    textDone = true;
                  } else if (initialPiece) {
                    onToken(initialPiece);
                  }
                }
              } else if (isStreamingText) {
                let unescapedQuoteIdx = -1;
                for (let i = 0; i < piece.length; i++) {
                  if (piece[i] === '"' && (i === 0 || piece[i-1] !== '\\')) {
                    unescapedQuoteIdx = i;
                    break;
                  }
                }

                if (unescapedQuoteIdx !== -1) {
                   onToken(piece.slice(0, unescapedQuoteIdx));
                   isStreamingText = false;
                   textDone = true;
                } else {
                   onToken(piece);
                }
              }
            }
          }
        } catch {
          // ignore malformed stream lines
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
  return { text: full, inputTokens, outputTokens };
}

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

  const tz = req.headers.get("X-User-Timezone") ?? "Africa/Accra";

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

  let bodyParsed: unknown;
  try {
    bodyParsed = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (bodyParsed === null || typeof bodyParsed !== "object" || Array.isArray(bodyParsed)) {
    return new Response(JSON.stringify({ error: "invalid_request_body" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const body = bodyParsed as {
    session_id?: string;
    message?: string;
    context_type?: "budget" | "debt" | "sme";
  };
  const isSmeChat = body.context_type === "sme";

  const sessionId = typeof body.session_id === "string"
    ? body.session_id
    : "";
  const userMessage = typeof body.message === "string"
    ? body.message.trim()
    : "";
  const sessionUuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  if (!sessionId || !sessionUuidRegex.test(sessionId)) {
    return new Response(JSON.stringify({ error: "invalid_session_id" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  if (!userMessage || userMessage.length > 2000) {
    return new Response(JSON.stringify({ error: "invalid_message" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (!groqKey) {
    return new Response(JSON.stringify({ error: "AI provider unavailable" }), {
      status: 503,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (!checkBurstLimit(userId)) {
    return new Response(
      JSON.stringify({ error: "rate_limit_burst", detail: "Please wait a moment before sending another message." }),
      { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  const usageDate = calendarDateInTimeZone(new Date(), tz);

  const [
    historyRes,
    assembledCtx,
  ] = await Promise.all([
    admin.from("ai_chat_history").select("role, content").eq("user_id", userId).eq("session_id", sessionId).gte("created_at", new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString()).order("created_at", { ascending: false }).order("role", { ascending: true }).limit(10),
    (isSmeChat ? assembleSmeContext(admin, userId) : assembleUserContext(admin, userId)).catch(e => ({ error: e })),
  ]);

  if ('error' in assembledCtx && assembledCtx.error) {
    console.error("AI context assembly failed", safeAIErrorName(assembledCtx.error));
    return new Response(
      JSON.stringify({ error: "context_failed", detail: "Your financial context could not be loaded. Please try again." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  const contextText = assembledCtx.text || "";

  const aiTier = await getAITier(admin, userId);
  if (aiTier.unavailable) {
    return new Response(JSON.stringify({ error: "ai_plan_unavailable" }), {
      status: 503,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const effective = aiTier.tier;
  // Business ledger data is only offered to the SME plan.
  if (isSmeChat && effective !== "sme") {
    return new Response(JSON.stringify({ error: "sme_plan_required" }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  // Newest 10 were fetched; put them back in order. A turn's two rows share a timestamp, so role breaks the tie.
  const historyRows = historyRes.data?.slice().reverse();
  const limit = chatLimitForTier(effective);
  const reservationId = crypto.randomUUID();
  const { data: reservationResult, error: reservationError } = await admin.rpc(
    "reserve_ai_chat_message",
    {
      p_user_id: userId,
      p_usage_date: usageDate,
      p_timezone: tz,
      p_limit: limit,
      p_request_id: reservationId,
    },
  );
  if (reservationError) {
    console.error("AI usage reservation failed:", safeAIErrorName(reservationError));
    return new Response(
      JSON.stringify({ error: "usage_reservation_failed" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
  const reservation = Array.isArray(reservationResult) ? reservationResult[0] : reservationResult;
  const used = Number(reservation?.used ?? 0) || 0;
  if (!reservation?.allowed) {
    return new Response(
      JSON.stringify({
        error: "limit_reached",
        limit,
        used,
        tier: effective,
      }),
      { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  const contextType = body.context_type === "debt" ? "debt" : isSmeChat ? "sme" : "budget";
  const memoryBlock = ""; // MEMORY.md is already part of the context

  const historyMessages =
    historyRows?.map((r: { role: string; content: string }) => {
      if (r.role === "assistant") {
        try {
          const j = JSON.parse(r.content) as { text?: string };
          const t = typeof j.text === "string" ? j.text : r.content;
          return {
            role: "assistant" as const,
            content: t.slice(0, 8000),
          };
        } catch {
          return {
            role: "assistant" as const,
            content: String(r.content).slice(0, 8000),
          };
        }
      }
      if (r.role === "user") {
        return {
          role: "user" as const,
          content: String(r.content).slice(0, 8000),
        };
      }
      return null;
    }).filter(Boolean) as { role: "user" | "assistant"; content: string }[]
    ?? [];

  const systemPrompt = chatUnifiedSystemPrompt(contextText, contextType);

  const msgs = [
    { role: "system" as const, content: systemPrompt },
    ...recentHistory(historyMessages),
    { role: "user" as const, content: userMessage },
  ];

  const started = Date.now();
  let modelUsed = groqModel;

  const dynamicMaxTokens = userMessage.length > 150 || historyMessages.length > 6 ? 2048 : 1024;
  const costRequestId = crypto.randomUUID();
  const reservedUsd = estimateMaximumGroqCostUsd(
    msgs.reduce((length, message) => length + message.content.length, 0),
    dynamicMaxTokens,
    [groqModel, groqFallback],
  );
  const costReservation = await reserveAICost(
    admin,
    userId,
    costRequestId,
    reservedUsd,
    monthlyCostCapUsd(effective),
  );
  if (costReservation.unavailable || !costReservation.allowed) {
    await admin.rpc("release_ai_chat_message", { p_request_id: reservationId });
    return new Response(JSON.stringify({ error: costReservation.unavailable ? "ai_cost_budget_unavailable" : "ai_monthly_cost_limit_reached" }), {
      status: costReservation.unavailable ? 503 : 429,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  let costReserved = true;

  const consentBeforeProvider = await checkAIConsent(admin, userId);
  if (!isSameAIConsentEvent(consentBeforeProvider, aiConsent.eventId)) {
    await Promise.all([
      admin.rpc("release_ai_chat_message", { p_request_id: reservationId }),
      releaseAICost(admin, costRequestId),
    ]);
    return new Response(JSON.stringify({ error: consentBeforeProvider.unavailable ? "ai_consent_status_unavailable" : "ai_consent_required" }), {
      status: consentBeforeProvider.unavailable ? 503 : 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let providerAttempted = false;
  async function streamGroq(model: string) {
    const consent = await checkAIConsent(admin, userId);
    if (!isSameAIConsentEvent(consent, aiConsent.eventId)) {
      throw new Error(consent.unavailable ? "ai_consent_status_unavailable" : "ai_consent_required");
    }
    providerAttempted = true;
    const res = await fetch(groqUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${groqKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: msgs,
        stream: true,
        max_tokens: dynamicMaxTokens,
        temperature: 0.45,
        ...(model.includes("gpt-oss") ? { reasoning_effort: "low" } : {}),
        response_format: { type: "json_object" },
        stream_options: { include_usage: true },
      }),
      signal: AbortSignal.timeout(45_000),
    });
    return res;
  }

  let groqRes: Response;
  let primaryNotBilled = false;
  try {
    groqRes = await streamGroq(groqModel);
    modelUsed = groqModel;
    if (!groqRes.ok && groqFallback !== groqModel) {
      primaryNotBilled = wasNotBilled(groqRes.status);
      groqRes = await streamGroq(groqFallback);
      modelUsed = groqFallback;
    }
  } catch (error) {
    await admin.rpc("release_ai_chat_message", { p_request_id: reservationId });
    const consentDenied = error instanceof Error && error.message === "ai_consent_required";
    const consentUnavailable = error instanceof Error && error.message === "ai_consent_status_unavailable";
    const finalizeCost = providerAttempted
      ? settleAICost(admin, {
        requestId: costRequestId,
        endpoint: "ai-chat",
        model: modelUsed,
        inputTokens: null,
        outputTokens: null,
        costUsd: reservedUsd,
        responseTimeMs: Date.now() - started,
        status: "error",
      })
      : releaseAICost(admin, costRequestId);
    await finalizeCost.catch((settlementError) => console.error("AI chat cost finalization failed", safeAIErrorName(settlementError)));
    costReserved = false;
    console.error("Groq request failed:", safeAIErrorName(error));
    return new Response(
      JSON.stringify({ error: consentUnavailable ? "ai_consent_status_unavailable" : consentDenied ? "ai_consent_required" : "groq_unavailable" }),
      { status: consentUnavailable ? 503 : consentDenied ? 403 : 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
  if (!groqRes.ok) {
    const nothingBilled = wasNotBilled(groqRes.status) && (primaryNotBilled || modelUsed === groqModel);
    await admin.rpc("release_ai_chat_message", { p_request_id: reservationId });
    await settleAICost(admin, {
      requestId: costRequestId,
      endpoint: "ai-chat",
      model: modelUsed,
      inputTokens: null,
      outputTokens: null,
      costUsd: nothingBilled ? 0 : reservedUsd,
      responseTimeMs: Date.now() - started,
      status: "error",
    }).catch((settlementError) => console.error("AI chat cost settlement failed", safeAIErrorName(settlementError)));
    costReserved = false;
    return new Response(
      JSON.stringify({ error: "groq_http", detail: "The AI service could not complete this request. Please try again." }),
      { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder();
      let rawCompletion: string;
      let inputTokens: number;
      let outputTokens: number;
      try {
        const emitText = makeStreamUnescaper((text) => {
          controller.enqueue(enc.encode(sseLine({ type: "token", text })));
        });
        ({ text: rawCompletion, inputTokens, outputTokens } =
          await readGroqStreamToText(groqRes.body, emitText));
      } catch (error) {
        await admin.rpc("release_ai_chat_message", { p_request_id: reservationId });
        await settleAICost(admin, {
          requestId: costRequestId,
          endpoint: "ai-chat",
          model: modelUsed,
          inputTokens: null,
          outputTokens: null,
          costUsd: reservedUsd,
          responseTimeMs: Date.now() - started,
          status: "error",
        }).catch((settlementError) => console.error("AI chat cost settlement failed", safeAIErrorName(settlementError)));
        costReserved = false;
        console.error("Groq stream failed:", safeAIErrorName(error));
        controller.enqueue(enc.encode(sseLine({ type: "error", error: "groq_stream_failed" })));
        controller.close();
        return;
      }
      inputTokens = inputTokens > 0
        ? inputTokens
        : estimateTokens(msgs.reduce((length, message) => length + message.content.length, 0));
      outputTokens = outputTokens > 0
        ? outputTokens
        : Math.min(dynamicMaxTokens, estimateTokens(rawCompletion.length) + 200); // 200 covers unseen reasoning
      const { error: completionError } = await admin.rpc("complete_ai_chat_message", { p_request_id: reservationId });
      if (completionError) {
        console.error("AI usage completion update failed:", safeAIErrorName(completionError));
      }

      try {
        await settleAICost(admin, {
          requestId: costRequestId,
          endpoint: "ai-chat",
          model: modelUsed,
          inputTokens,
          outputTokens,
          costUsd: estimateGroqCostWithFallbackAllowance(
            groqModel,
            modelUsed,
            inputTokens,
            outputTokens,
            msgs.reduce((length, message) => length + message.content.length, 0),
            dynamicMaxTokens,
            primaryNotBilled,
          ),
          responseTimeMs: Date.now() - started,
        });
        costReserved = false;
      } catch (costError) {
        console.error("AI chat cost settlement failed", safeAIErrorName(costError));
      }

      const elapsed = Date.now() - started;

      let parsed: unknown;
      try {
        parsed = JSON.parse(stripJsonFence(rawCompletion));
      } catch {
        // Keep the text that already streamed when the JSON was cut off; only fall back when there is none.
        const salvaged = salvagePartialText(rawCompletion);
        parsed = {
          type: "text",
          text: (isActionReply(rawCompletion)
            ? "I couldn't finish preparing that change, so nothing was saved. Please ask me again."
            : salvaged) ?? "I had a little trouble with that one. Could you try rephrasing your question? I'm here to help.",
        };
      }

      const validated = chatResponseSchema.safeParse(parsed);
      const message = validated.success
        ? resolveChatAction(
          validated.data,
          "catalog" in assembledCtx ? assembledCtx.catalog : { categories: [], debts: [] },
          { actionsAllowed: !isSmeChat, today: usageDate },
        )
        : {
          type: "text" as const,
          text: "That didn't come through clearly on my end. Please try asking in a different way — I want to give you the best answer.",
        };

      // Lets the app record what the user did with this proposal, on any device.
      const actionId = message.type === "action" ? crypto.randomUUID() : null;

      const backgroundPersistence = async () => {
        try {
          const { data: chatPersisted, error: chatPersistError } = await admin.rpc("persist_ai_content", {
            p_user_id: userId,
            p_policy_version: AI_CONSENT_POLICY_VERSION,
            p_content_kind: "chat_turn",
            p_payload: {
              expected_consent_event_id: aiConsent.eventId,
              session_id: sessionId,
              user_content: userMessage,
              assistant_content: JSON.stringify(message),
              user_metadata: { tz },
              assistant_metadata: { model: modelUsed, ...(actionId ? { action_id: actionId } : {}) },
            },
          });
          if (chatPersistError) throw chatPersistError;
          if (chatPersisted !== true) return;

          // R13: Conditional memory extraction
          if ((userMessage.length > 25 || rawCompletion.length > 250) && worthRemembering(userMessage)) {
            // Read here, not from the request's context: business chats load no memory, and saving
            // from an empty copy would erase everything already remembered.
            const readMemory = async () => {
              const { data, error } = await admin.from("ai_user_context")
                .select("summary, summary_updated_at, preferences, key_facts, session_summaries")
                .eq("user_id", userId).eq("context_type", "general").maybeSingle();
              if (error) throw error;
              return data;
            };
            // First, so anything the person forgets from here on stops this save.
            const memoryGeneration = await readAIMemoryGeneration(admin, userId);
            const known = await readMemory();
            const remembered = [
              ...lastingAIMemoryEntries(known?.key_facts),
              ...lastingAIMemoryEntries(known?.preferences),
            ].map((entry) => entry.value);
            const extractionRequestId = crypto.randomUUID();
            const extractionMessage = formatExtractionMessage(
              historyMessages,
              userMessage,
              remembered,
            );
            const extractionPromptCharacters = MEMORY_EXTRACTION_PROMPT.length + extractionMessage.length;
            const extractionMaxOutputTokens = 500;
            const extractionReservedUsd = estimateMaximumGroqCostUsd(
              extractionPromptCharacters,
              extractionMaxOutputTokens,
              ["openai/gpt-oss-20b"],
            );
            const extractionReservation = await reserveAICost(
              admin,
              userId,
              extractionRequestId,
              extractionReservedUsd,
              monthlyCostCapUsd(effective),
            );
            if (!extractionReservation.unavailable && extractionReservation.allowed) {
            const extractionConsent = await checkAIConsent(admin, userId);
            if (!isSameAIConsentEvent(extractionConsent, aiConsent.eventId)) {
              await releaseAICost(admin, extractionRequestId);
              return;
            }
            let extRes: Response;
            try {
              extRes = await fetch(groqUrl, {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${groqKey}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  model: "openai/gpt-oss-20b",
                  max_tokens: 500,
                  reasoning_effort: "low",
                  messages: [
                    { role: "system", content: MEMORY_EXTRACTION_PROMPT },
                    { role: "user", content: extractionMessage },
                  ],
                  response_format: { type: "json_object" },
                }),
                signal: AbortSignal.timeout(30_000),
              });
            } catch (error) {
              await settleAICost(admin, {
                requestId: extractionRequestId,
                endpoint: "ai-chat-memory-extraction",
                model: "openai/gpt-oss-20b",
                inputTokens: null,
                outputTokens: null,
                costUsd: extractionReservedUsd,
                responseTimeMs: Date.now() - started,
                status: "error",
              });
              throw error;
            }

          if (extRes.ok) {
            let extJson: {
              choices?: Array<{ message?: { content?: unknown } }>;
              usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
            };
            try {
              extJson = await extRes.json() as typeof extJson;
            } catch (error) {
              await settleAICost(admin, {
                requestId: extractionRequestId,
                endpoint: "ai-chat-memory-extraction",
                model: "openai/gpt-oss-20b",
                inputTokens: null,
                outputTokens: null,
                costUsd: extractionReservedUsd,
                responseTimeMs: Date.now() - started,
                status: "error",
              });
              throw error;
            }
            const extractedContent = typeof extJson?.choices?.[0]?.message?.content === "string"
              ? extJson.choices[0].message.content
              : "";
            const extractionInputTokens = Number(extJson?.usage?.prompt_tokens) > 0
              ? Number(extJson.usage.prompt_tokens)
              : estimateTokens(extractionPromptCharacters);
            const extractionOutputTokens = Number(extJson?.usage?.completion_tokens) > 0
              ? Number(extJson.usage.completion_tokens)
              : extractionMaxOutputTokens;
            await settleAICost(admin, {
              requestId: extractionRequestId,
              endpoint: "ai-chat-memory-extraction",
              model: "openai/gpt-oss-20b",
              inputTokens: extractionInputTokens,
              outputTokens: extractionOutputTokens,
              costUsd: estimateGroqCostUsd(
                "openai/gpt-oss-20b",
                extractionInputTokens,
                extractionOutputTokens,
              ),
              responseTimeMs: Date.now() - started,
            });
            const extracted = JSON.parse(extractedContent || "{}") as Record<string, unknown>;
            const boundedStrings = (value: unknown): string[] => Array.isArray(value)
              ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
                .map((item) => item.trim().slice(0, 300)).slice(0, 20)
              : [];
            const extractedPreferences = boundedStrings(extracted.preferences);
            const extractedFacts = boundedStrings(extracted.key_facts);
            const outdated = boundedStrings(extracted.outdated);
            const extractedSummary = typeof extracted.session_summary === "string"
              ? extracted.session_summary.trim().slice(0, 1000)
              : "";
            // Read again: another chat may have saved while the model was working.
            const memoryRow = await readMemory();
            const memoryUpdatedAt = new Date().toISOString();
            const newPrefs = mergeLastingAIMemoryEntries(
              memoryRow?.preferences,
              extractedPreferences,
              new Date(memoryUpdatedAt),
              outdated,
            );
            const newFacts = mergeLastingAIMemoryEntries(
              memoryRow?.key_facts,
              extractedFacts,
              new Date(memoryUpdatedAt),
              outdated,
            );
            const freshSummaries = capSessionSummaries(mergeAIMemoryEntries(
              memoryRow?.session_summaries,
              extractedSummary ? [extractedSummary] : [],
              new Date(memoryUpdatedAt),
            ));
            const previousSummary = typeof memoryRow?.summary === "string" ? memoryRow.summary : "";
            const summary = extractedSummary || previousSummary || "User is managing their finances with CediWise AI.";

            const { data: memorySaved, error: memorySaveError } = await admin.rpc("persist_ai_content", {
              p_user_id: userId,
              p_policy_version: AI_CONSENT_POLICY_VERSION,
              p_content_kind: "user_context",
              p_payload: {
                expected_consent_event_id: aiConsent.eventId,
                expected_memory_generation: memoryGeneration,
                context_type: "general",
                preferences: newPrefs,
                key_facts: newFacts,
                session_summaries: freshSummaries,
                summary,
                summary_updated_at: extractedSummary ? memoryUpdatedAt : memoryRow?.summary_updated_at ?? memoryUpdatedAt,
              },
            });
            if (memorySaveError) throw memorySaveError;
            if (memorySaved !== true) console.log("AI memory not saved: memory or consent changed meanwhile");
          } else {
              await settleAICost(admin, {
                requestId: extractionRequestId,
                endpoint: "ai-chat-memory-extraction",
                model: "openai/gpt-oss-20b",
                inputTokens: null,
                outputTokens: null,
                costUsd: wasNotBilled(extRes.status) ? 0 : extractionReservedUsd,
                responseTimeMs: Date.now() - started,
                status: "error",
              });
            }
          }
          }
        } catch (e) {
          console.error("Async persistence/memory failed:", safeAIErrorName(e));
          if (costReserved && !providerAttempted) {
            await releaseAICost(admin, costRequestId).catch((releaseError) => {
              console.error("AI chat cost reservation release failed", safeAIErrorName(releaseError));
            });
            costReserved = false;
          }
        }
      };

      // Runs after the reply, but the platform must be told to keep the function alive until it is saved.
      const persistence = backgroundPersistence().catch((error) => {
        console.error("Async persistence/memory failed:", safeAIErrorName(error));
      });
      if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(persistence);

      // Action wording is not streamed as it is written. Installed apps only show streamed text, so send the checked wording.
      if (message.type === "action") controller.enqueue(enc.encode(sseLine({ type: "token", text: message.text })));
      controller.enqueue(
        enc.encode(
          sseLine({
            type: "done",
            message,
            ...(actionId ? { action_id: actionId } : {}),
            usage: {
              remaining: Math.max(0, limit - used),
              limit,
              tier: effective,
            },
          }),
        ),
      );
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      ...corsHeaders,
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
});
