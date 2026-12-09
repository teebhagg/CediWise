/**
 * The bootstrap creates a first cycle from vitals when local state has none.
 * If the server already has a cycle, that local write races the first remote
 * hydrate: the enqueue changes the queue mid-hydration ("Budget mutation queue
 * changed during hydration"), hydrate never commits, and the app also queues a
 * cycle the server rejects ("unknown budget cycle"). The bootstrap must wait
 * until the first remote hydrate has settled before writing anything.
 */

import type { BudgetState } from "@/types/budget";
import type { ProfileVitals } from "@/utils/profileVitals";
import { runBudgetPreferenceBootstrapCore } from "@/utils/budgetPreferenceBootstrapCore";

const vitals = (): ProfileVitals => ({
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
  needs_pct: 0.4,
  wants_pct: 0.36,
  savings_pct: 0.24,
  life_stage: "young_professional",
  spending_style: "moderate",
  financial_priority: "balanced",
  income_frequency: "monthly",
  dependents_count: 0,
  profile_version: 1,
});

const emptyState = (): BudgetState => ({
  version: 1,
  userId: "u1",
  updatedAt: "2026-01-01T00:00:00.000Z",
  prefs: { paydayDay: 25, interests: [] },
  cycles: [],
  categories: [],
  incomeSources: [],
  transactions: [],
});

const fns = () => ({
  setupBudget: jest.fn().mockResolvedValue(undefined),
  addIncomeSource: jest.fn().mockResolvedValue(undefined),
  updateIncomeSource: jest.fn().mockResolvedValue(undefined),
  recalculateBudget: jest.fn().mockResolvedValue(undefined),
  reload: jest.fn().mockResolvedValue(undefined),
});

type Input = Parameters<typeof runBudgetPreferenceBootstrapCore>[0];

const input = (extra: Record<string, unknown>, f = fns()) =>
  ({
    isCancelled: () => false,
    inFlightRef: { current: false },
    userId: "u1",
    profileLoading: false,
    vitals: vitals(),
    budgetLoading: false,
    pendingCount: 0,
    state: emptyState(),
    ...f,
    ...extra,
  }) as unknown as Input;

describe("bootstrap vs. first remote hydrate", () => {
  it("writes nothing while the first remote hydrate has not settled", async () => {
    const f = fns();
    const result = await runBudgetPreferenceBootstrapCore(input({ remoteHydrationSettled: false }, f));
    expect(result).toBe("skipped");
    expect(f.addIncomeSource).not.toHaveBeenCalled();
    expect(f.updateIncomeSource).not.toHaveBeenCalled();
    expect(f.setupBudget).not.toHaveBeenCalled();
  });

  it("still creates the first cycle once the remote check has settled with no data", async () => {
    const f = fns();
    const result = await runBudgetPreferenceBootstrapCore(input({ remoteHydrationSettled: true }, f));
    expect(result).toBe("completed");
    expect(f.setupBudget).toHaveBeenCalledTimes(1);
  });
});
