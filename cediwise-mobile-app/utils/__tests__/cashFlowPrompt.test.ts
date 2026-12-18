import { spendingMayRunOut } from "../cashFlowPrompt";

const categories = [
  { bucket: "needs" as const, limitAmount: 2000 },
  { bucket: "wants" as const, limitAmount: 500 },
  { bucket: "savings" as const, limitAmount: 5000 },
];
const spend = (amount: number, day: number) => ({ bucket: "needs" as const, amount, occurredAt: `2026-12-${String(day).padStart(2, "0")}T12:00:00Z` });
const check = (transactions: ReturnType<typeof spend>[], today = 16) =>
  spendingMayRunOut({ categories, transactions, cycleStartDate: "2026-12-01", cycleEndDate: "2026-12-31", now: Date.parse(`2026-12-${today}T12:00:00Z`) });

describe("spendingMayRunOut", () => {
  it("warns when the daily pace would use up needs and wants before payday", () => {
    expect(check([spend(800, 1), spend(700, 4), spend(700, 8)])).toBe(true);
  });
  it("stays quiet when spending fits, even after a large rent payment", () => {
    expect(check([spend(1200, 1), spend(100, 4), spend(100, 8)])).toBe(false);
  });
  it("waits for two weeks of logged spending", () => {
    expect(check([spend(900, 8), spend(900, 9)])).toBe(false);
  });
  it("says nothing without spending or once the cycle is over", () => {
    expect(check([])).toBe(false);
    expect(check([spend(2000, 1), spend(900, 2)], 31)).toBe(false);
  });
});
