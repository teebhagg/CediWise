import { calculateRolloverAmount } from "../vaultCalculator";
import {
  checkBudgetFit, collectRentEntries, parseAmount, pickSavingsSource, planRentAdvance, rentMonths, rentReminderDates, sumEntries,
  type RentPlanInput,
} from "../moneyProjects/rentAdvance";

const yaw: RentPlanInput = {
  monthlyRent: 500, advanceMonths: 6, savedBefore: 600, dueDate: "2027-09-10",
  recorded: 0, answeredThisMonth: false, today: "2027-01-10",
};
const plan = (over: Partial<RentPlanInput> = {}) => planRentAdvance({ ...yaw, ...over });

describe("planRentAdvance", () => {
  it("matches the lesson's worked example", () => {
    expect(plan()).toEqual({ target: 3000, saved: 600, remaining: 2400, monthsLeft: 8, monthly: 300, state: "monthly" });
  });
  it("stays level after a full month is recorded, within that month and the next", () => {
    expect(plan({ recorded: 300, answeredThisMonth: true })).toMatchObject({ monthsLeft: 7, monthly: 300 });
    expect(plan({ recorded: 300, today: "2027-02-10" })).toMatchObject({ monthsLeft: 7, monthly: 300 });
  });
  it("spreads a missed or smaller month over the months left", () => {
    expect(plan({ answeredThisMonth: true }).monthly).toBe(343); // 2400 / 7
    expect(plan({ recorded: 100, answeredThisMonth: true }).monthly).toBe(329); // 2300 / 7
  });
  it("asks only for what remains in the final month", () => {
    expect(plan({ savedBefore: 0, recorded: 2899.5, today: "2027-08-01" })).toMatchObject({ monthsLeft: 1, monthly: 100.5 });
  });
  it("rounds up to a whole cedi and still never passes the target", () => {
    const start = plan({ monthlyRent: 333.33, savedBefore: 0 });
    expect(start).toMatchObject({ target: 1999.98, monthly: 250 });
    let recorded = 0;
    for (let month = 0; month < 8; month += 1) {
      const step = plan({ monthlyRent: 333.33, savedBefore: 0, recorded, today: `2027-0${month + 1}-10` });
      recorded += step.monthly ?? 0;
    }
    expect(recorded).toBeCloseTo(1999.98, 2);
  });
  it("gives no monthly amount when less than a month is left", () => {
    expect(plan({ today: "2027-08-20" })).toMatchObject({ monthly: null, remaining: 2400, state: "due" });
    expect(plan({ today: "2027-10-01" })).toMatchObject({ state: "due" });
    expect(plan({ today: "2027-08-05", answeredThisMonth: true })).toMatchObject({ state: "due" });
  });
  it("is done at or above the target", () => {
    expect(plan({ recorded: 2400 }).state).toBe("done");
    expect(plan({ recorded: 9000 })).toMatchObject({ state: "done", remaining: 0 });
  });
});

describe("checkBudgetFit", () => {
  it("never calls it affordable without a budget", () => {
    expect(checkBudgetFit(300, null)).toEqual({ status: "unknown" });
    expect(checkBudgetFit(300, { savingsLimit: 0, otherSavingsLimits: [] })).toEqual({ status: "unknown" });
  });
  it("compares with savings nobody else has claimed", () => {
    expect(checkBudgetFit(300, { savingsLimit: 1000, otherSavingsLimits: [400, 300] })).toEqual({ status: "fits", free: 300 });
    expect(checkBudgetFit(300, { savingsLimit: 1000, otherSavingsLimits: [400, 450] })).toEqual({ status: "short", free: 150, shortBy: 150 });
    expect(checkBudgetFit(300, { savingsLimit: 500, otherSavingsLimits: [900] })).toEqual({ status: "short", free: 0, shortBy: 300 });
  });
});

describe("pickSavingsSource", () => {
  const susu = { id: "a", name: "Susu", limitAmount: 200 };
  it("takes the shortfall from the largest category, and only if it can cover it", () => {
    expect(pickSavingsSource(900, [susu, { id: "b", name: "Savings", limitAmount: 2000 }]))
      .toEqual({ id: "b", name: "Savings", limit: 2000, newLimit: 1100 });
    expect(pickSavingsSource(900, [susu])).toBeNull();
    expect(pickSavingsSource(900, [])).toBeNull();
  });
});

describe("collectRentEntries", () => {
  const startedAt = "2027-01-10T09:00:00.000Z";
  const row = (id: string, amount: number, extra = {}) => ({
    id, amount, cycleId: "c1", occurredAt: "2027-01-12T09:00:00.000Z", bucket: "savings", categoryId: "rent-jan", note: null, ...extra,
  });
  const collect = (over = {}) => collectRentEntries({
    server: [], local: [], rentCategoryIds: new Set(["rent-jan", "rent-feb"]), deletedIds: new Set(), startedAt, ...over,
  });
  it("counts an entry once when both the server and the phone have it, using the phone's amount", () => {
    expect(sumEntries(collect({ server: [row("a", 300)], local: [row("a", 250)] }))).toBe(250);
  });
  it("adds up months whose category has a different ID", () => {
    expect(sumEntries(collect({ server: [row("a", 300)], local: [row("b", 300, { categoryId: "rent-feb" })] }))).toBe(600);
  });
  it("leaves out moved, deleted, older and unrelated entries", () => {
    expect(collect({
      server: [row("moved", 1), row("deleted", 1)],
      local: [
        row("moved", 1, { categoryId: "other" }), row("old", 1, { occurredAt: "2027-01-09T09:00:00.000Z" }),
        row("needs", 1, { bucket: "needs" }), row("loose", 1, { categoryId: null, note: "Susu" }),
      ],
      deletedIds: new Set(["deleted"]),
    })).toEqual([]);
  });
  it("keeps entries whose category was deleted", () => {
    expect(sumEntries(collect({ local: [row("a", 300, { categoryId: null, note: "Rent advance" })] }))).toBe(300);
  });
});

it("does not count rent savings again as leftover money in the vault", () => {
  expect(calculateRolloverAmount(5000, 4000)).toBe(1000);
  expect(calculateRolloverAmount(5000, 4000 + 300)).toBe(700);
});

describe("rentMonths", () => {
  const show = (over = {}) => rentMonths({
    firstMonth: "2027-01", currentMonth: "2027-03", answeredThisMonth: false,
    saved: [{ month: "2027-01", amount: 200 }, { month: "2027-01", amount: 100 }],
    plan: { monthsLeft: 2, monthly: 350, remaining: 600 }, ...over,
  }).map((m) => `${m.month} ${m.amount} ${m.state}`);
  it("shows saved, missed, current and coming months, with a smaller last one", () => {
    expect(show()).toEqual(["2027-01 300 saved", "2027-02 0 missed", "2027-03 350 now", "2027-04 250 ahead"]);
  });
  it("moves the plan to next month once this one is answered, across a year end", () => {
    expect(show({ firstMonth: "2026-12", currentMonth: "2026-12", answeredThisMonth: true, saved: [{ month: "2026-12", amount: 300 }] }))
      .toEqual(["2026-12 300 saved", "2027-01 350 ahead", "2027-02 250 ahead"]);
  });
});

describe("rentReminderDates", () => {
  const base = { cycleStart: "2027-01-25", dueDate: "2027-04-10", now: new Date(2027, 0, 25, 12) };
  const days = (over = {}) => rentReminderDates({ ...base, answeredThisMonth: false, ...over }).map((d) => `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}`);
  it("asks the evening after each payday until rent is due", () => {
    expect(days()).toEqual(["1/26 18", "2/26 18", "3/26 18"]);
  });
  it("skips this month once answered, and times already passed", () => {
    expect(days({ answeredThisMonth: true })).toEqual(["2/26 18", "3/26 18"]);
    expect(days({ now: new Date(2027, 1, 27) })).toEqual(["3/26 18"]);
  });
  it("stops rather than looping on a bad date", () => {
    expect(days({ cycleStart: "nonsense" })).toEqual([]);
  });
});

it("reads typed amounts strictly", () => {
  expect(["3,000", "500.5", " 12 ", "", "abc", "-5", "1.234"].map(parseAmount)).toEqual([3000, 500.5, 12, null, null, null, null]);
});
