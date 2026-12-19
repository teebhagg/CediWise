import { readFileSync } from "fs";
import { join } from "path";

import type { RecurringExpense } from "../../types/budget";
import {
  recurringTotalsByBucket,
  sumRecurringMonthlyEquivalent,
} from "../recurringHelpers";

// Owner decision 2026-11-29: recurring expenses plan the budget and never post to the ledger.
const read = (path: string) => readFileSync(join(__dirname, "../..", path), "utf8");

const item = (overrides: Partial<RecurringExpense>) =>
  ({ id: "r", userId: "u", name: "Bill", amount: 120, frequency: "monthly", bucket: "needs",
    startDate: "2026-01-01", isActive: true, autoAllocate: true, ...overrides }) as RecurringExpense;

describe("recurring expenses are plan-only", () => {
  it.each(["stores/recurringExpensesStore.ts", "hooks/useRecurringExpenses.ts", "app/(tabs)/(home,budget,learn,business)/recurring-expenses.tsx", "utils/recurringHelpers.ts"])(
    "%s never writes a ledger transaction",
    (path) => {
      expect(read(path)).not.toMatch(/insert_transaction|addTransaction|budget_transactions|submitBatchTransactions/);
    },
  );

  it("counts each cadence as its monthly equivalent, only between start and end dates", () => {
    const rows = [
      item({ id: "w", frequency: "weekly" }),
      item({ id: "q", frequency: "quarterly", bucket: "wants" }),
      item({ id: "a", frequency: "annually", bucket: "savings" }),
      item({ id: "ended", endDate: "2026-11-30" }),
      item({ id: "future", startDate: "2027-01-01" }),
      item({ id: "paused", isActive: false }),
    ];
    const today = new Date("2026-12-03T12:00:00.000Z");

    expect(recurringTotalsByBucket(rows, today)).toEqual({ needs: 520, wants: 40, savings: 10 });
    expect(sumRecurringMonthlyEquivalent(rows, today)).toBe(570);
  });

  it("still counts a bill on its first and last day", () => {
    const row = item({ startDate: "2026-12-03", endDate: "2026-12-03" });
    expect(sumRecurringMonthlyEquivalent([row], new Date("2026-12-03T12:00:00.000Z"))).toBe(120);
  });
});
