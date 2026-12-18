import {
  DEFAULT_WEEKLY_WEEKDAY,
  evaluateShouldRescheduleReminders,
  getAIGeneratedReminderNotificationIds,
  hasExplicitReminderOptIn,
  hasReminderOptInAfterProfileRead,
  normalizeLegacyReminderFrequency,
  pickAiReminderForDay,
  REMINDER_SCHEDULE_VERSION,
  REMINDER_SLOTS,
  shouldMigrateLegacyFrequency,
} from "../reminderScheduleLogic";

describe("reminderScheduleLogic", () => {
  it("requires an explicit reminder opt-in", () => {
    expect(hasExplicitReminderOptIn({ "N-REMINDER": true })).toBe(true);
    expect(hasExplicitReminderOptIn({ "N-REMINDER": false })).toBe(false);
    expect(hasExplicitReminderOptIn({})).toBe(false);
    expect(hasExplicitReminderOptIn(null)).toBe(false);
    expect(hasExplicitReminderOptIn(undefined)).toBe(false);
    expect(hasExplicitReminderOptIn({ "N-REMINDER": "true" })).toBe(false);
  });

  it("fails closed when the profile preference read errors or returns no profile", () => {
    expect(
      hasReminderOptInAfterProfileRead(
        { notification_preferences: { "N-REMINDER": true } },
        new Error("profile read failed"),
      ),
    ).toBe(false);
    expect(hasReminderOptInAfterProfileRead(null, null)).toBe(false);
    expect(
      hasReminderOptInAfterProfileRead(
        { notification_preferences: { "N-REMINDER": true } },
        null,
      ),
    ).toBe(true);
  });

  it("normalizes all legacy frequencies to twice_weekly", () => {
    expect(normalizeLegacyReminderFrequency("daily")).toBe("twice_weekly");
    expect(normalizeLegacyReminderFrequency("weekly")).toBe("twice_weekly");
    expect(normalizeLegacyReminderFrequency("twice_weekly")).toBe("twice_weekly");
    expect(normalizeLegacyReminderFrequency(null)).toBe("twice_weekly");
  });

  it("flags non-twice_weekly stored values for migration", () => {
    expect(shouldMigrateLegacyFrequency("daily")).toBe(true);
    expect(shouldMigrateLegacyFrequency("weekly")).toBe(true);
    expect(shouldMigrateLegacyFrequency("twice_weekly")).toBe(false);
    expect(shouldMigrateLegacyFrequency(null)).toBe(true);
  });

  it("evaluates reschedule reasons for both fixed slots", () => {
    const base = {
      force: false,
      storedVersion: REMINDER_SCHEDULE_VERSION,
      currentVersion: REMINDER_SCHEDULE_VERSION,
      storedWeek: "2026-W24",
      currentWeek: "2026-W24",
      reminderId: "mon",
      reminderIdSecond: "thu",
      usedAi: "true",
      hasPendingAi: false,
    };
    expect(evaluateShouldRescheduleReminders(base)).toBe(false);
    expect(evaluateShouldRescheduleReminders({ ...base, force: true })).toBe(true);
    expect(evaluateShouldRescheduleReminders({ ...base, reminderIdSecond: null })).toBe(true);
    expect(
      evaluateShouldRescheduleReminders({ ...base, usedAi: "false", hasPendingAi: true }),
    ).toBe(true);
  });

  it("picks AI copy per fixed slot day", () => {
    const rows = [
      { day: "thursday", title: "Thu", body: "Thu body" },
      { day: "monday", title: "Mon", body: "Mon body" },
    ];
    expect(pickAiReminderForDay(rows, "monday")?.title).toBe("Mon");
    expect(pickAiReminderForDay(rows, "thursday")?.title).toBe("Thu");
  });

  it("selects only scheduled expense reminders linked to generated server copy", () => {
    const requests = [
      { identifier: "ai-monday", content: { data: { type: "expense_reminder", scheduled_reminder_id: "server-1" } } },
      { identifier: "generic-thursday", content: { data: { type: "expense_reminder" } } },
      { identifier: "unrelated", content: { data: { type: "announcement" } } },
      { identifier: "invalid", content: { data: null } },
    ];

    expect(getAIGeneratedReminderNotificationIds(requests)).toEqual(["ai-monday"]);
  });

  it("uses fixed Monday and Thursday slots only", () => {
    expect(REMINDER_SLOTS).toEqual([
      { day: "monday", expoWeekday: 2 },
      { day: "thursday", expoWeekday: 5 },
    ]);
    expect(DEFAULT_WEEKLY_WEEKDAY).toBe(2);
  });
});
