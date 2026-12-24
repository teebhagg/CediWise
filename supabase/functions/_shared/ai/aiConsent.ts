import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { AI_CONSENT_POLICY_VERSION } from "./aiPolicy.ts";

export type AIConsentCheck = {
  consented: boolean;
  unavailable: boolean;
  eventId: string | null;
};

export function isSameAIConsentEvent(check: AIConsentCheck, expectedEventId: string | null): boolean {
  return check.consented && !check.unavailable && Boolean(expectedEventId) && check.eventId === expectedEventId;
}

/** Fail closed unless the user's latest consent event accepts the current policy. */
export async function checkAIConsent(
  supabase: SupabaseClient,
  userId: string,
): Promise<AIConsentCheck> {
  let { data, error } = await supabase
    .from("ai_privacy_consents")
    .select("policy_version,consented,event_id")
    .eq("user_id", userId)
    .maybeSingle();

  // AI assistance is on by default. The database safeguards need a stored row, so write the default.
  // The function never overwrites a choice the user made.
  if (!error && (!data || (data.consented === true && data.policy_version !== AI_CONSENT_POLICY_VERSION))) {
    ({ data, error } = await supabase
      .rpc("ensure_default_ai_consent", { p_user_id: userId, p_policy_version: AI_CONSENT_POLICY_VERSION })
      .maybeSingle());
  }

  if (error) return { consented: false, unavailable: true, eventId: null };
  return {
    consented: data?.policy_version === AI_CONSENT_POLICY_VERSION && data?.consented === true,
    unavailable: false,
    eventId: typeof data?.event_id === "string" ? data.event_id : null,
  };
}

export async function getAIConsentUserIds(
  supabase: SupabaseClient,
  afterUserId: string | null,
  pageSize = 500,
  filters: { requireReminders?: boolean; requireActiveDevice?: boolean } = {},
): Promise<{ userIds: string[]; nextCursor: string | null; unavailable: boolean }> {
  const boundedPageSize = Math.max(1, Math.min(pageSize, 500));
  const { data, error } = await supabase.rpc("list_ai_consent_user_ids", {
    p_policy_version: AI_CONSENT_POLICY_VERSION,
    p_after_user_id: afterUserId,
    p_limit: boundedPageSize,
    p_require_reminders: filters.requireReminders ?? false,
    p_require_active_device: filters.requireActiveDevice ?? false,
  });

  if (error) return { userIds: [], nextCursor: null, unavailable: true };
  const userIds = (data ?? []).map((row: { user_id: string }) => row.user_id);

  return {
    userIds,
    nextCursor: userIds.length === boundedPageSize ? userIds[userIds.length - 1] : null,
    unavailable: false,
  };
}
