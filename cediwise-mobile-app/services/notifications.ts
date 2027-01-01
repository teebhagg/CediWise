import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { Platform } from "react-native";

import { useAnnouncementInboxStore } from "@/stores/notificationsStore";
import { supabase } from "@/utils/supabase";
import { log } from "@/utils/logger";
import { cancelLocalReminders } from "./localReminders";
import { pickUnseenMessage } from "./notificationMessages";
import {
  evaluateShouldRescheduleReminders,
  getAIGeneratedReminderNotificationIds,
  hasReminderOptInAfterProfileRead,
  pickAiReminderForDay,
  REMINDER_SCHEDULE_VERSION,
  REMINDER_SLOTS,
  shouldMigrateLegacyFrequency,
  type ReminderFrequency,
  type ReminderSlotDay,
} from "./reminderScheduleLogic";
import { getISOWeekLabel } from "@/utils/weekLabel";
import { uuidv4 } from "@/utils/uuid";
import {
  toNotificationPermissionState,
  type NotificationPermissionState,
} from "@/utils/notificationPermission";
import {
  createNotificationResponseDeduper,
  getNotificationResponseKey,
} from "@/utils/notificationResponseDeduper";
import { readProfileFields } from "../utils/profileRead";

const REMINDER_ID_KEY = "@cediwise_notification_weekly_reminder_id";
const REMINDER_VERSION_KEY = "@cediwise_notification_daily_reminder_version";
const REMINDER_SCHEDULED_WEEK_KEY = "@cediwise_notification_reminder_scheduled_week";
const REMINDER_USED_AI_KEY = "@cediwise_notification_reminder_used_ai";
/** Thursday slot (Expo weekday 5). Monday uses REMINDER_ID_KEY (Expo weekday 2). */
const REMINDER_ID_THURSDAY_KEY = "@cediwise_notification_daily_reminder_id_2";
/** Pre–0.3.1 daily reminder id (18:00 repeating). Orphaned after key rename to weekly_reminder_id. */
const LEGACY_DAILY_REMINDER_ID_KEY = "@cediwise_notification_daily_reminder_id";
const EXPENSE_REMINDER_DATA_TYPES = new Set(["expense_reminder", "daily_expense_reminder"]);
const LAST_SYNC_KEY = "@cediwise_notification_last_sync";
const TOKEN_KEY = "@cediwise_notification_expo_token";
const GATE_COMPLETED_KEY = "@cediwise_notification_gate_completed";
const NEXT_ROUTE_KEY = "@cediwise_notification_gate_next_route";
const DISABLED_BY_USER_KEY = "@cediwise_notification_disabled_by_user";
const REMINDER_FREQUENCY_KEY = "@cediwise_notification_reminder_frequency";
const HANDLED_RESPONSE_KEYS_KEY = "@cediwise_notification_handled_responses_v1";
const REMINDER_DIAGNOSTICS_KEY = "@cediwise_notification_reminder_diagnostics_v1";
const DEFAULT_CHANNEL_ID = "cediwise-default";
const TOKEN_REFRESH_THROTTLE_MS = 24 * 60 * 60 * 1000;

let responseListener: Notifications.EventSubscription | null = null;
let receiveListener: Notifications.EventSubscription | null = null;

let notificationUserId: string | null = null;

const processNotificationResponseOnce = createNotificationResponseDeduper({
  storage: AsyncStorage,
  storageKey: HANDLED_RESPONSE_KEYS_KEY,
  clearLastResponse: () => Notifications.clearLastNotificationResponse(),
});

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

function isPushEnabled(): boolean {
  return process.env.EXPO_PUBLIC_ENABLE_PUSH_REGISTRATION !== "false";
}

function resolveProjectId(): string | undefined {
  const fromEas = (Constants.easConfig as { projectId?: string } | null)?.projectId;
  const fromExpo = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  return fromEas || fromExpo;
}

async function ensureAndroidChannel() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(DEFAULT_CHANNEL_ID, {
    name: "CediWise Alerts",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

function handleNotificationNavigation(data: Record<string, unknown> | undefined) {
  const deepLink = typeof data?.deep_link === "string" ? data.deep_link : null;
  const target =
    deepLink && deepLink.startsWith("/") ? deepLink : "/notifications/inbox";
  router.push(target as never);
}

async function handleNotificationResponse(response: Notifications.NotificationResponse): Promise<void> {
  const data = response.notification.request.content.data as Record<string, unknown> | undefined;
  try {
    await processNotificationResponseOnce(getNotificationResponseKey(response), () => {
      if (isExpenseReminderData(data)) {
        handleExpenseReminderReceived(data);
      }
      void recordNotificationDiagnostic("response_opened", {
        target: notificationTargetPath(data),
      });
      handleNotificationNavigation(data);
    });
  } catch (error) {
    log.warn("Could not process notification response", error);
  }
}

function notificationTargetPath(
  data: Record<string, unknown> | undefined,
): "expenses" | "inbox" | "other" {
  const deepLink = typeof data?.deep_link === "string" ? data.deep_link : "";
  if (deepLink.startsWith("/expenses")) return "expenses";
  if (deepLink.startsWith("/notifications/inbox")) return "inbox";
  return "other";
}

type NotificationDiagnosticEvent = {
  id: string;
  type: "schedule_registered" | "schedule_failed" | "token_refreshed" | "response_opened";
  at: string;
  target?: "expenses" | "inbox" | "other";
};

async function recordNotificationDiagnostic(
  type: NotificationDiagnosticEvent["type"],
  extra: Pick<NotificationDiagnosticEvent, "target"> = {},
): Promise<void> {
  try {
    const previous = await AsyncStorage.getItem(REMINDER_DIAGNOSTICS_KEY);
    let events: NotificationDiagnosticEvent[] = [];
    if (previous) {
      try {
        const parsed: unknown = JSON.parse(previous);
        if (Array.isArray(parsed)) events = parsed as NotificationDiagnosticEvent[];
      } catch {
        // Replace corrupt local diagnostics with a fresh bounded record.
      }
    }
    const next = [
      { id: uuidv4(), type, at: new Date().toISOString(), ...extra },
      ...events,
    ].slice(0, 20);
    await AsyncStorage.setItem(REMINDER_DIAGNOSTICS_KEY, JSON.stringify(next));
  } catch (error) {
    log.warn("Could not persist local notification diagnostics", error);
  }
}

export async function getNextExpenseReminderDate(): Promise<Date | null> {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const registeredSlots = scheduled.filter((request) =>
      isExpenseReminderData(request.content?.data),
    ).length;
    if (registeredSlots < REMINDER_SLOTS.length) return null;

    const dates = await Promise.all(
      REMINDER_SLOTS.map((slot) =>
        Notifications.getNextTriggerDateAsync({
          type: "weekly",
          weekday: slot.expoWeekday,
          hour: 20,
          minute: 0,
        }),
      ),
    );
    const next = dates.filter((date): date is number => typeof date === "number").sort((a, b) => a - b)[0];
    return next === undefined ? null : new Date(next);
  } catch (error) {
    log.warn("Could not determine next reminder time", error);
    return null;
  }
}

export async function retryNotificationSetup(userId: string): Promise<boolean> {
  if (!userId) return false;
  try {
    const { granted } = await Notifications.getPermissionsAsync();
    if (!granted || !(await isRemindersOptedIn(userId))) return false;
    if (!(await scheduleExpenseReminders(userId, true))) return false;
    if (isPushEnabled() && !(await syncExpoPushToken(userId))) return false;
    return true;
  } catch (error) {
    log.warn("Notification setup retry failed", error);
    return false;
  }
}

async function ensurePermissions(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

export async function hasNotificationGateCompleted(): Promise<boolean> {
  return (await AsyncStorage.getItem(GATE_COMPLETED_KEY)) === "true";
}

export async function completeNotificationGate(): Promise<void> {
  await AsyncStorage.setItem(GATE_COMPLETED_KEY, "true");
}

export async function shouldShowNotificationPermissionGate(): Promise<boolean> {
  if (!isPushEnabled()) {
    return false;
  }
  try {
    const { granted } = await Notifications.getPermissionsAsync();
    if (granted) {
      await completeNotificationGate();
      return false;
    }
  } catch {
    return !(await hasNotificationGateCompleted());
  }
  if (await hasNotificationGateCompleted()) {
    return false;
  }
  return true;
}

export async function setPendingNotificationRoute(route: string): Promise<void> {
  await AsyncStorage.setItem(NEXT_ROUTE_KEY, route);
}

export async function consumePendingNotificationRoute(): Promise<string | null> {
  const route = await AsyncStorage.getItem(NEXT_ROUTE_KEY);
  if (route) {
    await AsyncStorage.removeItem(NEXT_ROUTE_KEY);
  }
  return route;
}

/** Fixed twice-weekly reminders (Monday + Thursday). Users cannot pick days. */
export async function getReminderFrequency(): Promise<ReminderFrequency> {
  const stored = await AsyncStorage.getItem(REMINDER_FREQUENCY_KEY);
  if (shouldMigrateLegacyFrequency(stored)) {
    await cancelAllReminders();
    await AsyncStorage.setItem(REMINDER_FREQUENCY_KEY, "twice_weekly");
  }
  return "twice_weekly";
}

export async function setReminderFrequency(_freq: ReminderFrequency): Promise<void> {
  await AsyncStorage.setItem(REMINDER_FREQUENCY_KEY, "twice_weekly");
  await AsyncStorage.removeItem(REMINDER_VERSION_KEY);
}

function isExpenseReminderData(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  const type = (data as Record<string, unknown>).type;
  return typeof type === "string" && EXPENSE_REMINDER_DATA_TYPES.has(type);
}

async function cancelScheduledNotificationId(id: string | null | undefined): Promise<void> {
  if (!id) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    // ignore stale IDs
  }
}

/** Cancel every OS-level expense reminder (including orphaned daily schedules). */
async function cancelAllExpenseReminderNotifications(): Promise<void> {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const request of scheduled) {
      if (!isExpenseReminderData(request.content?.data)) continue;
      await cancelScheduledNotificationId(request.identifier);
    }
  } catch (err) {
    log.warn("Failed to sweep scheduled expense reminders", err);
  }
}

/** Cancel pending device reminders that contain server-generated AI copy. */
export async function cancelAIGeneratedExpenseReminders(): Promise<boolean> {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const ids = getAIGeneratedReminderNotificationIds(scheduled);
    const results = await Promise.allSettled(
      ids.map((id) => Notifications.cancelScheduledNotificationAsync(id)),
    );
    return results.every((result) => result.status === "fulfilled");
  } catch (error) {
    log.warn("Could not cancel AI-generated expense reminders", error);
    return false;
  }
}

/**
 * Cancel all scheduled local reminders, including legacy daily (18:00) orphans.
 */
async function cancelAllReminders(): Promise<void> {
  const ids = [
    await AsyncStorage.getItem(REMINDER_ID_KEY),
    await AsyncStorage.getItem(REMINDER_ID_THURSDAY_KEY),
    await AsyncStorage.getItem(LEGACY_DAILY_REMINDER_ID_KEY),
  ];
  for (const id of ids) {
    await cancelScheduledNotificationId(id);
  }

  await cancelAllExpenseReminderNotifications();

  await AsyncStorage.multiRemove([
    REMINDER_ID_KEY,
    REMINDER_ID_THURSDAY_KEY,
    LEGACY_DAILY_REMINDER_ID_KEY,
    REMINDER_VERSION_KEY,
    REMINDER_SCHEDULED_WEEK_KEY,
    REMINDER_USED_AI_KEY,
  ]);
}

/** Signing out: the next person on this phone must not get this person's reminders. */
export async function cancelRemindersOnThisPhone(): Promise<void> {
  await cancelLocalReminders();
  await cancelAllReminders();
}

type AIReminderRow = {
  id: string;
  day: string;
  title: string;
  body: string;
};

async function isRemindersOptedIn(userId: string): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { data, error } = await readProfileFields(userId, ["notification_preferences"]);

    return hasReminderOptInAfterProfileRead(data, error);
  } catch (error) {
    log.warn("Could not verify reminder opt-in", error);
    return false;
  }
}

async function setReminderOptIn(userId: string, optedIn: boolean): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { data: profile, error: readError } = await readProfileFields(userId, ["notification_preferences"]);
    if (readError || !profile) return false;

    const current = profile.notification_preferences;
    const preferences =
      current && typeof current === "object" && !Array.isArray(current)
        ? (current as Record<string, unknown>)
        : {};
    const { data, error } = await supabase
      .from("profiles")
      .update({
        notification_preferences: { ...preferences, "N-REMINDER": optedIn },
      })
      .eq("id", userId)
      .select("id")
      .maybeSingle();

    if (error || !data) {
      if (error) log.warn("Could not save reminder consent", error.message);
      return false;
    }
    return true;
  } catch (error) {
    log.warn("Could not save reminder consent", error);
    return false;
  }
}

async function hasPendingAIReminders(userId: string): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { count, error } = await supabase
      .from("scheduled_reminders")
      .select("*", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("week_label", getISOWeekLabel())
      .eq("is_shown", false);

    return !error && (count ?? 0) > 0;
  } catch {
    return false;
  }
}

async function markReminderShown(reminderId: string): Promise<void> {
  if (!supabase) return;
  try {
    const { error } = await supabase
      .from("scheduled_reminders")
      .update({ is_shown: true, shown_at: new Date().toISOString() })
      .eq("id", reminderId)
      .eq("is_shown", false);

    if (error) {
      log.warn("Failed to mark scheduled reminder shown", error.message);
    }
  } catch (err) {
    log.warn("Failed to mark scheduled reminder shown", err);
  }
}

function handleExpenseReminderReceived(data: Record<string, unknown> | undefined): void {
  const reminderId = typeof data?.scheduled_reminder_id === "string" ? data.scheduled_reminder_id : null;
  if (reminderId) {
    void markReminderShown(reminderId);
  }
}

async function shouldRescheduleReminders(userId: string, force: boolean): Promise<boolean> {
  const [[, storedVersion], [, storedWeek], [, reminderId], [, reminderIdThursday], [, usedAi]] =
    await AsyncStorage.multiGet([
      REMINDER_VERSION_KEY,
      REMINDER_SCHEDULED_WEEK_KEY,
      REMINDER_ID_KEY,
      REMINDER_ID_THURSDAY_KEY,
      REMINDER_USED_AI_KEY,
    ]);

  return evaluateShouldRescheduleReminders({
    force,
    storedVersion,
    currentVersion: REMINDER_SCHEDULE_VERSION,
    storedWeek,
    currentWeek: getISOWeekLabel(),
    reminderId,
    reminderIdSecond: reminderIdThursday,
    usedAi,
    hasPendingAi: await hasPendingAIReminders(userId),
  });
}

/**
 * Fetch pending AI-generated reminder messages for the current week.
 * Rows are marked shown only when the local notification is delivered.
 */
async function fetchAIReminders(userId: string): Promise<AIReminderRow[]> {
  if (!supabase) return [];
  try {
    const weekLabel = getISOWeekLabel();
    const { data, error } = await supabase
      .from("scheduled_reminders")
      .select("id, scheduled_day, title, body")
      .eq("user_id", userId)
      .eq("week_label", weekLabel)
      .eq("is_shown", false);

    if (error || !data || data.length === 0) return [];

    return data.map((r: { id: string; scheduled_day: string; title: string; body: string }) => ({
      id: r.id,
      day: r.scheduled_day,
      title: r.title,
      body: r.body,
    }));
  } catch {
    return [];
  }
}

/**
 * Schedule fixed twice-weekly expense reminders (Monday + Thursday, 20:00).
 *
 * Uses AI-generated copy from the server when available, otherwise the static pool.
 */
export async function scheduleExpenseReminders(userId: string, force = false): Promise<boolean> {
  await getReminderFrequency();

  if (!(await isRemindersOptedIn(userId))) {
    await cancelAllReminders();
    return false;
  }

  if (!(await shouldRescheduleReminders(userId, force))) {
    return true;
  }

  await cancelAllReminders();

  const aiMessages = await fetchAIReminders(userId);
  const pairs: [string, string][] = [
    [REMINDER_VERSION_KEY, REMINDER_SCHEDULE_VERSION],
    [REMINDER_SCHEDULED_WEEK_KEY, getISOWeekLabel()],
  ];
  let registeredSlots = 0;

  for (const slot of REMINDER_SLOTS) {
    const written = pickAiReminderForDay(aiMessages, slot.day);
    // Words written for a day that has passed are no longer true.
    const slotAi = reminderDate(slot, 0) > new Date() ? written : undefined;
    let title: string;
    let body: string;
    let scheduledReminderId: string | undefined;

    if (slotAi) {
      title = slotAi.title;
      body = slotAi.body;
      scheduledReminderId = slotAi.id;
    } else {
      const msg = await pickUnseenMessage(slot.day);
      title = msg.title;
      body = msg.body;
    }

    const reminderId = scheduledReminderId
      ? await scheduleThisWeekThenOwnWords(slot, title, body, scheduledReminderId)
      : await scheduleReminder({ type: "weekly", weekday: slot.expoWeekday, hour: 20, minute: 0 }, title, body);

    if (reminderId) {
      registeredSlots += 1;
      await recordNotificationDiagnostic("schedule_registered");
      const storageKey = slotStorageKey(slot.day);
      pairs.push([storageKey, reminderId]);
    } else {
      await recordNotificationDiagnostic("schedule_failed");
    }
  }

  pairs.push([
    REMINDER_USED_AI_KEY,
    aiMessages.length > 0 ? "true" : "false",
  ]);
  await AsyncStorage.multiSet(pairs);
  return registeredSlots === REMINDER_SLOTS.length;
}

function slotStorageKey(day: ReminderSlotDay): string {
  return day === "monday" ? REMINDER_ID_KEY : REMINDER_ID_THURSDAY_KEY;
}

function buildReminderNotificationData(scheduledReminderId?: string): Record<string, string> {
  const data: Record<string, string> = {
    type: "expense_reminder",
    deep_link: "/expenses",
  };
  if (scheduledReminderId) {
    data.scheduled_reminder_id = scheduledReminderId;
  }
  return data;
}

/** 20:00 on this slot's day, a number of weeks from now. */
function reminderDate(slot: (typeof REMINDER_SLOTS)[number], weeksAhead: number): Date {
  const now = new Date();
  // Monday is 0 here; Expo counts from Sunday as 1.
  const days = slot.expoWeekday - 2 - ((now.getDay() + 6) % 7) + weeksAhead * 7;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 20);
}

/**
 * Words written about this week are used once. The app's own words cover the four weeks
 * after it, in case the app is not opened, and opening it plans everything again.
 */
async function scheduleThisWeekThenOwnWords(
  slot: (typeof REMINDER_SLOTS)[number],
  title: string,
  body: string,
  scheduledReminderId: string,
): Promise<string | null> {
  const first = await scheduleReminder({ type: "date", date: reminderDate(slot, 0) }, title, body, scheduledReminderId);
  for (let week = 1; week <= 4; week += 1) {
    const own = await pickUnseenMessage(slot.day);
    await scheduleReminder({ type: "date", date: reminderDate(slot, week) }, own.title, own.body);
  }
  return first;
}

async function scheduleReminder(
  when: { type: "weekly"; weekday: number; hour: number; minute: number } | { type: "date"; date: Date },
  title: string,
  body: string,
  scheduledReminderId?: string,
): Promise<string | null> {
  try {
    const trigger = Platform.OS === "android" ? { ...when, channelId: DEFAULT_CHANNEL_ID } : when;
    return await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data: buildReminderNotificationData(scheduledReminderId),
      },
      trigger,
    });
  } catch (err) {
    log.warn("Failed to schedule reminder", err);
    return null;
  }
}

/** Backward-compatible alias — prefer {@link scheduleExpenseReminders} with an explicit userId. */
export async function scheduleDailyExpenseReminder(userId?: string): Promise<void> {
  const uid = userId ?? notificationUserId;
  if (!uid) return;
  await scheduleExpenseReminders(uid);
}

async function upsertPushDevice(userId: string, expoPushToken: string) {
  if (!supabase) return;

  const appVersion = Constants.expoConfig?.version ?? "unknown";
  const deviceLabel = Constants.deviceName ?? `${Platform.OS}-${Platform.Version}`;

  const { error } = await supabase
    .from("push_devices")
    .upsert(
      {
        user_id: userId,
        expo_push_token: expoPushToken,
        platform: Platform.OS,
        app_version: appVersion,
        device_label: deviceLabel,
        is_active: true,
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: "expo_push_token" }
    );

  if (error) {
    throw new Error(error.message);
  }
}

export async function syncExpoPushToken(userId: string): Promise<boolean> {
  if (!isPushEnabled() || !userId || !supabase) return false;

  const projectId = resolveProjectId();
  if (!projectId) {
    log.warn("EAS project ID missing, unable to fetch Expo push token");
    return false;
  }

  const token = await Notifications.getExpoPushTokenAsync({ projectId });
  const expoPushToken = token.data;

  if (!expoPushToken) {
    return false;
  }

  await upsertPushDevice(userId, expoPushToken);

  await AsyncStorage.multiSet([
    [TOKEN_KEY, expoPushToken],
    [LAST_SYNC_KEY, new Date().toISOString()],
  ]);
  await recordNotificationDiagnostic("token_refreshed");
  return true;
}

export async function refreshPushTokenIfNeeded(userId: string): Promise<void> {
  if (!isPushEnabled() || !userId) return;
  try {
    const { granted } = await Notifications.getPermissionsAsync();
    if (!granted) return;
    const lastSyncStr = await AsyncStorage.getItem(LAST_SYNC_KEY);
    const lastSync = lastSyncStr ? new Date(lastSyncStr).getTime() : 0;
    if (Date.now() - lastSync < TOKEN_REFRESH_THROTTLE_MS) return;
    await syncExpoPushToken(userId);
  } catch {
    // ignore
  }
}

export async function deactivateCurrentDeviceToken(userId: string): Promise<void> {
  if (!userId || !supabase) return;

  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (!token) return;

  const { error } = await supabase
    .from("push_devices")
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("expo_push_token", token);

  if (error) {
    log.warn("Failed to deactivate push token", error.message);
  }
}

export async function getNotificationsEnabled(userId: string): Promise<boolean> {
  try {
    const { granted } = await Notifications.getPermissionsAsync();
    if (!granted) return false;
    const disabled = await AsyncStorage.getItem(DISABLED_BY_USER_KEY);
    return disabled !== "true" && (await isRemindersOptedIn(userId));
  } catch {
    return false;
  }
}

export async function getNotificationPermissionStatus(): Promise<NotificationPermissionState> {
  if (!isPushEnabled()) return "unavailable";
  try {
    return toNotificationPermissionState(await Notifications.getPermissionsAsync());
  } catch {
    return "unavailable";
  }
}

export async function disablePushNotifications(userId: string): Promise<void> {
  await setReminderOptIn(userId, false);
  await cancelAllReminders();
  await cancelLocalReminders();
  await deactivateCurrentDeviceToken(userId);
  await AsyncStorage.setItem(DISABLED_BY_USER_KEY, "true");
}

export async function initNotificationSystem(userId: string | null): Promise<void> {
  notificationUserId = userId;

  if (!isPushEnabled()) {
    if (userId) {
      void useAnnouncementInboxStore.getState().refresh(userId).catch((error) => {
        log.warn("Announcement inbox refresh failed during notification setup", error);
      });
    }
    return;
  }

  await ensureAndroidChannel();

  if (!responseListener) {
    responseListener = Notifications.addNotificationResponseReceivedListener((response: Notifications.NotificationResponse) => {
      void handleNotificationResponse(response);
    });
  }

  if (!receiveListener) {
    receiveListener = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data as Record<string, unknown> | undefined;
      if (data?.type === "expense_reminder") {
        handleExpenseReminderReceived(data);
      }
      if (notificationUserId) {
        void useAnnouncementInboxStore.getState().refresh(notificationUserId).catch((error) => {
          log.warn("Announcement inbox refresh failed after notification", error);
        });
      }
    });
  }

  if (!userId) return;

  try {
    const lastResponse = await Notifications.getLastNotificationResponseAsync();
    if (lastResponse) {
      await handleNotificationResponse(lastResponse);
    }
  } catch (error) {
    log.warn("Notification init failed", error);
  }

  void (async () => {
    try {
      const { granted } = await Notifications.getPermissionsAsync();
      if (!granted) return;
      // Always let the scheduler evaluate account consent. It cancels existing
      // local reminders when consent is absent or the profile read fails.
      const remindersEnabled = await scheduleExpenseReminders(userId);
      if (!remindersEnabled) return;
      await refreshPushTokenIfNeeded(userId);
    } catch (error) {
      log.warn("Background notification setup failed", error);
    }
  })();

  void useAnnouncementInboxStore.getState().refresh(userId).catch((error) => {
    log.warn("Announcement inbox refresh failed during notification setup", error);
  });
}

export async function enablePushNotifications(userId: string): Promise<boolean> {
  if (!isPushEnabled() || !userId) {
    await completeNotificationGate();
    return false;
  }

  await ensureAndroidChannel();

  const granted = await ensurePermissions();
  await completeNotificationGate();

  if (!granted) {
    log.info("Push permission denied; skipping token sync");
    return false;
  }

  try {
    if (!(await setReminderOptIn(userId, true))) {
      log.warn("Push enable flow stopped because reminder consent could not be saved");
      return false;
    }
    if (!(await scheduleExpenseReminders(userId, true))) {
      await disablePushNotifications(userId);
      return false;
    }
    if (!(await syncExpoPushToken(userId))) {
      await disablePushNotifications(userId);
      return false;
    }
    await AsyncStorage.removeItem(DISABLED_BY_USER_KEY);
    return true;
  } catch (error) {
    log.warn("Push enable flow failed", error);
    return false;
  }
}

export type { ReminderFrequency } from "./reminderScheduleLogic";
