/**
 * Scheduled budget check-ins for people who allow AI and reminders. The decision is made in code
 * (shouldNudge) and the message is fixed, so no AI request is made.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { assembleUserContext } from "../_shared/ai/aiContextAssembly.ts";
import { safeAIErrorName } from "../_shared/ai/aiSafeDiagnostics.ts";
import { hasInternalServiceToken } from "../_shared/internalServiceAuth.ts";
import { checkAIConsent, getAIConsentUserIds, isSameAIConsentEvent } from "../_shared/ai/aiConsent.ts";
import { AI_CONSENT_POLICY_VERSION, isWithinPushQuietHours, localCalendarDate, PUSH_DAILY_CAP } from "../_shared/ai/aiPolicy.ts";
import { corsHeaders } from "../_shared/ai/cors.ts";
import { sendExpoPushNotifications } from "../_shared/ai/expoPush.ts";
import { allowsScheduledNotification, getUserNotificationTimeZone } from "../_shared/ai/aiUserPreferences.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const CRON_SECRET = (Deno.env.get("CRON_SECRET") ?? "").trim();
const EXPO_ACCESS_TOKEN = Deno.env.get("EXPO_ACCESS_TOKEN") ?? "";
const CORS_HEADERS = {
  ...corsHeaders,
  "Access-Control-Allow-Headers": `${corsHeaders["Access-Control-Allow-Headers"]}, x-internal-service-token`,
};
const NOTIFICATION_KIND = "N-AI-NUDGE";
const COOLDOWN_HOURS = 72;
const PAGE_SIZE = 200;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "method_not_allowed" }), {
    status: 405, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
  if (!hasInternalServiceToken(req, CRON_SECRET, SERVICE_ROLE_KEY)) return new Response(JSON.stringify({ error: "unauthorized" }), {
    status: 401, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !EXPO_ACCESS_TOKEN) return new Response(JSON.stringify({ error: "service_unavailable" }), {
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
      const { data: devices, error: devicesError } = await admin.from("push_devices")
        .select("expo_push_token").eq("user_id", userId).eq("is_active", true);
      if (devicesError || !devices?.length) continue;

      try {
        const { nudge } = await assembleUserContext(admin, userId);
        if (!nudge) continue;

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
            deep_link: "/budget",
            notification_id: NOTIFICATION_KIND,
          },
          sound: "default",
        }));
        const delivery = await sendExpoPushNotifications(EXPO_ACCESS_TOKEN, messages);
        if (delivery.goneTokens.length > 0) {
          const { error: goneError } = await admin.from("push_devices").update({ is_active: false })
            .eq("user_id", userId).in("expo_push_token", delivery.goneTokens);
          if (goneError) console.error("AI nudge device update failed", safeAIErrorName(goneError));
        }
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
      }
    }
    if (consentPage.nextCursor === null) break;
  }

  return new Response(JSON.stringify({ checked, nudges, pushes, errors }), {
    status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
});
