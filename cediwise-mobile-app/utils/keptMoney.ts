import type { BudgetCycle } from "@/types/budget";
import type { VariableMonth } from "@/utils/cycleIncome";

/** Money left in the last varying-pay month, when the current month is the first one on fixed pay. */
export function keptMoney(
  cycles: BudgetCycle[],
  activeCycle: BudgetCycle | null,
  months: Pick<VariableMonth, "cycleId" | "carriedOut">[],
): { cycleId: string; amount: number } | null {
  if (!activeCycle || activeCycle.incomeMode === "variable") return null;
  const previous = cycles
    .filter((cycle) => cycle.startDate < activeCycle.startDate)
    .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  const month = months.find((item) => item.cycleId === previous?.id);
  return month && month.carriedOut > 0 ? { cycleId: month.cycleId, amount: month.carriedOut } : null;
}
