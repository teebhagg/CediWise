/** Income facts for people whose pay varies. The sums come from the database, so the AI never works them out. */
export type VariableMonth = {
  cycle_id: string;
  plan_income: number;
  cycle_income: number;
  carried_in: number;
  carried_in_unconfirmed: boolean;
  received: number;
  available: number;
  left_now: number;
};

export function findVariableMonth(state: unknown, cycleId: string): VariableMonth | null {
  const months = (state as { months?: unknown } | null)?.months;
  if (!Array.isArray(months)) return null;
  const row = (months as Record<string, unknown>[]).find((month) => month.cycle_id === cycleId);
  if (!row) return null;
  return {
    cycle_id: cycleId,
    plan_income: Number(row.plan_income) || 0,
    cycle_income: Number(row.cycle_income) || 0,
    carried_in: Number(row.carried_in) || 0,
    carried_in_unconfirmed: row.carried_in_unconfirmed === true,
    received: Number(row.received) || 0,
    available: Number(row.available) || 0,
    left_now: Number(row.left_now) || 0,
  };
}

/** Needs are paid for first, then Wants and Savings in their planned shares. Same rule as the app's fundBuckets. */
export function fundedLimits(month: VariableMonth, split: { needs_pct: number; wants_pct: number; savings_pct: number }) {
  const cents = (value: number) => Math.round(value * 100);
  const income = Math.max(0, cents(month.cycle_income));
  const others = Number(split.wants_pct) + Number(split.savings_pct);
  const needs = others > 0 ? Math.min(income, cents(month.plan_income * Number(split.needs_pct))) : income;
  const rest = income - needs;
  const wants = others > 0 ? Math.round((rest * Number(split.wants_pct)) / others) : 0;
  return { needs: needs / 100, wants: wants / 100, savings: (rest - wants) / 100 };
}

export function variableIncomeLines(month: VariableMonth): string[] {
  const unsure = month.carried_in_unconfirmed ? " (unconfirmed: no expenses were logged the month before)" : "";
  return [
    `Pay varies: no salary and no payday. Monthly budget:${month.plan_income.toFixed(2)} | Received this budget month:${month.received.toFixed(2)} | Carried in from before:${month.carried_in.toFixed(2)}${unsure} | Money left now:${month.left_now.toFixed(2)}`,
    "Money left is kept for slow months. Never call the monthly budget income, and never estimate this person's tax.",
  ];
}
