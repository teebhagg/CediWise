import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";

import {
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

function optedInClient() {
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
          ? { count: 0, error: null }
          : { data: [], error: null };
        const secondEq = jest.fn(async () => result);
        const firstEq = jest.fn(() => ({ eq: secondEq }));
        return { eq: firstEq };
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
});
