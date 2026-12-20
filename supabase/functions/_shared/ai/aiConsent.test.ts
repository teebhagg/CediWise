import { AI_CONSENT_POLICY_VERSION } from "./aiPolicy.ts";
import { checkAIConsent, isSameAIConsentEvent } from "./aiConsent.ts";

function fakeSupabase(result: { data: unknown; error: unknown }) {
  const query = {
    select() { return this; },
    eq() { return this; },
    maybeSingle() { return Promise.resolve(result); },
  };
  return { from: () => query } as unknown as Parameters<typeof checkAIConsent>[0];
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

  const missing = await checkAIConsent(fakeSupabase({ data: null, error: null }), "user-1");
  if (!missing.consented || missing.unavailable || missing.eventId !== `default:${AI_CONSENT_POLICY_VERSION}`) {
    throw new Error("Missing consent must default to on for the current policy");
  }
});

Deno.test("AI consent lookup fails closed when the state store is unavailable", async () => {
  const result = await checkAIConsent(fakeSupabase({ data: null, error: new Error("unavailable") }), "user-1");
  if (result.consented || !result.unavailable) throw new Error("Unavailable consent lookup did not fail closed");
});
