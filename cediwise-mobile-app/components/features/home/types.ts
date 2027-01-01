import type { BudgetBucket } from "../../../types/budget";
import type { VariableMonth } from "../../../utils/cycleIncome";

export type IncomeTaxSummary = {
  mode: "sources" | "vitals" | "manual";
  gross: number;
  net: number;
  deductions: number;
  totalSsnit: number;
  totalNhifTransfer: number;
  totalPaye: number;
  breakdowns: {
    src: {
      id: string;
      name: string;
      type: string;
      amount: number;
      applyDeductions: boolean;
    };
    taxable: boolean;
    tax: { ssnit: number; nhifTransfer: number; paye: number; netTakeHome: number };
  }[];
};

export type BudgetTotals = {
  monthlyNetIncome: number;
  /** Full net income — budget envelopes use this; recurring does not reduce it. */
  disposableIncome: number;
  /** Active recurring (monthly equivalents) for planning display only. */
  totalRecurringMonthly: number;
  recurringByBucket: Record<BudgetBucket, number>;
  needsLimit: number;
  wantsLimit: number;
  savingsLimit: number;
  spentTotal: number | null;
  /** Flexible envelope left: net income − logged spend this cycle. */
  unspentThisMonth: number | null;
  spentByBucket: Record<BudgetBucket, number | null>;
  /** This month's sums when pay varies. Null on fixed pay. */
  variableMonth: VariableMonth | null;
};
