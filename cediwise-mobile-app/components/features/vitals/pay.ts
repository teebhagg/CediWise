/** Setup answers about how someone is paid. Pure: no storage, no screens. */
import { budgetStartDay } from "@/utils/cycleIncome";
import { parseAmount } from "@/utils/moneyProjects/rentAdvance";
import type { ProfilePay } from "@/utils/profilePay";
import type { Draft, StepErrors } from "./types";

export const isContract = (draft: Draft) => draft.workType === "contract";
export const isVariablePay = (draft: Draft) => isContract(draft) && draft.incomePattern === "variable";

/**
 * The draft as the budget sums should see it. Varying pay plans around the monthly
 * budget, untaxed, with the month starting today. Use the real draft for saving.
 */
export function draftForPlan(draft: Draft, startDay: number): Draft {
  if (isVariablePay(draft)) {
    return { ...draft, stableSalary: draft.monthlyBudget ?? "", incomeFrequency: "monthly", autoTax: false, paydayDay: startDay };
  }
  return isContract(draft) ? { ...draft, autoTax: draft.taxTreatment === "payroll" } : draft;
}

export const startDayFor = (today: string) => budgetStartDay(today);

/** `askMoneyNow` is off when editing: starting money is then a payment like any other. */
export function incomeErrors(draft: Draft, askMoneyNow: boolean): StepErrors {
  const errors: StepErrors = {};
  if (isContract(draft)) {
    if (!draft.incomePattern) return { incomePattern: "Choose one to continue." };
    if (!draft.taxTreatment) errors.taxTreatment = "Choose one to continue.";
  }
  if (isVariablePay(draft)) {
    if (askMoneyNow && parseAmount(draft.moneyNow ?? "") === null) {
      errors.moneyNow = "Enter an amount. Use 0 if you have none.";
    }
    if (!(parseAmount(draft.monthlyBudget ?? "") ?? 0)) errors.monthlyBudget = "Enter an amount above zero, like 1500.";
    if (draft.lowMonthIncome?.trim() && parseAmount(draft.lowMonthIncome) === null) {
      errors.lowMonthIncome = "Enter an amount, like 900, or leave it empty.";
    }
    return errors;
  }
  if (!(parseFloat(draft.stableSalary.replace(/,/g, "")) > 0)) errors.stableSalary = isContract(draft) ? "Enter your pay" : "Enter your salary";
  if (!Number.isFinite(draft.paydayDay) || draft.paydayDay < 1 || draft.paydayDay > 31) {
    errors.paydayDay = "Select a payday between 1 and 31";
  }
  return errors;
}

/** True when someone plans to live on more than they earn in a low month. */
export function budgetAboveLowMonth(draft: Draft): boolean {
  const low = parseAmount(draft.lowMonthIncome ?? "");
  return low !== null && !!draft.lowMonthIncome?.trim() && (parseAmount(draft.monthlyBudget ?? "") ?? 0) > low;
}

export function draftToPay(draft: Draft): ProfilePay {
  const variable = isVariablePay(draft);
  return {
    work_type: isContract(draft) ? "contract" : "salaried",
    income_pattern: variable ? "variable" : "fixed",
    tax_treatment: isContract(draft) ? draft.taxTreatment ?? null : null,
    monthly_budget_target: variable ? parseAmount(draft.monthlyBudget ?? "") : null,
    low_month_income: variable && draft.lowMonthIncome?.trim() ? parseAmount(draft.lowMonthIncome) : null,
  };
}

export function payToDraft(pay: ProfilePay | undefined): Partial<Draft> {
  if (!pay) return {};
  return {
    workType: pay.work_type,
    incomePattern: pay.work_type === "contract" ? pay.income_pattern : null,
    taxTreatment: pay.tax_treatment,
    monthlyBudget: pay.monthly_budget_target ? String(pay.monthly_budget_target) : "",
    lowMonthIncome: pay.low_month_income == null ? "" : String(pay.low_month_income),
  };
}
