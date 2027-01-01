import { budgetAboveLowMonth, draftForPlan, draftToPay, incomeErrors, isVariablePay, payToDraft } from "../pay";
import type { Draft } from "../types";

const draft = (over: Partial<Draft> = {}): Draft => ({
  step: 0, stableSalary: "", autoTax: true, paydayDay: 25, incomeFrequency: "monthly", lifeStage: null, spendingStyle: null,
  financialPriority: null, interests: [], priorityExpenses: [], selectedTemplate: "smart", recurringExpenses: [], goalType: null,
  goalAmount: "", goalTimeline: "", aiSuggestionsApplied: false, aiCategories: [], aiBudgetSplit: null, ...over,
});
const varying = (over: Partial<Draft> = {}) =>
  draft({ workType: "contract", incomePattern: "variable", taxTreatment: "not_sure", moneyNow: "0", monthlyBudget: "1,500", ...over });

describe("setup answers about pay", () => {
  it("leaves salaried answers, including drafts saved before these questions, exactly as they were", () => {
    const old = draft({ stableSalary: "5000" });
    expect(draftForPlan(old, 1)).toBe(old);
    expect(incomeErrors(old, true)).toEqual({});
    expect(incomeErrors(draft(), true)).toEqual({ stableSalary: "Enter your salary" });
    expect(draftToPay(old)).toEqual({
      work_type: "salaried", income_pattern: "fixed", tax_treatment: null, monthly_budget_target: null, low_month_income: null,
    });
  });

  it("asks for no salary or payday when pay varies, and accepts no money to start", () => {
    expect(incomeErrors(varying({ paydayDay: 0 }), true)).toEqual({});
    expect(Object.keys(incomeErrors(varying({ moneyNow: "", monthlyBudget: "0", taxTreatment: null }), true)).sort())
      .toEqual(["moneyNow", "monthlyBudget", "taxTreatment"]);
    expect(incomeErrors(varying({ moneyNow: "" }), false)).toEqual({});
  });

  it("plans varying pay around the monthly budget, untaxed, from the setup day", () => {
    expect(draftForPlan(varying({ incomeFrequency: "weekly" }), 12)).toMatchObject({
      stableSalary: "1,500", incomeFrequency: "monthly", autoTax: false, paydayDay: 12,
    });
  });

  it("estimates tax on fixed contract pay only when it goes through payroll", () => {
    const fixed = (taxTreatment: Draft["taxTreatment"]) => draft({ workType: "contract", incomePattern: "fixed", taxTreatment, stableSalary: "3000" });
    expect(draftForPlan(fixed("payroll"), 1).autoTax).toBe(true);
    for (const other of ["client_withholds", "none", "not_sure"] as const) expect(draftForPlan(fixed(other), 1).autoTax).toBe(false);
  });

  it("needs to know if contract pay changes before anything else", () => {
    expect(incomeErrors(draft({ workType: "contract" }), true)).toEqual({ incomePattern: "Choose one to continue." });
  });

  it("ignores varying-pay answers left behind by someone who switches back to salary", () => {
    const back = varying({ workType: "salaried", stableSalary: "4000" });
    expect(isVariablePay(back)).toBe(false);
    expect(draftToPay(back)).toMatchObject({ income_pattern: "fixed", monthly_budget_target: null });
  });

  it("warns only when the monthly budget is above a low month that was entered", () => {
    expect(budgetAboveLowMonth(varying())).toBe(false);
    expect(budgetAboveLowMonth(varying({ lowMonthIncome: "900" }))).toBe(true);
    expect(budgetAboveLowMonth(varying({ lowMonthIncome: "2000" }))).toBe(false);
  });

  it("opens saved answers for editing unchanged", () => {
    const pay = draftToPay(varying({ lowMonthIncome: "900" }));
    expect(draftToPay(varying({ monthlyBudget: "", lowMonthIncome: "", ...payToDraft(pay) }))).toEqual(pay);
    expect(payToDraft(undefined)).toEqual({});
  });
});
