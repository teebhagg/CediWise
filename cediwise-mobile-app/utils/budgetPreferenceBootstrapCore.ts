import type { BudgetState } from "@/types/budget";
import type { ProfileVitals } from "@/utils/profileVitals";
import type { TaxConfig } from "@/utils/taxSync";
import {
  computeIntelligentAllocationFromProfile,
  hasMeaningfulPreferenceSignals,
} from "@/utils/budgetFromPreferences";
import { findPrimaryIncomeSource } from "@/utils/incomeSourceHelpers";
import { retryOnStateRevisionChange } from "@/utils/budgetMutationBase";
import { budgetStartDay } from "@/utils/cycleIncome";
import { variablePayTarget, type ProfilePay } from "@/utils/profilePay";
import { toLocalDateYmd } from "@/utils/recurringHelpers";

export type BudgetPreferenceBootstrapFns = {
  setupBudget: (params: {
    paydayDay: number;
    needsPct?: number;
    wantsPct?: number;
    savingsPct?: number;
    interests?: string[];
    seedCategories?: boolean;
    lifeStage?:
      | "student"
      | "young_professional"
      | "family"
      | "retiree"
      | null;
    skipPlanValidation?: boolean;
    pay?: ProfilePay;
  }) => Promise<void>;
  addIncomeSource: (params: {
    name: string;
    type: "primary" | "side";
    amount: number;
    applyDeductions: boolean;
  }) => Promise<unknown>;
  updateIncomeSource: (
    id: string,
    params: {
      name: string;
      type: "primary" | "side";
      amount: number;
      applyDeductions: boolean;
    }
  ) => Promise<unknown>;
  recalculateBudget: () => Promise<void>;
  reload: () => Promise<void>;
};

export type BudgetPreferenceBootstrapInput = {
  isCancelled: () => boolean;
  /** Prevents overlapping runs (e.g. Strict Mode / rapid dep changes). */
  inFlightRef: { current: boolean };
  userId: string | null | undefined;
  profileLoading: boolean;
  vitals: ProfileVitals | null;
  budgetLoading: boolean;
  pendingCount: number;
  state: BudgetState | null;
  taxConfig?: TaxConfig;
  /**
   * False until the first remote hydrate has read the server (or found it
   * unreachable). Creating a first cycle earlier races that hydrate and can
   * queue a cycle the server rejects. Defaults to true for direct callers.
   */
  remoteHydrationSettled?: boolean;
} & BudgetPreferenceBootstrapFns;

/**
 * Single evaluation of “should we auto-create the first cycle from vitals?”
 * Extracted for exhaustive unit tests without mounting React.
 */
export async function runBudgetPreferenceBootstrapCore(
  input: BudgetPreferenceBootstrapInput
): Promise<"skipped" | "completed" | "error"> {
  const {
    isCancelled,
    inFlightRef,
    userId,
    profileLoading,
    vitals,
    budgetLoading,
    pendingCount,
    state,
    taxConfig,
    remoteHydrationSettled = true,
    setupBudget,
    addIncomeSource,
    updateIncomeSource,
    recalculateBudget,
    reload,
  } = input;

  if (!userId || budgetLoading || profileLoading) return "skipped";
  if (!remoteHydrationSettled) return "skipped";
  if (!vitals?.setup_completed) return "skipped";
  if (pendingCount > 0) return "skipped";
  const cycles = state?.cycles ?? [];
  if (cycles.length !== 0) return "skipped";
  // Pay that varies: plan around the monthly budget. There is no salary or payday to wait for.
  const target = variablePayTarget(vitals.pay);
  if (!target && !hasMeaningfulPreferenceSignals(vitals)) return "skipped";
  if (!target && vitals.stable_salary <= 0) return "skipped";

  const payday = target ? budgetStartDay(toLocalDateYmd(new Date())) : vitals.payday_day ?? state?.prefs?.paydayDay ?? null;
  if (
    payday === null ||
    !Number.isFinite(payday) ||
    payday < 1 ||
    payday > 31
  ) {
    return "skipped";
  }

  if (inFlightRef.current) return "skipped";
  inFlightRef.current = true;
  try {
    const allocation = computeIntelligentAllocationFromProfile(
      target ? { ...vitals, stable_salary: target, auto_tax: false, side_income: 0, income_frequency: "monthly" } : vitals,
      taxConfig,
    );
    const existingPrimary = findPrimaryIncomeSource(state?.incomeSources);
    // Same stale-revision retry the vitals wizard uses: the wizard and this bootstrap can write concurrently.
    const retryWrite = <T,>(run: () => Promise<T>) => retryOnStateRevisionChange(run, 3, reload);
    if (target) {
      // The monthly budget is never saved as income.
    } else if (existingPrimary) {
      await retryWrite(() => updateIncomeSource(existingPrimary.id, {
        name: existingPrimary.name || "Primary income",
        type: "primary",
        amount: vitals.stable_salary,
        applyDeductions: vitals.auto_tax,
      }));
    } else {
      await retryWrite(() => addIncomeSource({
        name: "Primary income",
        type: "primary",
        amount: vitals.stable_salary,
        applyDeductions: vitals.auto_tax,
      }));
    }
    if (isCancelled()) return "skipped";
    await retryWrite(() => setupBudget({
      paydayDay: payday,
      needsPct: allocation.needsPct,
      wantsPct: allocation.wantsPct,
      savingsPct: allocation.savingsPct,
      interests: vitals.interests,
      seedCategories: true,
      lifeStage: vitals.life_stage ?? null,
      // No user is present to correct a seeded plan; the wizard still validates.
      skipPlanValidation: true,
      ...(target ? { pay: vitals.pay } : {}),
    }));
    if (isCancelled()) return "skipped";
    await recalculateBudget();
    await reload();
    return "completed";
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("[Budget] Auto-setup from preferences failed", message, e);
    return "error";
  } finally {
    inFlightRef.current = false;
  }
}
