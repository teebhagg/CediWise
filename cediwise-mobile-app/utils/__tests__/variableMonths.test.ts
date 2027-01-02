import type { BudgetCycle, BudgetState, BudgetTransaction } from "@/types/budget";
import { createEmptyBudgetState, replayBudgetMutationIntents } from "../budgetStorage";
import { computeVariableMonths, cyclePay, cyclePayPayload, planningIncomeSources, type CycleIncomeInput } from "../cycleIncome";
import { carriedInForLeftNow } from "../incomePayments";
import { keptMoney } from "../keptMoney";
import { recalculateBudgetFromAllocations } from "../budgetRecalc";
import { variableMonthInputs } from "../variableMonthInputs";

const USER = "11111111-1111-4111-8111-111111111111";
const id = (n: number) => `22222222-2222-4222-8222-22222222222${n}`;
const cycle = (n: number, startDate: string, endDate: string, over: Partial<BudgetCycle> = {}): BudgetCycle => ({
  id: id(n), userId: USER, startDate, endDate, paydayDay: 12, needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2,
  rolloverFromPrevious: { needs: 0, wants: 0, savings: 0 }, reallocationApplied: false, createdAt: "", updatedAt: "", ...over,
});
const spend = (cycleId: string, amount: number): BudgetTransaction => ({
  id: `${cycleId}-${amount}`, userId: USER, cycleId, bucket: "needs", amount, occurredAt: "2026-11-15", createdAt: "", source: "manual",
} as unknown as BudgetTransaction);
const budget = (cycles: BudgetCycle[], transactions: BudgetTransaction[] = []): BudgetState => ({
  ...createEmptyBudgetState(USER), cycles, transactions,
  historyCoverage: { state: "complete", windowStart: "2026-01-01", windowEnd: "2027-12-31" } as BudgetState["historyCoverage"],
});
const salary = [{ id: "s", userId: USER, name: "Salary", type: "primary" as const, amount: 5000, applyDeductions: false, createdAt: "", updatedAt: "" }];

const nov = cycle(1, "2026-11-12", "2026-12-11", cyclePay(1500));
const dec = cycle(2, "2026-12-12", "2027-01-11", cyclePay(1500));

describe("varying-pay months on the phone", () => {
  it("carries unspent money into the next month without waiting for the server", () => {
    const state = budget([dec, nov], [spend(nov.id, 500)]);
    const months = computeVariableMonths(variableMonthInputs(state, []), [
      { receivedOn: "2026-11-12", amountReceived: 900 }, { receivedOn: "2026-12-20", amountReceived: 3000 },
    ]);
    expect(months.map((m) => [m.carriedIn, m.received, m.cycleIncome, m.leftNow])).toEqual([[0, 900, 900, 400], [400, 3000, 1500, 3400]]);
  });

  it("starts from nothing after a fixed-pay month, and uses server totals for months not on the phone", () => {
    const fixed = cycle(1, "2026-11-12", "2026-12-11");
    expect(variableMonthInputs(budget([fixed]), [])).toEqual([]);
    const state = { ...budget([fixed, dec]), historyCoverage: undefined };
    const server = { id: dec.id, used: 250, entryCount: 3 } as CycleIncomeInput;
    expect(variableMonthInputs(state, [server])).toEqual([expect.objectContaining({ carriedInConfirmed: 0, used: 250, entryCount: 3 })]);
  });

  it("says when a month's spending is not known, instead of passing it off as zero", () => {
    const known = (state: BudgetState, server: CycleIncomeInput[]) => variableMonthInputs(state, server).map((m) => m.usedKnown);
    const notOnPhone = { ...budget([dec]), historyCoverage: undefined };
    expect(known(notOnPhone, [])).toEqual([false]);
    expect(known(notOnPhone, [{ id: dec.id, used: 0, entryCount: 0 } as CycleIncomeInput])).toEqual([true]);
    expect(known(budget([dec]), [])).toEqual([true]);
  });

  it("plans around the monthly budget and ignores a salary kept from before", () => {
    expect(planningIncomeSources(salary, null)).toBe(salary);
    expect(planningIncomeSources(salary, cycle(1, "2026-11-12", "2026-12-11"))).toBe(salary);
    expect(planningIncomeSources(salary, dec).map((s) => [s.amount, s.applyDeductions])).toEqual([[1500, false]]);
    const category = { id: id(9), userId: USER, cycleId: id(3), bucket: "needs" as const, name: "Food", limitAmount: 0, isCustom: false,
      parentId: null, sortOrder: 0, suggestedLimit: null, isArchived: false, manualOverride: false, createdAt: "", updatedAt: "" };
    const now = new Date(); const day = (offset: number) => new Date(now.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
    const current = cycle(3, day(-5), day(20), cyclePay(1500));
    const next = recalculateBudgetFromAllocations({ ...budget([current]), incomeSources: salary, categories: [category] });
    expect(next.categories[0].limitAmount).toBe(750);
  });

  it("keeps a month's pay type while its writes wait to sync", () => {
    const write = (payload: Record<string, unknown>) => replayBudgetMutationIntents(budget([dec]), {
      userId: USER, items: [{ id: "q", userId: USER, createdAt: "", retryCount: 0, kind: "upsert_cycle",
        payload: { user_id: USER, start_date: dec.startDate, end_date: dec.endDate, ...payload } }],
    } as never).cycles.find((c) => c.id === payload.id);
    expect(write({ id: dec.id, needs_pct: 0.6 })).toMatchObject({ incomeMode: "variable", incomeTarget: 1500, needsPct: 0.6 });
    expect(write({ id: id(5), ...cyclePayPayload(cyclePay(800, 50)) })).toMatchObject({ incomeTarget: 800, carriedInConfirmed: 50 });
    expect(write({ id: id(6) })).not.toHaveProperty("incomeMode");
  });

  it("turns 'I have this much left' into what was carried in", () => {
    expect(carriedInForLeftNow(100, { received: 3000, used: 3200 })).toBe(300);
    // Logged payments already account for more than this, so an expense is missing instead.
    expect(carriedInForLeftNow(100, { received: 3000, used: 200 })).toBeNull();
  });

  it("asks about kept money only in the first fixed-pay month", () => {
    const first = cycle(3, "2027-01-12", "2027-02-11"); const second = cycle(4, "2027-02-12", "2027-03-11");
    const months = [{ cycleId: nov.id, carriedOut: 400 }, { cycleId: dec.id, carriedOut: 1900 }];
    expect(keptMoney([nov, dec, first], first, months)).toEqual({ cycleId: dec.id, amount: 1900 });
    expect(keptMoney([nov, dec, first, second], second, months)).toBeNull();
    expect(keptMoney([nov, dec], dec, months)).toBeNull();
    expect(keptMoney([dec, first], first, [{ cycleId: dec.id, carriedOut: 0 }])).toBeNull();
  });
});
