import type { IncomeSource } from "@/types/budget";
import {
  budgetStartDay, computeVariableMonths, fixedCycleIncome, fundBuckets, weeksCovered,
  type CycleIncomeInput, type IncomePaymentInput,
} from "../cycleIncome";
import { getMonthlyNetIncome } from "../incomeCalculations";

const january: CycleIncomeInput = {
  id: "jan", startDate: "2027-01-20", endDate: "2027-02-19", incomeMode: "variable",
  incomeTarget: 1500, carriedInConfirmed: null, used: 500, entryCount: 4,
};
const february: CycleIncomeInput = {
  ...january, id: "feb", startDate: "2027-02-20", endDate: "2027-03-19", used: 1500, entryCount: 9,
};
const payments: IncomePaymentInput[] = [
  { receivedOn: "2027-01-20", amountReceived: 900 },
  { receivedOn: "2027-03-01", amountReceived: 3000 },
];

describe("computeVariableMonths", () => {
  it("matches the worked example in the spec", () => {
    const [first, second] = computeVariableMonths([january, february], payments);
    expect(first).toEqual({
      cycleId: "jan", planIncome: 1500, carriedIn: 0, carriedInUnconfirmed: false, received: 900,
      available: 900, cycleIncome: 900, buffer: 0, used: 500, leftNow: 400, carriedOut: 400,
    });
    expect(second).toEqual({
      cycleId: "feb", planIncome: 1500, carriedIn: 400, carriedInUnconfirmed: false, received: 3000,
      available: 3400, cycleIncome: 1500, buffer: 1900, used: 1500, leftNow: 1900, carriedOut: 1900,
    });
  });
  it("gives the same answer whatever order the records arrive in", () => {
    expect(computeVariableMonths([february, january], [...payments].reverse()))
      .toEqual(computeVariableMonths([january, february], payments));
  });
  it("has nothing to spend before any money arrives", () => {
    const [month] = computeVariableMonths([{ ...january, used: 0, entryCount: 0 }], []);
    expect(month).toMatchObject({ planIncome: 1500, available: 0, cycleIncome: 0, buffer: 0, leftNow: 0 });
  });
  it("adds several payments and counts the first and last day of the month", () => {
    const [month] = computeVariableMonths([january], [
      { receivedOn: "2027-01-19", amountReceived: 50 },
      { receivedOn: "2027-01-20", amountReceived: 0.1 },
      { receivedOn: "2027-02-01", amountReceived: 0.2 },
      { receivedOn: "2027-02-19", amountReceived: 100 },
      { receivedOn: "2027-02-20", amountReceived: 50 },
    ]);
    expect(month.received).toBe(100.3);
  });
  it("shows overspending now but does not carry it forward", () => {
    const [first, second] = computeVariableMonths([{ ...january, used: 1000 }, february], payments);
    expect(first).toMatchObject({ leftNow: -100, carriedOut: 0 });
    expect(second).toMatchObject({ carriedIn: 0, available: 3000 });
  });
  it("works later months out again when an old payment changes", () => {
    const [, second] = computeVariableMonths([january, february], [
      { receivedOn: "2027-01-20", amountReceived: 700 }, payments[1],
    ]);
    expect(second).toMatchObject({ carriedIn: 200, available: 3200 });
  });
  it("marks carried money as unconfirmed after a month with no expenses", () => {
    const quiet = { ...january, used: 0, entryCount: 0 };
    expect(computeVariableMonths([quiet, february], payments)[1])
      .toMatchObject({ carriedIn: 900, carriedInUnconfirmed: true });
    expect(computeVariableMonths([quiet, { ...february, carriedInConfirmed: 0 }], payments)[1])
      .toMatchObject({ carriedIn: 0, carriedInUnconfirmed: false, available: 3000 });
  });
  it("does not ask about a quiet month that had no money to lose track of", () => {
    const quiet = { ...january, used: 0, entryCount: 0 };
    expect(computeVariableMonths([quiet, february], [payments[1]])[1])
      .toMatchObject({ carriedIn: 0, carriedInUnconfirmed: false });
  });
  it("leaves out fixed-pay months and does not carry money across them", () => {
    const fixed: CycleIncomeInput = { ...february, incomeMode: "fixed", incomeTarget: null };
    const april = { ...january, id: "apr", startDate: "2027-03-20", endDate: "2027-04-19" };
    const months = computeVariableMonths([january, fixed, april], payments);
    expect(months.map((month) => month.cycleId)).toEqual(["jan", "apr"]);
    expect(months[1].carriedIn).toBe(0);
  });
});

describe("fundBuckets", () => {
  const split = { needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2 };
  it("matches the plan when the month is fully funded", () => {
    expect(fundBuckets(1500, 1500, split)).toEqual({ needs: 750, wants: 450, savings: 300 });
  });
  it("fills needs first, then shares the rest in the planned proportions", () => {
    expect(fundBuckets(900, 1500, split)).toEqual({ needs: 750, wants: 90, savings: 60 });
    expect(fundBuckets(600, 1500, split)).toEqual({ needs: 600, wants: 0, savings: 0 });
    expect(fundBuckets(0, 1500, split)).toEqual({ needs: 0, wants: 0, savings: 0 });
  });
  it("never loses or adds a pesewa", () => {
    const thirds = { needsPct: 1 / 3, wantsPct: 1 / 3, savingsPct: 1 / 3 };
    for (const income of [0.01, 33.34, 66.67, 99.99, 100]) {
      const funded = fundBuckets(income, 100, thirds);
      expect(Math.round((funded.needs + funded.wants + funded.savings) * 100)).toBe(Math.round(income * 100));
    }
    expect(fundBuckets(100, 100, { needsPct: 1, wantsPct: 0, savingsPct: 0 }))
      .toEqual({ needs: 100, wants: 0, savings: 0 });
  });
});

describe("weeksCovered", () => {
  it("divides what is left by a week of the monthly budget", () => {
    expect(weeksCovered(1900, 1500)).toBeCloseTo(5.49, 2);
  });
  it("is zero when overspent and unknown without a monthly budget", () => {
    expect(weeksCovered(-100, 1500)).toBe(0);
    expect(weeksCovered(100, 0)).toBeNull();
  });
});

describe("budgetStartDay", () => {
  it("uses the setup day, with 28 for the last days of a month", () => {
    expect(["2027-01-01", "2027-01-20", "2027-01-28", "2027-01-29", "2027-01-31"].map(budgetStartDay))
      .toEqual([1, 20, 28, 28, 28]);
  });
});

describe("fixedCycleIncome", () => {
  it("is today's monthly net income for both figures", () => {
    const sources: IncomeSource[] = [
      { id: "1", userId: "u", name: "Primary income", type: "primary", amount: 5000, applyDeductions: true, createdAt: "", updatedAt: "" },
      { id: "2", userId: "u", name: "Shop", type: "side", amount: 300, applyDeductions: false, createdAt: "", updatedAt: "" },
    ];
    const net = getMonthlyNetIncome(sources);
    expect(net).toBeGreaterThan(300);
    expect(fixedCycleIncome(sources)).toEqual({ planIncome: net, cycleIncome: net });
  });
});
