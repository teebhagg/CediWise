import { createEmptyBudgetState, saveBudgetQueue } from "../budgetStorage";
import { runBudgetPreferenceBootstrapCore } from "../budgetPreferenceBootstrapCore";
import { trySyncMutation } from "../budgetSync";
import { budgetStartDay } from "../cycleIncome";
import { readProfilePay, variablePayTarget, type ProfilePay } from "../profilePay";
import { toLocalDateYmd } from "../recurringHelpers";

const userId = "11111111-1111-4111-8111-111111111111";
const cycleId = "22222222-2222-4222-8222-222222222222";
const mockFrom = jest.fn();
jest.mock("../supabase", () => ({
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
    auth: { getSession: async () => ({ data: { session: { user: { id: "11111111-1111-4111-8111-111111111111" }, access_token: "t" } }, error: null }) },
  },
}));
jest.mock("@/stores/debtStore", () => ({ useDebtStore: { getState: () => ({}) } }));

const pay: ProfilePay = { work_type: "contract", income_pattern: "variable", tax_treatment: "none", monthly_budget_target: 1500, low_month_income: null };

describe("sending a varying-pay month", () => {
  const row = { id: cycleId, user_id: userId, start_date: "2026-12-12", end_date: "2027-01-11" };
  const send = async (payload: Record<string, unknown>, payError: { message: string } | null = null) => {
    const upsert = jest.fn().mockResolvedValue({ error: null });
    const eqMode = jest.fn().mockResolvedValue({ error: payError });
    const update = jest.fn(() => ({ eq: () => ({ eq: eqMode }) }));
    mockFrom.mockReturnValue({ upsert, update });
    const mutation = { id: "33333333-3333-4333-8333-333333333333", userId, kind: "upsert_cycle", payload, createdAt: "2026-12-12T00:00:00.000Z", retryCount: 0 };
    await saveBudgetQueue({ version: 1, userId, updatedAt: "", items: [mutation] } as never);
    const result = await trySyncMutation(userId, mutation as never);
    return { upsert, update, eqMode, result };
  };

  it("never puts the pay columns in the upsert, and only changes months that have varying pay", async () => {
    const { upsert, update, eqMode, result } = await send({ ...row, income_target: 1800, carried_in_confirmed: null });
    expect(upsert).toHaveBeenCalledWith(row, { onConflict: "id" });
    expect(update).toHaveBeenCalledWith({ income_target: 1800, carried_in_confirmed: null });
    expect(eqMode).toHaveBeenCalledWith("income_mode", "variable");
    expect(result).toEqual({ ok: true });
  });

  it("sends a salaried month exactly as before", async () => {
    const { upsert, update } = await send(row);
    expect(upsert).toHaveBeenCalledWith(row, { onConflict: "id" });
    expect(update).not.toHaveBeenCalled();
  });

  it("keeps the change waiting when the server refuses it", async () => {
    expect((await send({ ...row, income_target: 1800 }, { message: "offline" })).result).toMatchObject({ ok: false });
  });
});

describe("reading pay settings", () => {
  const answer = (value: unknown) => mockFrom.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: async () => value }) }) });

  it("treats a server without the new columns as having no settings", async () => {
    answer({ data: null, error: { code: "42703", message: "missing" } });
    await expect(readProfilePay(userId)).resolves.toBeUndefined();
  });

  it("does not mistake a failed read for 'no settings'", async () => {
    answer({ data: null, error: { code: "08006", message: "offline" } });
    await expect(readProfilePay(userId)).rejects.toMatchObject({ code: "08006" });
  });

  it("gives a monthly budget only for pay that varies", () => {
    expect(variablePayTarget(pay)).toBe(1500);
    expect(variablePayTarget({ ...pay, income_pattern: "fixed" })).toBeNull();
    expect(variablePayTarget(undefined)).toBeNull();
  });
});

it("rebuilds a varying-pay budget after a reset, without a salary or an income source", async () => {
  const fns = {
    setupBudget: jest.fn().mockResolvedValue(undefined), addIncomeSource: jest.fn(), updateIncomeSource: jest.fn(),
    recalculateBudget: jest.fn().mockResolvedValue(undefined), reload: jest.fn().mockResolvedValue(undefined),
  };
  const state = { ...createEmptyBudgetState(userId), prefs: { paydayDay: 25, interests: [] } };
  await runBudgetPreferenceBootstrapCore({
    isCancelled: () => false, inFlightRef: { current: false }, userId, profileLoading: false, budgetLoading: false, pendingCount: 0,
    state, ...fns,
    vitals: { setup_completed: true, payday_day: null, interests: [], stable_salary: 0, auto_tax: false, side_income: 0, rent: 0, tithe_remittance: 0,
      debt_obligations: 0, utilities_mode: "general", utilities_total: 0, utilities_ecg: 0, utilities_water: 0, primary_goal: null, strategy: "balanced",
      needs_pct: 0.5, wants_pct: 0.3, savings_pct: 0.2, life_stage: null, spending_style: null, financial_priority: null, income_frequency: "monthly",
      dependents_count: 0, profile_version: 1, pay },
  } as never);
  expect(fns.setupBudget).toHaveBeenCalledWith(expect.objectContaining({ pay, paydayDay: budgetStartDay(toLocalDateYmd(new Date())) }));
  expect(fns.addIncomeSource).not.toHaveBeenCalled();
});
