/**
 * Income for a budget month, for fixed and varying pay. Pure: no storage, no screens.
 * `planIncome` is what the month is planned around. `cycleIncome` is the money that is
 * really there to spend. They only differ when pay varies.
 * Design: docs/superpowers/specs/2027-01-01-contract-worker-income-design.md
 */
import type { BudgetCycle, IncomeSource } from "../types/budget";
import { getMonthlyNetIncome } from "./incomeCalculations";
import type { TaxConfig } from "./taxSync";

const cents = (amount: number) => Math.round(amount * 100);

export type IncomeMode = "fixed" | "variable";
export type CycleIncome = { planIncome: number; cycleIncome: number };

export type CycleIncomeInput = {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD, included
  incomeMode: IncomeMode;
  /** The monthly budget for this month. Null when pay is fixed. */
  incomeTarget: number | null;
  /** What the user said was left from the month before. Replaces the worked-out amount. */
  carriedInConfirmed: number | null;
  /** All budget entries in the month, including money put into savings. */
  used: number;
  entryCount: number;
};

/** Starting money counts as a payment on the day it was entered. */
export type IncomePaymentInput = { receivedOn: string; amountReceived: number };

export type VariableMonth = CycleIncome & {
  cycleId: string;
  carriedIn: number;
  /** Nothing was logged the month before, so what was left is a guess until the user confirms it. */
  carriedInUnconfirmed: boolean;
  received: number;
  available: number;
  buffer: number;
  used: number;
  /** Below zero when more was spent than came in. */
  leftNow: number;
  carriedOut: number;
};

type CyclePay = Pick<BudgetCycle, "incomeMode" | "incomeTarget" | "carriedInConfirmed">;

/** Pay fields for a new or saved month. Empty when pay is fixed. */
export function cyclePay(target: number | null | undefined, carriedInConfirmed?: number | null): CyclePay {
  return target && target > 0 ? { incomeMode: "variable", incomeTarget: target, carriedInConfirmed: carriedInConfirmed ?? null } : {};
}

/** The same fields as they are sent. Every write of a varying-pay month carries them, so none is lost when writes merge. */
export function cyclePayPayload(cycle: CyclePay): { income_target?: number; carried_in_confirmed?: number | null } {
  return cycle.incomeMode === "variable"
    ? { income_target: cycle.incomeTarget, carried_in_confirmed: cycle.carriedInConfirmed ?? null }
    : {};
}

/**
 * Income to plan a month around. When pay varies this is the monthly budget, shown to the
 * planning code as one untaxed source. Never save it: it is not money received.
 */
export function planningIncomeSources(
  sources: IncomeSource[],
  cycle: CyclePay | null | undefined,
): IncomeSource[] {
  if (cycle?.incomeMode !== "variable") return sources;
  return [{
    id: "monthly-budget", userId: "", name: "Monthly budget", type: "primary",
    amount: cycle.incomeTarget ?? 0, applyDeductions: false, createdAt: "", updatedAt: "",
  }];
}

export function fixedCycleIncome(incomeSources: IncomeSource[], taxConfig?: TaxConfig): CycleIncome {
  const net = getMonthlyNetIncome(incomeSources, taxConfig);
  return { planIncome: net, cycleIncome: net };
}

/**
 * Works out every varying-pay month from the first one on, carrying unspent money forward.
 * Pass all cycles: a fixed-pay month in between ends the carry.
 */
export function computeVariableMonths(cycles: CycleIncomeInput[], payments: IncomePaymentInput[]): VariableMonth[] {
  const ordered = [...cycles].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const months: VariableMonth[] = [];
  let carried = 0;
  let previousUnlogged = false;

  for (const cycle of ordered) {
    if (cycle.incomeMode !== "variable") {
      carried = 0;
      previousUnlogged = false;
      continue;
    }
    const confirmed = cycle.carriedInConfirmed;
    const carriedIn = confirmed === null ? carried : cents(confirmed);
    const received = payments
      .filter((payment) => payment.receivedOn >= cycle.startDate && payment.receivedOn <= cycle.endDate)
      .reduce((sum, payment) => sum + cents(payment.amountReceived), 0);
    const plan = cents(cycle.incomeTarget ?? 0);
    const available = carriedIn + received;
    const thisMonth = Math.min(plan, available);
    const used = cents(cycle.used);
    const leftNow = available - used;
    const carriedOut = Math.max(0, leftNow);

    months.push({
      cycleId: cycle.id,
      planIncome: plan / 100,
      cycleIncome: thisMonth / 100,
      carriedIn: carriedIn / 100,
      carriedInUnconfirmed: confirmed === null && previousUnlogged && carriedIn > 0,
      received: received / 100,
      available: available / 100,
      buffer: (available - thisMonth) / 100,
      used: used / 100,
      leftNow: leftNow / 100,
      carriedOut: carriedOut / 100,
    });
    carried = carriedOut;
    previousUnlogged = cycle.entryCount === 0;
  }
  return months;
}

/** Shares the money that has come in: Needs first, then Wants and Savings in their planned proportions. */
export function fundBuckets(
  cycleIncome: number,
  planIncome: number,
  split: { needsPct: number; wantsPct: number; savingsPct: number },
): { needs: number; wants: number; savings: number } {
  const income = Math.max(0, cents(cycleIncome));
  const otherPct = split.wantsPct + split.savingsPct;
  const needs = otherPct > 0 ? Math.min(income, cents(planIncome * split.needsPct)) : income;
  const rest = income - needs;
  const wants = otherPct > 0 ? Math.round((rest * split.wantsPct) / otherPct) : 0;
  return { needs: needs / 100, wants: wants / 100, savings: (rest - wants) / 100 };
}

/** How many weeks the money left lasts at the monthly budget. Null without a monthly budget. */
export function weeksCovered(leftNow: number, planIncome: number): number | null {
  if (!(planIncome > 0)) return null;
  return Math.max(0, leftNow) / ((planIncome * 12) / 52);
}

/** Budget months start on the setup day. 28 is the latest day every month has. */
export function budgetStartDay(setupDate: string): number {
  return Math.min(28, Number(setupDate.slice(8, 10)));
}
