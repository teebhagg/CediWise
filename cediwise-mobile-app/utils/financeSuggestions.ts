/** Budget and debt task suggestions. Pure: same inputs, same output. No AI, no network. */
import { RENT_CATEGORY_NAME } from "@/utils/moneyProjects/rentAdvance";

export type FinanceCategory = {
  id: string;
  name: string;
  limitAmount: number;
  isArchived: boolean;
};

export type FinanceDebt = {
  id: string;
  name: string;
  remainingAmount: number;
  monthlyPayment: number;
  interestRate?: number | null;
  nextPaymentDate?: string | null;
  scheduledPaymentAmount?: number | null;
  isActive: boolean;
};

export type FinanceSuggestionInput = {
  today: string; // YYYY-MM-DD
  cycle: { startDate: string; endDate: string } | null;
  categories: FinanceCategory[];
  spentByCategoryId: Record<string, number>;
  debts: FinanceDebt[];
};

export type FinanceSuggestion =
  | {
      id: string;
      kind: "raise_limit";
      priority: number;
      categoryId: string;
      categoryName: string;
      spent: number;
      currentLimit: number;
      newLimit: number;
      over: boolean;
    }
  | {
      id: string;
      kind: "record_payment";
      priority: number;
      debtId: string;
      debtName: string;
      amount: number;
      reason: "due" | "extra";
    };

export const NEAR_LIMIT_RATIO = 0.8;
export const CYCLE_CUTOFF_DAYS = 3;
export const DUE_WINDOW_DAYS = 3;
const EXTRA_SHARE = 0.1;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

function dayNumber(ymd: string): number | null {
  if (!YMD.test(ymd)) return null;
  const ms = Date.parse(`${ymd}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.round(ms / 86_400_000) : null;
}

const roundUp10 = (n: number) => Math.ceil(n / 10) * 10;
const roundDown10 = (n: number) => Math.floor(n / 10) * 10;

/** Proposed limit: current spend rounded up to ₵10, plus ₵10, never below the current limit plus ₵10. */
export function proposedLimit(spent: number, currentLimit: number): number {
  return Math.max(currentLimit + 10, roundUp10(spent) + 10);
}

/** Extra payment: 10% of the monthly payment, rounded down to ₵10 (at least ₵10), capped at the balance. */
export function extraPaymentAmount(monthlyPayment: number, remaining: number): number | null {
  const base = Math.max(10, roundDown10(monthlyPayment * EXTRA_SHARE));
  const capped = Math.min(base, Math.floor(remaining));
  return capped >= 10 ? capped : null;
}

export function buildFinanceSuggestions(input: FinanceSuggestionInput): FinanceSuggestion[] {
  const out: FinanceSuggestion[] = [];
  const today = dayNumber(input.today);
  const dueDebtIds = new Set<string>();

  // Debt payments due in the next few days.
  if (today !== null) {
    for (const debt of input.debts) {
      if (!debt.isActive || !debt.nextPaymentDate) continue;
      const due = dayNumber(debt.nextPaymentDate);
      if (due === null) continue;
      const diff = due - today;
      const amount = debt.scheduledPaymentAmount ?? debt.monthlyPayment;
      if (diff >= 0 && diff <= DUE_WINDOW_DAYS && amount > 0) {
        dueDebtIds.add(debt.id);
        out.push({
          id: `payment-due:${debt.id}`,
          kind: "record_payment",
          priority: 3,
          debtId: debt.id,
          debtName: debt.name,
          amount: Math.round(amount * 100) / 100,
          reason: "due",
        });
      }
    }
  }

  // Category limits: over, or close to the limit with days still left in the cycle.
  const daysLeft = input.cycle && today !== null ? dayNumber(input.cycle.endDate)! - today : null;
  for (const cat of input.categories) {
    // Reaching or passing the rent advance amount is the aim of that project, not overspending.
    if (cat.isArchived || !(cat.limitAmount > 0) || cat.name === RENT_CATEGORY_NAME) continue;
    const spent = input.spentByCategoryId[cat.id] ?? 0;
    if (spent > cat.limitAmount) {
      out.push({
        id: `limit:${cat.id}`,
        kind: "raise_limit",
        priority: 3,
        categoryId: cat.id,
        categoryName: cat.name,
        spent,
        currentLimit: cat.limitAmount,
        newLimit: proposedLimit(spent, cat.limitAmount),
        over: true,
      });
    } else if (spent >= NEAR_LIMIT_RATIO * cat.limitAmount && daysLeft !== null && daysLeft > CYCLE_CUTOFF_DAYS) {
      out.push({
        id: `limit:${cat.id}`,
        kind: "raise_limit",
        priority: 2,
        categoryId: cat.id,
        categoryName: cat.name,
        spent,
        currentLimit: cat.limitAmount,
        newLimit: proposedLimit(spent, cat.limitAmount),
        over: false,
      });
    }
  }

  // Extra payment on the highest-interest debt, unless a payment is already due on it.
  const withRate = input.debts
    .filter((d) => d.isActive && (d.interestRate ?? 0) > 0 && !dueDebtIds.has(d.id))
    .sort((a, b) => (b.interestRate ?? 0) - (a.interestRate ?? 0));
  if (withRate.length > 0) {
    const top = withRate[0];
    const extra = extraPaymentAmount(top.monthlyPayment, top.remainingAmount);
    if (extra !== null) {
      out.push({
        id: `extra:${top.id}`,
        kind: "record_payment",
        priority: 1,
        debtId: top.id,
        debtName: top.name,
        amount: extra,
        reason: "extra",
      });
    }
  }

  return out.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
}
