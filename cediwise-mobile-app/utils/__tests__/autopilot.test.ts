import type { RecurringExpense } from "@/types/budget";
import { autopilotState, nextBill, recapReminder, weeklyRecap } from "@/utils/autopilot";
import { listAutomaticChanges } from "@/utils/automaticChanges";

// 2027-01-04 is a Monday.
const monday = new Date(2027, 0, 4, 10);
const bill = (name: string, loggedAt: Date, over = {}) => ({ id: name, name, amount: 100, date: "2027-01-01", loggedAt: loggedAt.toISOString(), undone: false, ...over });
const moved = (amount: number, at: Date) => ({
  sourceCycleId: "dec", sourceStart: "2026-12-01", sourceEnd: "2026-12-31", amount, nothingLogged: false, recordedAt: at.toISOString(), undoneAt: null, canUndo: true,
});
const dstv = { id: "d", userId: "u", name: "DStv", amount: 90, frequency: "monthly", bucket: "wants", categoryId: null, startDate: "2026-10-09", endDate: null, isActive: true, autoAllocate: false, createdAt: "", updatedAt: "" } as RecurringExpense;
const recap = (bills: ReturnType<typeof bill>[], rollovers: ReturnType<typeof moved>[] = [], now = monday) => weeklyRecap(listAutomaticChanges(rollovers, bills), [dstv], now);

describe("autopilotState", () => {
  it.each([
    ["auto_apply_safe_rules", true, true, "on"], ["auto_apply_safe_rules", false, true, "partly"],
    ["recommend_only", true, true, "partly"], ["manual_off", false, true, "off"],
    // A trial that ended no longer logs bills.
    ["auto_apply_safe_rules", true, false, "partly"], ["manual_off", true, false, "off"],
  ] as const)("%s, bills %s, paid %s is %s", (mode, logsBills, paid, state) => {
    expect(autopilotState({ mode, logsBills, paid })).toBe(state);
  });
});

describe("weeklyRecap", () => {
  it("adds up last week and names the next bill", () => {
    expect(recap([bill("a", new Date(2026, 11, 28, 0, 5)), bill("b", new Date(2027, 0, 3, 23, 50))], [moved(300, new Date(2027, 0, 1, 8))])).toEqual({
      week: "2026-12-28", title: "Autopilot did 4 things last week",
      body: "Logged 2 bills, ₵200.00\nStarted your new budget cycle\nRecorded ₵300.00 as savings", note: "Next bill: DStv, 9 January.",
    });
  });
  it("leaves out this week, older weeks and undone changes", () => {
    expect(recap([bill("now", monday), bill("old", new Date(2026, 11, 27, 23, 50)), bill("undone", new Date(2027, 0, 1), { undone: true })])).toBeNull();
  });
  it("does not claim savings when nothing was left over", () => {
    expect(recap([], [moved(0, new Date(2027, 0, 1))])).toMatchObject({ title: "Autopilot did 1 thing last week", body: "Started your new budget cycle" });
  });
});

it("reminds on Monday at 9:00 only when this week has something to show, without amounts", () => {
  const friday = new Date(2027, 0, 1, 12);
  const reminder = recapReminder(listAutomaticChanges([], [bill("a", friday)]), friday);
  expect(reminder?.date).toEqual(new Date(2027, 0, 4, 9));
  expect(`${reminder?.title} ${reminder?.body}`).not.toMatch(/[\d₵]/);
  expect(recapReminder(listAutomaticChanges([], [bill("a", friday)]), monday)).toBeNull();
});

it("finds the next bill, and none when every bill is paused", () => {
  expect(nextBill([dstv], monday)).toEqual({ name: "DStv", date: "2027-01-09" });
  expect(nextBill([dstv], new Date(2027, 0, 9, 8))).toEqual({ name: "DStv", date: "2027-02-09" });
  expect(nextBill([{ ...dstv, isActive: false }], monday)).toBeNull();
});
