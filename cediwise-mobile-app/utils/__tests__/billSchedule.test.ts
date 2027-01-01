import type { BudgetCategory, BudgetTransaction, RecurringExpense } from "@/types/budget";
import { autoLogStep, billEntry, billEntryId, billReminders, findDueBills } from "../billSchedule";

const cycle = { id: "jan", startDate: "2027-01-01", endDate: "2027-01-31" };
const bill = (over: Partial<RecurringExpense> = {}) => ({
  id: "0f8fad5b-d9cb-469f-a165-70867728950e", userId: "ama", name: "Rent", amount: 500, frequency: "monthly", bucket: "needs",
  categoryId: "rent-dec", startDate: "2026-10-05", endDate: null, isActive: true, autoAllocate: false,
  createdAt: "2026-10-01T08:00:00Z", updatedAt: "2026-10-01T08:00:00Z", ...over,
}) as RecurringExpense;
const category = (id: string, cycleId: string, over: Partial<BudgetCategory> = {}) =>
  ({ id, cycleId, name: "Rent", bucket: "needs", isArchived: false, ...over }) as BudgetCategory;
const categories = [category("rent-dec", "dec"), category("rent-jan", "jan"), category("food-jan", "jan", { name: "Food" })];
const entry = (over: Partial<BudgetTransaction>) =>
  ({ id: "x", cycleId: "jan", bucket: "needs", categoryId: "rent-jan", amount: 500, occurredAt: "2027-01-05T10:00:00Z", ...over }) as BudgetTransaction;
const find = (over: Partial<Parameters<typeof findDueBills>[0]> = {}) => findDueBills({
  bills: [bill()], categories, transactions: [], handled: new Set(), cycle, now: new Date(2027, 0, 5, 8), ...over,
});

describe("logging without asking", () => {
  it.each([
    [true, "complete", "log"], [true, "partial", "wait"], [true, "stale", "ask"], [true, "unverified", "ask"],
    [true, undefined, "ask"], [false, "complete", "ask"],
  ] as const)("fresh: %s, history: %s -> %s", (fresh, state, step) => {
    expect(autoLogStep(fresh, state && { state })).toBe(step);
  });

  it("sees a payment made by hand only once its page has loaded", () => {
    const paid = entry({ id: "by-hand", occurredAt: "2027-01-04T10:00:00Z" });
    expect(find({ transactions: [] })).toHaveLength(1);
    expect(autoLogStep(true, { state: "partial" })).toBe("wait");
    expect(find({ transactions: [paid] })).toEqual([]);
  });
});

describe("bills that are due", () => {
  it("finds rent on its day, in this cycle's own copy of the category", () => {
    expect(find()).toMatchObject([{ date: "2027-01-05", category: { id: "rent-jan" } }]);
    expect(find({ now: new Date(2027, 0, 4, 23, 59) })).toEqual([]);
  });

  it("still offers it for a week if the app was not opened, then stops", () => {
    expect(find({ now: new Date(2027, 0, 11) })).toHaveLength(1);
    expect(find({ now: new Date(2027, 0, 12) })).toEqual([]);
  });

  it("logs the bill's amount on its due date, not on the day the app was opened", () => {
    const made = billEntry(find({ now: new Date(2027, 0, 9) })[0]);
    expect(made).toMatchObject({ amount: 500, categoryId: "rent-jan", bucket: "needs", note: "Rent" });
    expect([made.occurredAt.getMonth(), made.occurredAt.getDate()]).toEqual([0, 5]);
  });

  it("gives two phones the same entry id, and each month its own", () => {
    expect(billEntryId(bill().id, "2027-01-05")).toBe("0f8fad5b-d9cb-469f-a165-708620270105");
    expect(billEntryId(bill().id, "2027-02-05")).not.toBe(billEntryId(bill().id, "2027-01-05"));
  });

  it("does not ask about a bill that is already in the budget", () => {
    const id = find()[0].id;
    expect(find({ handled: new Set([id]) })).toEqual([]);
    expect(find({ transactions: [entry({ id })] })).toEqual([]);
    // Typed in by hand, or imported from MoMo, two days early.
    expect(find({ transactions: [entry({ occurredAt: "2027-01-03T10:00:00Z" })] })).toEqual([]);
    // A different payment in the same category is not the rent.
    expect(find({ transactions: [entry({ amount: 120 })] })).toHaveLength(1);
  });

  it("uses the last day of short months", () => {
    const bills = [bill({ startDate: "2026-10-31" })];
    const feb = { id: "feb", startDate: "2027-02-01", endDate: "2027-02-28" };
    expect(find({ bills, cycle: feb, now: new Date(2027, 1, 28) })).toMatchObject([{ date: "2027-02-28" }]);
  });

  it("ignores paused and ended bills, dates before the bill was added, and ended cycles", () => {
    expect(find({ bills: [bill({ isActive: false })] })).toEqual([]);
    expect(find({ bills: [bill({ endDate: "2027-01-04" })] })).toEqual([]);
    expect(find({ bills: [bill({ createdAt: "2027-01-07T08:00:00Z" })], now: new Date(2027, 0, 8) })).toEqual([]);
    expect(find({ cycle: { id: "dec", startDate: "2026-12-01", endDate: "2026-12-31" } })).toEqual([]);
    expect(find({ cycle: null })).toEqual([]);
  });

  it("finds both weekly dates when two fell in the window", () => {
    const weekly = [bill({ frequency: "weekly", startDate: "2027-01-04" })];
    expect(find({ bills: weekly, now: new Date(2027, 0, 11) }).map(({ date }) => date)).toEqual(["2027-01-11"]);
    expect(find({ bills: weekly, now: new Date(2027, 0, 10) }).map(({ date }) => date)).toEqual(["2027-01-04"]);
  });
});

describe("bill reminders", () => {
  it("sends one reminder a day, with no amounts", () => {
    const made = billReminders([bill(), bill({ id: "b", name: "Wi-Fi" }), bill({ id: "c", name: "Susu", startDate: "2026-10-20" })], new Date(2027, 0, 1));
    expect(made.map(({ title }) => title)).toEqual(["2 bills are due today", "Susu is due today", "2 bills are due today"]);
    expect(made[0].date).toEqual(new Date(2027, 0, 5, 9));
    expect(JSON.stringify(made)).not.toMatch(/500|₵/);
  });

  it("skips today once 9:00 has passed, and stays under the phone's limit", () => {
    expect(billReminders([bill()], new Date(2027, 0, 5, 9, 1))[0].date).toEqual(new Date(2027, 1, 5, 9));
    const many = Array.from({ length: 28 }, (_, i) => bill({ id: String(i), startDate: `2026-10-${String(i + 1).padStart(2, "0")}` }));
    expect(billReminders(many, new Date(2027, 0, 1))).toHaveLength(20);
  });
});
