import { allowsScheduledNotification, getUserNotificationTimeZone, hasUsableNotificationPreferences } from "./aiUserPreferences.ts";

function fakeSupabase(result: { data: unknown; error: unknown }) {
  const query = {
    select() { return this; },
    eq() { return this; },
    order() { return this; },
    limit() { return this; },
    maybeSingle() { return Promise.resolve(result); },
  };
  return { from: () => query } as unknown as Parameters<typeof getUserNotificationTimeZone>[0];
}

Deno.test("scheduled notifications use the most recent AI-session timezone", async () => {
  const result = await getUserNotificationTimeZone(fakeSupabase({
    data: { timezone: "America/Los_Angeles" },
    error: null,
  }), "user-1");
  if (result.timeZone !== "America/Los_Angeles" || result.unavailable) {
    throw new Error("Expected the stored user timezone");
  }
});

Deno.test("scheduled notifications fail closed on timezone read errors", async () => {
  const result = await getUserNotificationTimeZone(fakeSupabase({ data: null, error: new Error("read failed") }), "user-1");
  if (!result.unavailable) throw new Error("Preference lookup failure must block scheduled delivery");
});

Deno.test("scheduled notifications use the documented fallback before a user has an AI session", async () => {
  const result = await getUserNotificationTimeZone(fakeSupabase({ data: null, error: null }), "user-1");
  if (result.timeZone !== "Africa/Accra" || result.unavailable) {
    throw new Error("Missing AI-session timezone should use the documented fallback");
  }
});

Deno.test("notification preferences must be a readable object", () => {
  if (!hasUsableNotificationPreferences({ "N-02": false })) throw new Error("Valid preferences were rejected");
  if (hasUsableNotificationPreferences(null) || hasUsableNotificationPreferences([])) {
    throw new Error("Invalid preference data must fail closed");
  }
});

Deno.test("scheduled notifications require explicit master opt-in and honor per-type opt-out", () => {
  if (allowsScheduledNotification({ "N-02": true }, "N-02")) {
    throw new Error("Missing master opt-in must block scheduled notifications");
  }
  if (!allowsScheduledNotification({ "N-REMINDER": true }, "N-02")) {
    throw new Error("Master opt-in should enable default notification types");
  }
  if (allowsScheduledNotification({ "N-REMINDER": true, "N-02": false }, "N-02")) {
    throw new Error("A notification-specific opt-out must be honored");
  }
});
