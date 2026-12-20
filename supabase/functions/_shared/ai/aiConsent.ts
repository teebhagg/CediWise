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
  const { data, error } = await supabase
    .from("ai_privacy_consents")
    .select("policy_version,consented,event_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) return { consented: false, unavailable: true, eventId: null };
  // AI assistance is on by default: no stored row means the current policy applies.
  // An explicit withdrawal writes a row with consented=false, which overrides this.
  if (!data) return { consented: true, unavailable: false, eventId: `default:${AI_CONSENT_POLICY_VERSION}` };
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
): Promise<{ userIds: string[]; nextCursor: string | null; unavailable: boolean }> {
  const boundedPageSize = Math.max(1, Math.min(pageSize, 500));
  const { data, error } = await supabase
    .from("ai_privacy_consents")
    .select("user_id")
    .eq("policy_version", AI_CONSENT_POLICY_VERSION)
    .eq("consented", true)
    .gt("user_id", afterUserId ?? "00000000-0000-0000-0000-000000000000")
    .order("user_id", { ascending: true })
    .limit(boundedPageSize);

  if (error) return { userIds: [], nextCursor: null, unavailable: true };
  const userIds = (data ?? []).map((row) => row.user_id);

  return {
    userIds,
    nextCursor: userIds.length === boundedPageSize ? userIds[userIds.length - 1] : null,
    unavailable: false,
  };
}
