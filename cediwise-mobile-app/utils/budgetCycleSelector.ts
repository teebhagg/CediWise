import type { BudgetCycle } from "../types/budget";

function accraCalendarDate(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Accra",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: "year" | "month" | "day") => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Prefer the cycle containing today in Accra; fall back to the nearest past cycle. */
export function selectActiveBudgetCycle(
  cycles: BudgetCycle[],
  asOfDate = accraCalendarDate(new Date()),
): BudgetCycle | null {
  const byNewestStart = (a: BudgetCycle, b: BudgetCycle) =>
    b.startDate.localeCompare(a.startDate) || a.id.localeCompare(b.id);
  const containing = cycles.filter((cycle) => cycle.startDate <= asOfDate && cycle.endDate >= asOfDate);
  if (containing.length) return [...containing].sort(byNewestStart)[0] ?? null;
  const prior = cycles.filter((cycle) => cycle.endDate < asOfDate).sort(byNewestStart);
  if (prior.length) return prior[0] ?? null;
  return [...cycles].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id))[0] ?? null;
}
