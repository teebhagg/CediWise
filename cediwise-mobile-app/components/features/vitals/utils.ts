import { computeIntelligentAllocation } from "@/calculators/budget-intelligence";
import {
  computeGhanaTax2026Monthly,
  type GhanaTaxBreakdown,
} from "@/utils/ghanaTax";
import type { RecurringExpense as StoreRecurringExpense } from "@/types/budget";
import type { TaxConfig } from "@/utils/taxSync";
import type {
  PersonalizationStrategy,
  ProfileVitals,
} from "@/utils/profileVitals";

import { BUDGET_TEMPLATE_LIST } from "./budgetTemplates";
import { payToDraft } from "./pay";
import type { BudgetTemplateKey, Draft, IncomeFrequency } from "./types";

export const DEFAULT_MIN_LIVING_BUFFER = 600;

/** Convert pay-period amount to monthly equivalent. */
export function toMonthlySalary(
  amount: number,
  frequency: IncomeFrequency,
): number {
  if (amount <= 0) return 0;
  switch (frequency) {
    case "weekly":
      return amount * (52 / 12); // ~4.33
    case "bi_weekly":
      return amount * (26 / 12); // ~2.17
    case "monthly":
    default:
      return amount;
  }
}

/** Convert stored monthly gross salary back to the wizard's pay-period amount. */
export function fromMonthlySalary(amount: number, frequency: IncomeFrequency): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  switch (frequency) {
    case "weekly": return amount * (12 / 52);
    case "bi_weekly": return amount * (12 / 26);
    default: return amount;
  }
}

export function toMoney(value: string): number {
  const n = parseFloat(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function clampDay(value: string): number | null {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n)) return null;
  return Math.max(1, Math.min(31, n));
}

/**
 * Legacy 3-tier strategy (used when no extended profile data).
 * Kept for backward compatibility.
 */
export function computeStrategy(params: {
  stableSalary: number;
  autoTax: boolean;
  sideIncome: number;
  rent: number;
  titheRemittance: number;
  debtObligations: number;
  utilitiesTotal: number;
  livingBuffer?: number;
  taxConfig?: TaxConfig;
}): {
  strategy: PersonalizationStrategy;
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
  netIncome: number;
  fixedCosts: number;
} {
  const livingBuffer =
    typeof params.livingBuffer === "number" && params.livingBuffer >= 0
      ? params.livingBuffer
      : DEFAULT_MIN_LIVING_BUFFER;
  const salaryNet = params.autoTax
    ? computeGhanaTax2026Monthly(params.stableSalary, params.taxConfig).netTakeHome
    : params.stableSalary;
  const netIncome = Math.max(0, salaryNet + params.sideIncome);
  const fixedCosts = Math.max(
    0,
    params.rent +
      params.titheRemittance +
      params.debtObligations +
      params.utilitiesTotal +
      livingBuffer,
  );
  const ratio = netIncome > 0 ? fixedCosts / netIncome : 1;

  if (ratio > 0.75) {
    return {
      strategy: "survival",
      needsPct: 0.9,
      wantsPct: 0.1,
      savingsPct: 0.0,
      netIncome,
      fixedCosts,
    };
  }
  if (ratio < 0.35) {
    return {
      strategy: "aggressive",
      needsPct: 0.4,
      wantsPct: 0.2,
      savingsPct: 0.4,
      netIncome,
      fixedCosts,
    };
  }
  return {
    strategy: "balanced",
    needsPct: 0.5,
    wantsPct: 0.3,
    savingsPct: 0.2,
    netIncome,
    fixedCosts,
  };
}

/**
 * Intelligent multi-factor allocation using life stage, financial priority,
 * spending style, dependents, and debt pressure. Use when extended profile exists.
 */
export function computeIntelligentStrategy(profile: {
  stableSalary: number;
  autoTax: boolean;
  sideIncome: number;
  rent: number;
  titheRemittance: number;
  debtObligations: number;
  utilitiesTotal: number;
  livingBuffer?: number;
  lifeStage?: "student" | "young_professional" | "family" | "retiree" | null;
  dependentsCount?: number;
  incomeFrequency?: "weekly" | "bi_weekly" | "monthly";
  spendingStyle?: "conservative" | "moderate" | "liberal" | null;
  financialPriority?:
    | "debt_payoff"
    | "savings_growth"
    | "lifestyle"
    | "balanced"
    | null;
  taxConfig?: TaxConfig;
}): {
  strategy: PersonalizationStrategy;
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
  netIncome: number;
  fixedCosts: number;
  reasoning: string[];
} {
  const hasExtendedProfile =
    profile.lifeStage != null ||
    profile.financialPriority != null ||
    profile.spendingStyle != null ||
    (profile.dependentsCount ?? 0) > 0;

  if (!hasExtendedProfile) {
    const legacy = computeStrategy(profile);
    return {
      ...legacy,
      strategy: legacy.strategy,
      reasoning: ["Standard allocation based on fixed cost ratio."],
    };
  }

  const result = computeIntelligentAllocation({
    stableSalary: profile.stableSalary,
    applyTax: profile.autoTax,
    sideIncome: profile.sideIncome,
    rent: profile.rent,
    titheRemittance: profile.titheRemittance,
    debtObligations: profile.debtObligations,
    utilitiesTotal: profile.utilitiesTotal,
    livingBuffer: profile.livingBuffer,
    lifeStage: profile.lifeStage ?? undefined,
    dependentsCount: profile.dependentsCount ?? 0,
    incomeFrequency: profile.incomeFrequency,
    spendingStyle: profile.spendingStyle ?? undefined,
    financialPriority: profile.financialPriority ?? undefined,
    taxConfig: profile.taxConfig,
  });

  return {
    strategy: result.strategy === "custom" ? "balanced" : result.strategy,
    needsPct: result.allocation.needsPct,
    wantsPct: result.allocation.wantsPct,
    savingsPct: result.allocation.savingsPct,
    netIncome: result.netIncome,
    fixedCosts: result.fixedCosts,
    reasoning: result.reasoning,
  };
}

export function strategyToPercents(strategy: PersonalizationStrategy): {
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
} {
  if (strategy === "survival")
    return { needsPct: 0.9, wantsPct: 0.1, savingsPct: 0.0 };
  if (strategy === "aggressive")
    return { needsPct: 0.4, wantsPct: 0.2, savingsPct: 0.4 };
  return { needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2 };
}

export function getNetPreview(
  stableSalary: string,
  incomeFrequency: IncomeFrequency = "monthly",
  taxConfig?: TaxConfig,
): GhanaTaxBreakdown | null {
  const amount = toMoney(stableSalary);
  if (amount <= 0) return null;
  const monthly = toMonthlySalary(amount, incomeFrequency);
  return computeGhanaTax2026Monthly(monthly, taxConfig);
}

/** Monthly income used for AI suggestions and budget caps (net when auto-tax is on). */
export function getMonthlyBudgetIncome(
  stableSalary: string,
  incomeFrequency: IncomeFrequency,
  autoTax: boolean,
  taxConfig?: TaxConfig,
): number {
  const gross = toMonthlySalary(toMoney(stableSalary), incomeFrequency);
  if (gross <= 0) return 0;
  if (!autoTax) return gross;
  const preview = getNetPreview(stableSalary, incomeFrequency, taxConfig);
  return preview?.netTakeHome ?? gross;
}

/**
 * Infer the closest named budget template from stored percentage values.
 * Returns "smart" if no named template matches within a 0.1% tolerance.
 */
export function inferTemplateFromPercentages(
  needsPct: number | null,
  wantsPct: number | null,
  savingsPct: number | null,
): BudgetTemplateKey {
  if (needsPct == null || wantsPct == null || savingsPct == null)
    return "smart";
  for (const tmpl of BUDGET_TEMPLATE_LIST) {
    if (tmpl.needsPct == null) continue; // skip "smart"
    if (
      Math.abs(tmpl.needsPct - needsPct) < 0.001 &&
      Math.abs(tmpl.wantsPct! - wantsPct) < 0.001 &&
      Math.abs(tmpl.savingsPct! - savingsPct) < 0.001
    ) {
      return tmpl.key;
    }
  }
  return "smart";
}

/** Map persisted recurring rows into vitals wizard lines (needs/wants only). */
export function recurringStoreToWizardLines(
  rows: StoreRecurringExpense[],
): Draft["recurringExpenses"] {
  const today = new Date().toISOString().slice(0, 10);
  return rows
    .filter(
      (e) =>
        e.isActive &&
        (!e.endDate || e.endDate >= today) &&
        (!e.startDate || e.startDate <= today),
    )
    .filter((e) => e.bucket === "needs" || e.bucket === "wants")
    .map((e) => ({
      id: e.id,
      name: e.name,
      bucket: e.bucket === "needs" ? "needs" : "wants",
      amount: String(e.amount),
      frequency: e.frequency,
      categoryId: e.categoryId,
      autoAllocate: e.autoAllocate,
    }));
}

/**
 * Map a stored ProfileVitals record back to an editable Draft for the wizard.
 * stable_salary is used directly (it is stored as a monthly figure).
 * Recurring lines hydrate from the recurring expenses store when provided.
 */
export function vitalsToInitialDraft(
  vitals: ProfileVitals,
  options?: { recurringFromStore?: StoreRecurringExpense[] },
): Draft {
  const recurringExpenses =
    options?.recurringFromStore && options.recurringFromStore.length > 0
      ? recurringStoreToWizardLines(options.recurringFromStore)
      : [];

  return {
    ...payToDraft(vitals.pay),
    step: 0,
    stableSalary: vitals.stable_salary > 0
      ? String(fromMonthlySalary(vitals.stable_salary, vitals.income_frequency))
      : "",
    autoTax: vitals.auto_tax,
    paydayDay: vitals.payday_day ?? 1,
    incomeFrequency: vitals.income_frequency,
    lifeStage: vitals.life_stage ?? null,
    spendingStyle: vitals.spending_style ?? null,
    financialPriority: vitals.financial_priority ?? null,
    interests: vitals.interests ?? [],
    priorityExpenses: [],
    selectedTemplate: inferTemplateFromPercentages(
      vitals.needs_pct,
      vitals.wants_pct,
      vitals.savings_pct,
    ),
    recurringExpenses,
    goalType: vitals.primary_goal ?? null,
    goalAmount: "",
    goalTimeline: "",
    aiSuggestionsApplied: false,
    aiCategories: [],
    aiBudgetSplit: null,
    customBudgetSplit: inferTemplateFromPercentages(vitals.needs_pct, vitals.wants_pct, vitals.savings_pct) === "smart" &&
      vitals.needs_pct != null && vitals.wants_pct != null && vitals.savings_pct != null
      ? { needsPct: vitals.needs_pct, wantsPct: vitals.wants_pct, savingsPct: vitals.savings_pct }
      : null,
  };
}
