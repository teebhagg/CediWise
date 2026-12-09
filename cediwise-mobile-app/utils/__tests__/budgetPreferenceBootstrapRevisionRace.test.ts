/**
 * Repro: bootstrap auto-setup does not retry a stale-revision error (vitals wizard does).
 */

import type { BudgetState } from "@/types/budget";
import type { ProfileVitals } from "@/utils/profileVitals";
import { runBudgetPreferenceBootstrapCore } from "@/utils/budgetPreferenceBootstrapCore";

function vitals(over: Partial<ProfileVitals> = {}): ProfileVitals {
  return {
    setup_completed: true,
    payday_day: 25,
    interests: ["Food"],
    stable_salary: 5000,
    auto_tax: true,
    side_income: 0,
    rent: 0,
    tithe_remittance: 0,
    debt_obligations: 0,
    utilities_mode: "general",
    utilities_total: 0,
    utilities_ecg: 0,
    utilities_water: 0,
    primary_goal: null,
    strategy: "balanced",
    needs_pct: 0.5,
    wants_pct: 0.3,
    savings_pct: 0.2,
    life_stage: "young_professional",
    spending_style: "moderate",
    financial_priority: "balanced",
    income_frequency: "monthly",
    dependents_count: 0,
    profile_version: 1,
    ...over,
  };
}

const emptyState = (over: Partial<BudgetState> = {}): BudgetState => ({
  version: 1,
  userId: "u1",
  updatedAt: "2026-01-01T00:00:00.000Z",
  prefs: { paydayDay: 25, interests: [] },
  cycles: [],
  categories: [],
  incomeSources: [],
  transactions: [],
  ...over,
});


describe("bootstrap auto-setup under a revision race", () => {
  it("retries setupBudget after a stale-revision error", async () => {
    const setupBudget = jest.fn()
      .mockRejectedValueOnce(new Error("Budget state changed while saving; reload the latest state and retry."))
      .mockResolvedValue(undefined);
    const result = await runBudgetPreferenceBootstrapCore({
      isCancelled: () => false,
      inFlightRef: { current: false },
      userId: "u1",
      profileLoading: false,
      vitals: vitals(),
      budgetLoading: false,
      pendingCount: 0,
      state: emptyState(),
      setupBudget,
      addIncomeSource: jest.fn().mockResolvedValue(undefined),
      updateIncomeSource: jest.fn().mockResolvedValue(undefined),
      recalculateBudget: jest.fn().mockResolvedValue(undefined),
      reload: jest.fn().mockResolvedValue(undefined),
    });
    expect(setupBudget).toHaveBeenCalledTimes(2);
    expect(result).toBe("completed");
  });
});
