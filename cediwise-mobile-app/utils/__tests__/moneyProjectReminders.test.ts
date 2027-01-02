const mockScheduled = new Map<string, { identifier: string; content: Record<string, unknown>; trigger?: unknown }>();
let mockNext = 0;
jest.mock("expo-notifications", () => ({
  getAllScheduledNotificationsAsync: async () => [...mockScheduled.values()],
  cancelScheduledNotificationAsync: async (id: string) => { mockScheduled.delete(id); },
  scheduleNotificationAsync: async (input: { content: Record<string, unknown>; trigger: unknown }) => {
    const identifier = `n${(mockNext += 1)}`;
    mockScheduled.set(identifier, { identifier, ...input });
    return identifier;
  },
}));

import { cancelMoneyProjectReminders, scheduleMoneyProjectReminders } from "../../services/moneyProjectReminders";

const dates = [new Date(2027, 0, 26, 18), new Date(2027, 1, 26, 18)];
const ours = () => [...mockScheduled.values()].filter((n) => (n.content.data as { type: string }).type === "money_project");

it("replaces its own reminders, leaves others alone and shows no amounts", async () => {
  mockScheduled.set("expense", { identifier: "expense", content: { data: { type: "expense_reminder" } } });
  await Promise.all([scheduleMoneyProjectReminders(dates), scheduleMoneyProjectReminders(dates)]);
  expect(ours()).toHaveLength(2);
  expect(ours()[0]).toMatchObject({ trigger: { type: "date", date: dates[0] }, content: { data: { deep_link: "/literacy/project/rent-advance" } } });
  expect(JSON.stringify(ours().map((n) => [n.content.title, n.content.body]))).not.toMatch(/₵|\d/);
  await cancelMoneyProjectReminders();
  expect([...mockScheduled.keys()]).toEqual(["expense"]);
});
