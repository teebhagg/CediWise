import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isValidTimeZone, PUSH_DEFAULT_TIME_ZONE } from "./aiPolicy.ts";

export async function getUserNotificationTimeZone(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ timeZone: string; unavailable: boolean }> {
  const { data, error } = await supabase
    .from("ai_chat_usage_daily")
    .select("timezone")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return { timeZone: PUSH_DEFAULT_TIME_ZONE, unavailable: true };
  const candidate = typeof data?.timezone === "string" ? data.timezone : null;
  return {
    timeZone: isValidTimeZone(candidate) ? candidate! : PUSH_DEFAULT_TIME_ZONE,
    unavailable: false,
  };
}

export function hasUsableNotificationPreferences(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Feature-specific pushes inherit the account's explicit master reminder opt-in. */
export function allowsScheduledNotification(value: unknown, notificationType: string): boolean {
  return hasUsableNotificationPreferences(value) &&
    value["N-REMINDER"] === true &&
    value[notificationType] !== false;
}
