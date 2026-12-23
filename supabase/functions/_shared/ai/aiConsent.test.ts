import { AI_CONSENT_POLICY_VERSION } from "./aiPolicy.ts";
import { checkAIConsent, getAIConsentUserIds, isSameAIConsentEvent } from "./aiConsent.ts";

function fakeSupabase(
  result: { data: unknown; error: unknown },
  onDefault: { data: unknown; error: unknown } = result,
) {
  const query = {
    select() { return this; },
    eq() { return this; },
    maybeSingle() { return Promise.resolve(result); },
  };
  const rpc = () => ({ maybeSingle: () => Promise.resolve(onDefault) });
  return { from: () => query, rpc } as unknown as Parameters<typeof checkAIConsent>[0];
}

Deno.test("AI consent accepts only an explicit current-version grant", async () => {
  const currentGrant = await checkAIConsent(fakeSupabase({
    data: { policy_version: "2026-12-17-v1", consented: true, event_id: "event-a" }, error: null,
  }), "user-1");
  if (!currentGrant.consented || currentGrant.unavailable || currentGrant.eventId !== "event-a") throw new Error("Current grant was not accepted");
  if (!isSameAIConsentEvent(currentGrant, "event-a") || isSameAIConsentEvent(currentGrant, "event-b")) {
    throw new Error("AI work must remain bound to the grant event that authorized it");
  }

  const oldGrant = await checkAIConsent(fakeSupabase({
    data: { policy_version: "older-policy", consented: true }, error: null,
  }), "user-1");
  if (oldGrant.consented || oldGrant.unavailable) throw new Error("Stale consent must not be accepted");

  const missing = await checkAIConsent(fakeSupabase(
    { data: null, error: null },
    { data: { policy_version: AI_CONSENT_POLICY_VERSION, consented: true, event_id: "event-default" }, error: null },
  ), "user-1");
  if (!missing.consented || missing.unavailable || missing.eventId !== "event-default") {
    throw new Error("Missing consent must default to on with a stored event");
  }

  const failedDefault = await checkAIConsent(fakeSupabase(
    { data: null, error: null },
    { data: null, error: new Error("write failed") },
  ), "user-1");
  if (failedDefault.consented || !failedDefault.unavailable) throw new Error("A failed default write must fail closed");
});

Deno.test("AI consent lookup fails closed when the state store is unavailable", async () => {
  const result = await checkAIConsent(fakeSupabase({ data: null, error: new Error("unavailable") }), "user-1");
  if (result.consented || !result.unavailable) throw new Error("Unavailable consent lookup did not fail closed");
});

Deno.test("AI consent listing passes the job's filters to the database", async () => {
  let args: Record<string, unknown> = {};
  const supabase = {
    rpc: (_name: string, params: Record<string, unknown>) => {
      args = params;
      return Promise.resolve({ data: [{ user_id: "user-1" }], error: null });
    },
  } as unknown as Parameters<typeof getAIConsentUserIds>[0];
  await getAIConsentUserIds(supabase, null, 500, { requireReminders: true, requireActiveDevice: true });
  if (args.p_require_reminders !== true || args.p_require_active_device !== true) throw new Error("Filters were not passed");
});
