/** Daily N-02 cash-flow warning. Internal scheduler calls only. */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { hasInternalServiceToken } from "../_shared/internalServiceAuth.ts";
import { isWithinPushQuietHours, localCalendarDate, PUSH_DAILY_CAP } from "../_shared/ai/aiPolicy.ts";
import { safeAIErrorName } from "../_shared/ai/aiSafeDiagnostics.ts";
import { sendExpoPushNotifications } from "../_shared/ai/expoPush.ts";
import { allowsScheduledNotification, getUserNotificationTimeZone } from "../_shared/ai/aiUserPreferences.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const CRON_SECRET = (Deno.env.get("CRON_SECRET") ?? "").trim();
const EXPO_ACCESS_TOKEN = Deno.env.get("EXPO_ACCESS_TOKEN") ?? "";
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-internal-service-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const PAGE_SIZE = 250;
const DAYS_WARNING_THRESHOLD = 7;
const NOTIFICATION_KIND = "N-02";
// This endpoint only has saved balance and income, which cannot support a
// runway estimate. Keep scheduled warnings off until they use the reviewed
// transaction-history and recurring-expense forecast.
const CONSERVATIVE_RUNWAY_ALERTS_ENABLED: boolean = false;

type Profile = {
  id: string;
  cash_flow_balance: number | null;
  cash_flow_monthly_income: number | null;
  notification_preferences: Record<string, unknown> | null;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "method_not_allowed" }), {
    status: 405, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
  if (!hasInternalServiceToken(req, CRON_SECRET, SERVICE_ROLE_KEY)) return new Response(JSON.stringify({ error: "unauthorized" }), {
    status: 401, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
  if (!CONSERVATIVE_RUNWAY_ALERTS_ENABLED) return new Response(JSON.stringify({
    checked: 0,
    delivered: 0,
    errors: 0,
    skipped: "conservative_forecast_required",
  }), { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !EXPO_ACCESS_TOKEN) return new Response(JSON.stringify({ error: "service_unavailable" }), {
    status: 503, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  let cursor = "00000000-0000-0000-0000-000000000000";
  let checked = 0;
  let delivered = 0;
  let errors = 0;
  while (true) {
    const { data: profiles, error } = await supabase.from("profiles")
      .select("id,cash_flow_balance,cash_flow_monthly_income,notification_preferences")
      .not("cash_flow_balance", "is", null)
      .not("cash_flow_monthly_income", "is", null)
      // These alerts assume a salary. Pay that varies shows weeks covered instead.
      .neq("income_pattern", "variable")
      .gt("id", cursor).order("id", { ascending: true }).limit(PAGE_SIZE);
    if (error) {
      console.error("Cash-flow profile page failed", safeAIErrorName(error));
      return new Response(JSON.stringify({ error: "profile_fetch_failed" }), {
        status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }
    const page = (profiles ?? []) as Profile[];
    if (page.length === 0) break;
    cursor = page[page.length - 1].id;

    for (const profile of page) {
      checked++;
      const balance = Number(profile.cash_flow_balance);
      const monthlyIncome = Number(profile.cash_flow_monthly_income);
      if (!Number.isFinite(balance) || !Number.isFinite(monthlyIncome) || balance <= 0 || monthlyIncome <= 0) continue;
      if (!allowsScheduledNotification(profile.notification_preferences, NOTIFICATION_KIND)) continue;

      const now = new Date();
      const timezone = await getUserNotificationTimeZone(supabase, profile.id);
      if (timezone.unavailable || isWithinPushQuietHours(now, timezone.timeZone)) continue;
      const daysRemaining = Math.floor(balance / (monthlyIncome / 30));
      if (daysRemaining > DAYS_WARNING_THRESHOLD) continue;

      const { data: devices, error: deviceError } = await supabase.from("push_devices")
        .select("expo_push_token").eq("user_id", profile.id).eq("is_active", true);
      if (deviceError || !devices?.length) continue;

      const { data: claimRows, error: claimError } = await supabase.rpc("claim_ai_notification_delivery", {
        p_user_id: profile.id,
        p_notification_type: NOTIFICATION_KIND,
        p_delivery_day: localCalendarDate(now, timezone.timeZone),
        p_cooldown_hours: 48,
        p_daily_cap: PUSH_DAILY_CAP,
      });
      if (claimError) {
        console.error("Cash-flow delivery claim failed", safeAIErrorName(claimError));
        errors++;
        continue;
      }
      const claim = Array.isArray(claimRows) ? claimRows[0] : null;
      if (claim?.allowed !== true || typeof claim.delivery_id !== "string") continue;

      const { data: latestProfile, error: latestProfileError } = await supabase.from("profiles")
        .select("notification_preferences").eq("id", profile.id).maybeSingle();
      if (
        latestProfileError || !allowsScheduledNotification(latestProfile?.notification_preferences, NOTIFICATION_KIND)
      ) {
        await supabase.rpc("complete_ai_notification_delivery", {
          p_delivery_id: claim.delivery_id,
          p_outcome: "failed",
          p_error_code: "preference_changed_or_unavailable",
        });
        continue;
      }

      const dispatchTime = new Date();
      const dispatchTimezone = await getUserNotificationTimeZone(supabase, profile.id);
      if (dispatchTimezone.unavailable || isWithinPushQuietHours(dispatchTime, dispatchTimezone.timeZone)) {
        await supabase.rpc("complete_ai_notification_delivery", {
          p_delivery_id: claim.delivery_id,
          p_outcome: "failed",
          p_error_code: "quiet_hours_or_timezone_unavailable",
        });
        continue;
      }

      const body = daysRemaining === 0
        ? "You may run out of money today. Review your spending now."
        : `At your current estimate, your money may last about ${daysRemaining} more day${daysRemaining === 1 ? "" : "s"}.`;
      const messages = devices.map((device: { expo_push_token: string }) => ({
        to: device.expo_push_token,
        title: "CediWise cash-flow check",
        body,
        data: { deep_link: "/(tabs)/budget", notification_id: NOTIFICATION_KIND },
        sound: "default",
      }));
      const delivery = await sendExpoPushNotifications(EXPO_ACCESS_TOKEN, messages);
      const { data: completionResult, error: completionError } = await supabase.rpc("complete_ai_notification_delivery", {
        p_delivery_id: claim.delivery_id,
        p_outcome: delivery.outcome,
        p_provider_ticket_id: delivery.ticketId,
        p_error_code: delivery.errorCode,
      });
      if (completionError || completionResult !== true) {
        console.error("Cash-flow delivery result could not be saved", completionError ? safeAIErrorName(completionError) : "claim_missing");
        errors++;
      } else if (delivery.outcome === "sent") delivered++;
    }
    if (page.length < PAGE_SIZE) break;
  }

  return new Response(JSON.stringify({ checked, delivered, errors }), {
    status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
});
