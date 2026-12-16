/** @deprecated Daily reminders are no longer supported. */
export type LegacyReminderFrequency = "daily" | "weekly";

export type ReminderFrequency = "twice_weekly";

export type ReminderSlotDay = "monday" | "thursday";

export const REMINDER_SCHEDULE_VERSION = "v10";

/** Fixed reminder slots — users do not pick days. Expo weekday: 1=Sun, 2=Mon, 5=Thu. */
export const REMINDER_SLOTS: readonly {
  day: ReminderSlotDay;
  expoWeekday: number;
}[] = [
  { day: "monday", expoWeekday: 2 },
  { day: "thursday", expoWeekday: 5 },
] as const;

/** @deprecated Use REMINDER_SLOTS. Kept for tests referencing Monday default. */
export const DEFAULT_WEEKLY_WEEKDAY = 2;

/** Reminder delivery requires an explicit account-level opt-in. */
export function hasExplicitReminderOptIn(preferences: unknown): boolean {
  if (!preferences || typeof preferences !== "object" || Array.isArray(preferences)) {
    return false;
  }
  return (preferences as Record<string, unknown>)["N-REMINDER"] === true;
}

/** A failed or missing profile read is not evidence of reminder consent. */
export function hasReminderOptInAfterProfileRead(
  profile: unknown,
  error: unknown,
): boolean {
  if (error || !profile || typeof profile !== "object" || Array.isArray(profile)) {
    return false;
  }
  return hasExplicitReminderOptIn(
    (profile as Record<string, unknown>).notification_preferences,
  );
}

export function normalizeLegacyReminderFrequency(
  _stored: string | null,
): ReminderFrequency {
  return "twice_weekly";
}

export function shouldMigrateLegacyFrequency(stored: string | null): boolean {
  return stored !== "twice_weekly";
}

export type RescheduleEvaluationInput = {
  force: boolean;
  storedVersion: string | null;
  currentVersion: string;
  storedWeek: string | null;
  currentWeek: string;
  reminderId: string | null;
  reminderIdSecond: string | null;
  usedAi: string | null;
  hasPendingAi: boolean;
};

export function evaluateShouldRescheduleReminders(
  input: RescheduleEvaluationInput,
): boolean {
  if (input.force) return true;
  if (input.storedVersion !== input.currentVersion) return true;
  if (input.storedWeek !== input.currentWeek) return true;
  if (!input.reminderId || !input.reminderIdSecond) return true;
  if (input.usedAi !== "true" && input.hasPendingAi) return true;
  return false;
}

/** Pick AI copy for a fixed Mon/Thu slot. */
export function pickAiReminderForDay<
  T extends { day: string; title: string; body: string },
>(rows: T[], day: ReminderSlotDay): T | undefined {
  return rows.find((r) => r.day === day);
}

/** Find pending OS reminders backed by generated server copy so consent withdrawal can cancel them. */
export function getAIGeneratedReminderNotificationIds(
  requests: { identifier: string; content?: { data?: unknown } }[],
): string[] {
  return requests.flatMap((request) => {
    const data = request.content?.data;
    if (!data || typeof data !== "object" || Array.isArray(data)) return [];
    const record = data as Record<string, unknown>;
    return record.type === "expense_reminder" && typeof record.scheduled_reminder_id === "string"
      ? [request.identifier]
      : [];
  });
}
