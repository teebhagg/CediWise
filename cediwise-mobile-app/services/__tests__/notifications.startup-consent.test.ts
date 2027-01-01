import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";

import {
  cancelRemindersOnThisPhone,
  initNotificationSystem,
  scheduleExpenseReminders,
} from "@/services/notifications";

let mockSupabase: { from: jest.Mock } | null = null;

jest.mock("@/utils/supabase", () => ({
  get supabase() {
    return mockSupabase;
  },
}));

jest.mock("expo-notifications", () => ({
  AndroidNotificationVisibility: { PUBLIC: 1 },
  AndroidImportance: { HIGH: 4 },
  setNotificationHandler: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponseAsync: jest.fn(async () => null),
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  scheduleNotificationAsync: jest.fn(async () => `local-reminder-${Math.random()}`),
  clearLastNotificationResponse: jest.fn(),
}));

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { easConfig: null, expoConfig: null },
}));

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

jest.mock("@/stores/notificationsStore", () => ({
  useAnnouncementInboxStore: {
    getState: () => ({ refresh: jest.fn(async () => undefined) }),
  },
}));

jest.mock("@/services/notificationMessages", () => ({
  pickUnseenMessage: jest.fn(async (day: string) => ({
    title: `Reminder ${day}`,
    body: "Record your expenses",
  })),
}));

function profileClient(result: { data: unknown; error: unknown }) {
  const maybeSingle = jest.fn(async () => result);
  const eq = jest.fn(() => ({ maybeSingle }));
  const select = jest.fn(() => ({ eq }));
  return { from: jest.fn(() => ({ select })) };
}

function optedInClient(aiRows: unknown[] = []) {
  const from = jest.fn((table: string) => {
    if (table === "profiles") {
      return {
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            maybeSingle: jest.fn(async () => ({
              data: { notification_preferences: { "N-REMINDER": true } },
              error: null,
            })),
          })),
        })),
      };
    }

    return {
      select: jest.fn((_columns: string, options?: { head?: boolean }) => {
        const result = options?.head
          ? { count: aiRows.length, error: null }
          : { data: aiRows, error: null };
        // Any number of filters, then the answer.
        const query: Promise<unknown> & { eq: () => unknown } = Object.assign(Promise.resolve(result), { eq: () => query });
        return query;
      }),
    };
  });
  return { from };
}

describe("notification startup consent", () => {
  const originalPushFlag = process.env.EXPO_PUBLIC_ENABLE_PUSH_REGISTRATION;

  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    await AsyncStorage.setItem("@cediwise_notification_reminder_frequency", "twice_weekly");
    process.env.EXPO_PUBLIC_ENABLE_PUSH_REGISTRATION = "true";
  });

  afterAll(() => {
    if (originalPushFlag === undefined) {
      delete process.env.EXPO_PUBLIC_ENABLE_PUSH_REGISTRATION;
    } else {
      process.env.EXPO_PUBLIC_ENABLE_PUSH_REGISTRATION = originalPushFlag;
    }
  });

  it("cancels already scheduled reminders when the startup consent read fails", async () => {
    mockSupabase = profileClient({ data: null, error: { message: "offline" } });
    jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockResolvedValue([
      {
        identifier: "existing-expense-reminder",
        content: { data: { type: "expense_reminder" } },
      } as Awaited<ReturnType<typeof Notifications.getAllScheduledNotificationsAsync>>[number],
    ]);

    await initNotificationSystem("test-user");
    await new Promise((resolve) => setTimeout(resolve, 30)); // lets the 10 ms profile batch settle

    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      "existing-expense-reminder",
    );
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it("schedules an opted-in account once across repeated startup checks", async () => {
    mockSupabase = optedInClient();
    let nextId = 0;
    jest.mocked(Notifications.scheduleNotificationAsync).mockImplementation(async () => {
      nextId += 1;
      return `local-reminder-${nextId}`;
    });

    expect(await scheduleExpenseReminders("test-user")).toBe(true);
    expect(await scheduleExpenseReminders("test-user")).toBe(true);

    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(2);
  });

  describe("words the AI wrote for this week", () => {
    const rows = [
      { id: "ai-mon", scheduled_day: "monday", title: "Fresh week", body: "Take a look at Food today." },
      { id: "ai-thu", scheduled_day: "thursday", title: "Quick check", body: "How is Transport going?" },
    ];
    // Wednesday 6 January 2027: Monday's words are already out of date.
    beforeEach(() => { jest.useFakeTimers({ now: new Date(2027, 0, 6, 9), doNotFake: ["setTimeout", "setImmediate", "nextTick", "queueMicrotask"] }); });
    afterEach(() => jest.useRealTimers());

    const planned = () => jest.mocked(Notifications.scheduleNotificationAsync).mock.calls.map(([request]) => ({
      title: request.content.title,
      ...(request.trigger as { type: string; date?: Date }),
    }));

    it("are used once, on their own day, and never repeat", async () => {
      mockSupabase = optedInClient(rows);
      await scheduleExpenseReminders("test-user", true);

      const written = planned().filter(({ title }) => title === "Quick check");
      expect(written).toEqual([expect.objectContaining({ type: "date", date: new Date(2027, 0, 7, 20) })]);
      expect(planned().some(({ title }) => title === "Fresh week")).toBe(false);
      // The app's own words follow, one Thursday at a time, and Monday repeats as usual.
      expect(planned().filter(({ type, title }) => type === "date" && title === "Reminder thursday").map(({ date }) => date))
        .toEqual([14, 21, 28, 35].map((day) => new Date(2027, 0, day, 20)));
      expect(planned().filter(({ type }) => type === "weekly")).toHaveLength(1);
    });

    it("are not planned again each time the app opens", async () => {
      mockSupabase = optedInClient(rows);
      await scheduleExpenseReminders("test-user", true);
      const first = planned().length;
      await scheduleExpenseReminders("test-user");
      expect(planned()).toHaveLength(first);
    });
  });

  it("leaves none of this person's reminders behind after signing out", async () => {
    const kinds = ["expense_reminder", "money_project", "learning_path", "bill_due", "announcement"];
    jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockResolvedValue(
      kinds.map((type) => ({ identifier: type, content: { data: { type } } })) as never,
    );
    await cancelRemindersOnThisPhone();
    const cancelled = jest.mocked(Notifications.cancelScheduledNotificationAsync).mock.calls.map(([id]) => id).sort();
    expect(cancelled).toEqual(["bill_due", "expense_reminder", "learning_path", "money_project"]);
  });
});
