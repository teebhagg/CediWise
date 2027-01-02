import type { BudgetMutation, BudgetState } from "@/types/budget";
import { computeLocalCycleTotals } from "@/utils/budgetLocalTotals";
import type { CycleIncomeInput } from "@/utils/cycleIncome";
import { pendingSpendByCycle } from "@/utils/pendingCycleSpend";

/** `usedKnown` is false while neither this phone nor the server has given the month's full spending. */
export type VariableMonthInput = CycleIncomeInput & { usedKnown: boolean };

const NONE: VariableMonthInput[] = [];

/**
 * Varying-pay months as this phone knows them, ready for computeVariableMonths.
 * The server's totals are only used for months whose expenses are not all on the phone,
 * with the changes still waiting to sync (`queued`) added to them.
 */
export function variableMonthInputs(
  budget: BudgetState | null, serverMonths: CycleIncomeInput[], queued: readonly BudgetMutation[] = [],
): VariableMonthInput[] {
  if (!budget?.cycles.some((cycle) => cycle.incomeMode === "variable")) return NONE;
  const pending = pendingSpendByCycle(queued, budget.userId);
  const ordered = [...budget.cycles].sort((a, b) => a.startDate.localeCompare(b.startDate));
  return ordered.flatMap((cycle, index) => {
    if (cycle.incomeMode !== "variable") return [];
    const local = computeLocalCycleTotals(budget.transactions, cycle, budget.historyCoverage);
    const server = serverMonths.find((month) => month.id === cycle.id);
    const waiting = pending.get(cycle.id);
    // Nothing is carried into the first month, or into one that follows a fixed-pay month.
    const startsFresh = ordered[index - 1]?.incomeMode !== "variable";
    return [{
      id: cycle.id, startDate: cycle.startDate, endDate: cycle.endDate, incomeMode: "variable" as const,
      incomeTarget: cycle.incomeTarget ?? 0,
      carriedInConfirmed: cycle.carriedInConfirmed ?? (startsFresh ? 0 : null),
      usedKnown: local !== null || server !== undefined,
      used: local?.total ?? Math.max(0, (server?.used ?? 0) + (waiting?.used ?? 0)),
      entryCount: local ? budget.transactions.filter((row) => row.cycleId === cycle.id).length 
        : Math.max(0, (server?.entryCount ?? 0) + (waiting?.entryCount ?? 0)),
    }];
  });
}
