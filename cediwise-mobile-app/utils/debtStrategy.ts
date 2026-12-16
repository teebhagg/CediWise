/**
 * What-if payoff comparison for reducing-balance debts: interest is charged monthly
 * on what is still owed. Nothing here changes a debt or a budget.
 */
import type { Debt } from "@/types/budget";
import { toPesewas } from "@/utils/debtPayoff";

export type DebtStrategy = "snowball" | "avalanche";
export type StrategyResult = { months: number; interest: number; firstTarget: string };

const MAX_MONTHS = 600;

type Row = { name: string; balance: number; payment: number; rate: number };

/** Monthly rate as a fraction, or null when the debt cannot be compared fairly. */
function monthlyRate(debt: Debt): number | null {
  const rate = debt.interestRate;
  if (debt.loanType !== "reducing_balance" || rate == null || !Number.isFinite(rate) || rate < 0) return null;
  if (debt.repaymentFrequency && debt.repaymentFrequency !== "monthly") return null;
  if (debt.interestRatePeriod === "monthly") return rate / 100;
  if (debt.interestRatePeriod === "annual") return rate / 1200;
  return null;
}

function simulate(rows: Row[], strategy: DebtStrategy, extra: number): StrategyResult | null {
  const order = [...rows].sort((a, b) =>
    strategy === "snowball" ? a.balance - b.balance || b.rate - a.rate : b.rate - a.rate || a.balance - b.balance,
  );
  const open = order.map((row) => ({ ...row }));
  const budget = open.reduce((sum, row) => sum + row.payment, extra);
  let interest = 0;
  for (let month = 1; month <= MAX_MONTHS; month += 1) {
    let left = budget;
    for (const row of open) {
      if (row.balance <= 0) continue;
      const charge = Math.round(row.balance * row.rate);
      interest += charge;
      row.balance += charge;
      const paid = Math.min(row.payment, row.balance, left);
      row.balance -= paid;
      left -= paid;
    }
    // Extra money and payments freed by cleared debts go to the next target.
    for (const row of open) {
      const paid = Math.min(row.balance, left);
      row.balance -= paid;
      left -= paid;
    }
    if (open.every((row) => row.balance <= 0)) {
      return { months: month, interest: interest / 100, firstTarget: order[0].name };
    }
  }
  return null;
}

export function compareDebtStrategies(debts: Debt[], extraMonthly: number) {
  const rows: Row[] = [];
  const excluded: string[] = [];
  for (const debt of debts) {
    if (!debt.isActive || debt.remainingAmount <= 0) continue;
    const rate = monthlyRate(debt);
    const balance = toPesewas(debt.remainingAmount);
    const payment = toPesewas(debt.monthlyPayment);
    if (rate == null || !balance || !payment || payment <= 0) excluded.push(debt.name);
    else rows.push({ name: debt.name, balance, payment, rate });
  }
  const extra = toPesewas(Math.max(0, extraMonthly)) ?? 0;
  const snowball = rows.length ? simulate(rows, "snowball", extra) : null;
  const avalanche = rows.length ? simulate(rows, "avalanche", extra) : null;
  // A winner is named only when every open debt has a comparable cost.
  let cheaper: DebtStrategy | "same" | null = null;
  if (excluded.length === 0 && snowball && avalanche) {
    cheaper = snowball.interest === avalanche.interest ? "same" : snowball.interest < avalanche.interest ? "snowball" : "avalanche";
  }
  return { snowball, avalanche, cheaper, compared: rows.map((row) => row.name), excluded };
}
