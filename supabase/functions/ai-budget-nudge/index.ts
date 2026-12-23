/** Scheduled, consent-gated AI budget nudges. */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { assembleUserContext } from "../_shared/ai/aiContextAssembly.ts";
import { NUDGE_SYSTEM_PROMPT } from "../_shared/ai/aiPromptTemplates.ts";
import { parseBudgetNudgeResponse } from "../_shared/ai/aiBudgetNudgeValidation.ts";
import { safeAIErrorName } from "../_shared/ai/aiSafeDiagnostics.ts";
import { hasInternalServiceToken } from "../_shared/internalServiceAuth.ts";
import { checkAIConsent, getAIConsentUserIds, isSameAIConsentEvent } from "../_shared/ai/aiConsent.ts";
import { estimateGroqCostWithFallbackAllowance, estimateMaximumGroqCostUsd, reserveAICost, releaseAICost, settleAICost } from "../_shared/ai/aiCostTracker.ts";
import { groqChatCompletion } from "../_shared/ai/groqClient.ts";
import { AI_CONSENT_POLICY_VERSION, isWithinPushQuietHours, localCalendarDate, PUSH_DAILY_CAP } from "../_shared/ai/aiPolicy.ts";
import { corsHeaders } from "../_shared/ai/cors.ts";
import { sendExpoPushNotifications } from "../_shared/ai/expoPush.ts";
import { allowsScheduledNotification, getUserNotificationTimeZone } from "../_shared/ai/aiUserPreferences.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const CRON_SECRET = (Deno.env.get("CRON_SECRET") ?? "").trim();
const EXPO_ACCESS_TOKEN = Deno.env.get("EXPO_ACCESS_TOKEN") ?? "";
const GROQ_API_KEY = Deno.env.get("GROQ_API_KEY") ?? "";
const GROQ_MODEL = Deno.env.get("GROQ_MODEL") ?? "openai/gpt-oss-20b";
const GROQ_FALLBACK = Deno.env.get("GROQ_FALLBACK_MODEL") ?? "openai/gpt-oss-20b";
const GROQ_URL = Deno.env.get("GROQ_API_URL") ?? "https://api.groq.com/openai/v1/chat/completions";
const CORS_HEADERS = {
  ...corsHeaders,
  "Access-Control-Allow-Headers": `${corsHeaders["Access-Control-Allow-Headers"]}, x-internal-service-token`,
};
const NOTIFICATION_KIND = "N-AI-NUDGE";
const COOLDOWN_HOURS = 72;
const PAGE_SIZE = 200;
const MAX_OUTPUT_TOKENS = 500;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "method_not_allowed" }), {
    status: 405, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
  if (!hasInternalServiceToken(req, CRON_SECRET, SERVICE_ROLE_KEY)) return new Response(JSON.stringify({ error: "unauthorized" }), {
    status: 401, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !GROQ_API_KEY || !EXPO_ACCESS_TOKEN) return new Response(JSON.stringify({ error: "service_unavailable" }), {
    status: 503, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  let cursor: string | null = null;
  let checked = 0;
  let nudges = 0;
  let pushes = 0;
  let errors = 0;
  while (true) {
    const consentPage = await getAIConsentUserIds(admin, cursor, PAGE_SIZE, {
      requireReminders: true,
      requireActiveDevice: true,
    });
    if (consentPage.unavailable) {
      console.error("AI-consented user page unavailable");
      return new Response(JSON.stringify({ error: "consent_lookup_failed" }), {
        status: 503, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }
    if (consentPage.userIds.length === 0) break;
    cursor = consentPage.nextCursor;
    const { data: profiles, error: profileError } = await admin.from("profiles")
      .select("id,notification_preferences")
      .in("id", consentPage.userIds);
    if (profileError) {
      console.error("AI nudge profile page failed", safeAIErrorName(profileError));
      return new Response(JSON.stringify({ error: "profile_fetch_failed" }), {
        status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    for (const profile of profiles ?? []) {
      const userId = profile.id as string;
      checked++;
      if (!allowsScheduledNotification(profile.notification_preferences, NOTIFICATION_KIND)) continue;
      const now = new Date();
      const timezone = await getUserNotificationTimeZone(admin, userId);
      if (timezone.unavailable || isWithinPushQuietHours(now, timezone.timeZone)) continue;

      const consent = await checkAIConsent(admin, userId);
      if (!consent.consented || consent.unavailable || !consent.eventId) continue;
      const consentEventId = consent.eventId;
      const { data: devices, error: devicesError } = await admin.from("push_devices")
        .select("expo_push_token").eq("user_id", userId).eq("is_active", true);
      if (devicesError || !devices?.length) continue;

      let requestId: string | null = null;
      let reserved = false;
      let providerAttempted = false;
      let promptCharacters = 0;
      let reservedUsd = 0;
      let providerResult: Awaited<ReturnType<typeof groqChatCompletion>> | null = null;
      const started = Date.now();
      try {
        const { text: context, cycleId } = await assembleUserContext(admin, userId);
        promptCharacters = NUDGE_SYSTEM_PROMPT.length + context.length;
        if (!cycleId) continue;
        const latestConsent = await checkAIConsent(admin, userId);
        if (!isSameAIConsentEvent(latestConsent, consent.eventId)) continue;
        requestId = crypto.randomUUID();
        reservedUsd = estimateMaximumGroqCostUsd(promptCharacters, MAX_OUTPUT_TOKENS, [GROQ_MODEL, GROQ_FALLBACK]);
        const reservation = await reserveAICost(
          admin,
          userId,
          requestId,
          reservedUsd,
        );
        if (reservation.unavailable || !reservation.allowed) continue;
        reserved = true;
        const consentBeforeProvider = await checkAIConsent(admin, userId);
        if (!isSameAIConsentEvent(consentBeforeProvider, consent.eventId)) {
          await releaseAICost(admin, requestId);
          reserved = false;
          continue;
        }

        providerResult = await groqChatCompletion({
          apiKey: GROQ_API_KEY,
          apiUrl: GROQ_URL,
          model: GROQ_MODEL,
          fallbackModel: GROQ_FALLBACK,
          beforeAttempt: async () => {
            const currentConsent = await checkAIConsent(admin, userId);
            const allowed = isSameAIConsentEvent(currentConsent, consentEventId);
            providerAttempted = providerAttempted || allowed;
            return allowed;
          },
          stream: false,
          jsonMode: true,
          maxTokens: MAX_OUTPUT_TOKENS,
          messages: [
            { role: "system", content: NUDGE_SYSTEM_PROMPT },
            { role: "user", content: context },
          ],
        });
        const consentAfterInference = await checkAIConsent(admin, userId);
        if (!isSameAIConsentEvent(consentAfterInference, consent.eventId)) {
          await settleAICost(admin, {
            requestId,
            endpoint: "ai-budget-nudge",
            model: providerResult.model,
            inputTokens: providerResult.inputTokens,
            outputTokens: providerResult.outputTokens,
            costUsd: estimateGroqCostWithFallbackAllowance(
              GROQ_MODEL, providerResult.model, providerResult.inputTokens, providerResult.outputTokens,
              promptCharacters, MAX_OUTPUT_TOKENS,
            ),
            responseTimeMs: Date.now() - started,
            status: "success",
          });
          reserved = false;
          continue;
        }
        const parsed = parseBudgetNudgeResponse(providerResult.content);
        await settleAICost(admin, {
          requestId,
          endpoint: "ai-budget-nudge",
          model: providerResult.model,
          inputTokens: providerResult.inputTokens,
          outputTokens: providerResult.outputTokens,
          costUsd: estimateGroqCostWithFallbackAllowance(
            GROQ_MODEL, providerResult.model, providerResult.inputTokens, providerResult.outputTokens,
            promptCharacters, MAX_OUTPUT_TOKENS,
          ),
          responseTimeMs: Date.now() - started,
          status: parsed === null ? "error" : "success",
        });
        reserved = false;
        if (!parsed || !parsed.should_nudge) continue;

        const dispatchTime = new Date();
        const dispatchTimezone = await getUserNotificationTimeZone(admin, userId);
        if (dispatchTimezone.unavailable || isWithinPushQuietHours(dispatchTime, dispatchTimezone.timeZone)) continue;
        const { data: claimRows, error: claimError } = await admin.rpc("claim_ai_notification_delivery", {
          p_user_id: userId,
          p_notification_type: NOTIFICATION_KIND,
          p_delivery_day: localCalendarDate(dispatchTime, dispatchTimezone.timeZone),
          p_cooldown_hours: COOLDOWN_HOURS,
          p_daily_cap: PUSH_DAILY_CAP,
          p_policy_version: AI_CONSENT_POLICY_VERSION,
          p_consent_event_id: consent.eventId,
        });
        if (claimError) {
          console.error("AI nudge delivery claim failed", safeAIErrorName(claimError));
          errors++;
          continue;
        }
        const claim = Array.isArray(claimRows) ? claimRows[0] : null;
        if (claim?.allowed !== true || typeof claim.delivery_id !== "string") continue;

        const preSendConsent = await checkAIConsent(admin, userId);
        const { data: latestProfile, error: latestProfileError } = await admin.from("profiles")
          .select("notification_preferences").eq("id", userId).maybeSingle();
        if (
          !isSameAIConsentEvent(preSendConsent, consent.eventId) || latestProfileError ||
          !allowsScheduledNotification(latestProfile?.notification_preferences, NOTIFICATION_KIND)
        ) {
          await admin.rpc("complete_ai_notification_delivery", {
            p_delivery_id: claim.delivery_id,
            p_outcome: "failed",
            p_error_code: "consent_or_preference_changed",
          });
          continue;
        }
        const finalDispatchTime = new Date();
        const finalTimezone = await getUserNotificationTimeZone(admin, userId);
        if (finalTimezone.unavailable || isWithinPushQuietHours(finalDispatchTime, finalTimezone.timeZone)) {
          await admin.rpc("complete_ai_notification_delivery", {
            p_delivery_id: claim.delivery_id,
            p_outcome: "failed",
            p_error_code: finalTimezone.unavailable ? "timezone_unavailable" : "quiet_hours",
          });
          continue;
        }
        const lastConsent = await checkAIConsent(admin, userId);
        if (!isSameAIConsentEvent(lastConsent, consent.eventId)) {
          await admin.rpc("complete_ai_notification_delivery", {
            p_delivery_id: claim.delivery_id,
            p_outcome: "failed",
            p_error_code: "consent_changed_before_dispatch",
          });
          continue;
        }

        const messages = devices.map((device: { expo_push_token: string }) => ({
          to: device.expo_push_token,
          title: "CediWise check-in",
          body: "A budget check-in is ready. Open CediWise to review it.",
          data: {
            deep_link: "/budget/ai-chat",
            notification_id: NOTIFICATION_KIND,
          },
          sound: "default",
        }));
        const delivery = await sendExpoPushNotifications(EXPO_ACCESS_TOKEN, messages);
        const { data: completionResult, error: completionError } = await admin.rpc("complete_ai_notification_delivery", {
          p_delivery_id: claim.delivery_id,
          p_outcome: delivery.outcome,
          p_provider_ticket_id: delivery.ticketId,
          p_error_code: delivery.errorCode,
        });
        if (completionError || completionResult !== true) {
          console.error("AI nudge delivery result could not be saved", completionError ? safeAIErrorName(completionError) : "claim_missing");
          errors++;
        } else if (delivery.outcome === "sent") {
          nudges++;
          pushes += delivery.acceptedTickets;
        }
      } catch (error) {
        errors++;
        console.error("AI nudge processing failed", safeAIErrorName(error));
        if (reserved && requestId) {
          try {
            if (providerResult) {
              await settleAICost(admin, {
                requestId,
                endpoint: "ai-budget-nudge",
                model: providerResult.model,
                inputTokens: providerResult.inputTokens,
                outputTokens: providerResult.outputTokens,
                costUsd: estimateGroqCostWithFallbackAllowance(
                  GROQ_MODEL, providerResult.model, providerResult.inputTokens, providerResult.outputTokens,
                  promptCharacters, MAX_OUTPUT_TOKENS,
                ),
                responseTimeMs: Date.now() - started,
                status: "error",
              });
            } else if (providerAttempted) {
              await settleAICost(admin, {
                requestId,
                endpoint: "ai-budget-nudge",
                model: GROQ_MODEL,
                inputTokens: null,
                outputTokens: null,
                costUsd: reservedUsd,
                responseTimeMs: Date.now() - started,
                status: "error",
              });
            } else await releaseAICost(admin, requestId);
          } catch (costError) {
            console.error("AI nudge cost finalization failed", safeAIErrorName(costError));
          }
        }
      }
    }
    if (consentPage.nextCursor === null) break;
  }

  return new Response(JSON.stringify({ checked, nudges, pushes, errors }), {
    status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
});
