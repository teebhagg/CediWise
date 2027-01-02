import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { log } from "@/utils/logger";

/** Reminders this phone sets for itself. Each kind is replaced as a whole. */
export type LocalReminderKind = "money_project" | "learning_path" | "bill_due" | "autopilot_recap";

export type LocalReminder = {
  /** Shown on the lock screen, so it never carries amounts. */
  title: string;
  body: string;
  deepLink: string;
  date: Date;
};

const ALL_KINDS: readonly LocalReminderKind[] = ["money_project", "learning_path", "bill_due", "autopilot_recap"];

async function cancelNow(kinds: readonly string[]): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled
    .filter((request) => kinds.includes(String(request.content?.data?.type)))
    .map((request) => Notifications.cancelScheduledNotificationAsync(request.identifier)));
}

// One change at a time, so two quick ones cannot leave both sets behind.
let last: Promise<void> = Promise.resolve();
function queue(change: () => Promise<void>): Promise<void> {
  last = last.then(change).catch((error) => log.warn("Could not update reminders on this phone", error));
  return last;
}

export function replaceLocalReminders(kind: LocalReminderKind, reminders: readonly LocalReminder[]): Promise<void> {
  return queue(async () => {
    await cancelNow([kind]);
    for (const { title, body, deepLink, date } of reminders) {
      await Notifications.scheduleNotificationAsync({
        content: { title, body, data: { type: kind, deep_link: deepLink } },
        trigger: {
          type: "date",
          date,
          ...(Platform.OS === "android" ? { channelId: "cediwise-default" } : {}),
        },
      });
    }
  });
}

/** Signing out, turning reminders off and deleting the account all stop every kind. */
export function cancelLocalReminders(kinds: readonly LocalReminderKind[] = ALL_KINDS): Promise<void> {
  return queue(() => cancelNow(kinds));
}
