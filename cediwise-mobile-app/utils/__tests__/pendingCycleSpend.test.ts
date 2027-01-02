import type { BudgetMutation, BudgetState } from "@/types/budget";
import { createEmptyBudgetState } from "../budgetStorage";
import { computeVariableMonths, type CycleIncomeInput } from "../cycleIncome";
import { pendingSpendByCycle } from "../pendingCycleSpend";
import { variableMonthInputs } from "../variableMonthInputs";

const USER = "ama";
let n = 0;
const change = (kind: BudgetMutation["kind"], payload: Record<string, unknown>, over: Partial<BudgetMutation> = {}) =>
  ({ id: `q${(n += 1)}`, userId: USER, createdAt: "", retryCount: 0, kind, payload, ...over }) as BudgetMutation;
const add = (id: string, amount: number) => change("insert_transaction", { id, cycle_id: "nov", amount });
const edit = (id: string, previous_amount: number | undefined, amount: number) => change("update_transaction", { id, cycle_id: "nov", amount, previous_amount });
const remove = (id: string, amount: number, extra = {}) =>
  change("delete_transaction", { id, local_transaction_snapshot: { cycleId: "nov", amount }, ...extra });
/** Changes in the order they were made. The queue keeps the newest first. */
const pending = (...changes: BudgetMutation[]) => pendingSpendByCycle([...changes].reverse(), USER).get("nov") ?? { used: 0, entryCount: 0 };

describe("expense changes waiting to sync", () => {
  it.each([
    ["an added expense", [add("a", 20)], 20, 1],
    ["an edit", [edit("a", 100, 70.1)], -29.9, 0],
    ["two edits of one expense", [edit("a", 100, 70), edit("a", 70, 40)], -60, 0],
    ["an edit, then a delete", [edit("a", 100, 70), remove("a", 70)], -100, -1],
    ["an expense added, edited and deleted", [add("a", 20), edit("a", 20, 30), remove("a", 30)], 0, 0],
    ["a canceled delete", [remove("a", 100, { cancel_requested: true })], 0, 0],
    ["an edit from an older version, without the old amount", [edit("a", undefined, 70)], 0, 0],
    ["a debt payment", [change("record_debt_payment", { budget_transaction_id: "d", cycle_id: "nov", amount: 50 })], 50, 1],
    ["a voided debt payment", [change("void_debt_payment", { budget_transaction_id: "d", cycle_id: "nov", amount: 50 })], -50, 0],
    ["a change the server refused", [{ ...edit("a", 100, 70), terminalOutcome: "not_found" as const }], 0, 0],
    ["another account's change", [{ ...add("a", 20), userId: "kofi" }], 0, 0],
  ])("%s", (_label, changes, used, entryCount) => {
    expect(pending(...changes)).toEqual({ used, entryCount });
  });
});

describe("carry-forward with older months not on the phone", () => {
  const cycle = (id: string, startDate: string, endDate: string) => ({ id, userId: USER, startDate, endDate, incomeMode: "variable", incomeTarget: 1500 });
  const budget = {
    ...createEmptyBudgetState(USER),
    cycles: [cycle("nov", "2026-11-12", "2026-12-11"), cycle("dec", "2026-12-12", "2027-01-11")],
    historyCoverage: { state: "stale", windowStart: "2026-12-01", windowEnd: "2027-01-02" },
  } as unknown as BudgetState;
  const server = [{ id: "nov", used: 500, entryCount: 1 }, { id: "dec", used: 0, entryCount: 0 }] as CycleIncomeInput[];
  const payments = [{ receivedOn: "2026-11-12", amountReceived: 900 }];
  const carried = (...changes: BudgetMutation[]) =>
    computeVariableMonths(variableMonthInputs(budget, server, [...changes].reverse()), payments)[1].carriedIn;

  it("moves the money carried into the next month at once", () => {
    expect(carried()).toBe(400);
    expect(carried(edit("a", 500, 300))).toBe(600);
    expect(carried(remove("a", 500))).toBe(900);
  });

  it("does not count a change twice in a month that is fully on the phone", () => {
    const state = { ...budget, historyCoverage: { ...budget.historyCoverage!, windowStart: "2026-11-01" },
      transactions: [{ id: "a", userId: USER, cycleId: "nov", bucket: "needs", amount: 300 }] } as unknown as BudgetState;
    expect(variableMonthInputs(state, server, [edit("a", 500, 300)])[0]).toMatchObject({ used: 300, entryCount: 1 });
  });
});
