import type { BudgetBucket, BudgetHistoryCoverage, BudgetTransaction } from "../types/budget";
import type { ExpenseExportFilters, PreparedExpenseExport } from "./expenseHistoryExport";

// Same value as UNCATEGORIZED_CATEGORY_FILTER in expenseHistoryExport (kept local to avoid native imports in tests).
const UNCATEGORIZED = "__cediwise_uncategorized__";

type LocalQuery = ExpenseExportFilters & { userId: string };

/** Month key (YYYY-MM) of an instant in the given IANA time zone. */
function monthKeyIn(instant: string, timeZone: string): string | null {
  const time = Date.parse(instant);
  if (!Number.isFinite(time)) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit" }).formatToParts(time);
    const year = parts.find((p) => p.type === "year")?.value;
    const month = parts.find((p) => p.type === "month")?.value;
    return year && month ? `${year}-${month}` : null;
  } catch {
    return null;
  }
}

/** First month whose every day lies inside the confirmed window (the window may start mid-month). */
function firstFullyCoveredMonth(windowStart: string, timeZone: string): string {
  const key = monthKeyIn(windowStart, timeZone);
  if (!key) return "9999-12";
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone, day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(Date.parse(windowStart));
    const at = (type: string) => parts.find((p) => p.type === type)?.value;
    if (at("day") === "01" && at("hour") === "00" && at("minute") === "00") return key;
  } catch {
    return "9999-12";
  }
  const [year, month] = key.split("-").map(Number);
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
}

/**
 * Export rows from the on-device ledger, using the same filters as the server
 * export. Returns null unless the local history is complete, so an offline export
 * can never silently omit server rows.
 */
export function filterLocalExpenseExportRows(
  transactions: readonly BudgetTransaction[],
  query: LocalQuery,
  coverage: Pick<BudgetHistoryCoverage, "state" | "revision" | "windowStart"> | null | undefined,
  categoryNames: Record<string, string> = {},
): PreparedExpenseExport | null {
  if (!coverage || coverage.revision == null) return null;
  // Offline, every cached row is exported as it is. The export is only flagged complete
  // when the confirmed window covers the requested month; otherwise older rows may be missing.
  const complete = coverage.state === "complete" && !!query.month &&
    query.month >= firstFullyCoveredMonth(coverage.windowStart, query.timeZone);
  const search = query.search.trim().toLowerCase();
  const rows = transactions.filter((row) => {
    if (row.userId !== query.userId) return false;
    if (query.bucket !== "all" && row.bucket !== (query.bucket as BudgetBucket)) return false;
    if (query.month && monthKeyIn(row.occurredAt, query.timeZone) !== query.month) return false;
    if (search && !(row.note ?? "").toLowerCase().includes(search)) return false;
    return true;
  });
  return {
    rows: query.categoryId === UNCATEGORIZED
      ? rows.filter((row) => !row.categoryId && !row.debtId)
      : query.categoryId ? rows.filter((row) => row.categoryId === query.categoryId) : rows,
    revision: coverage.revision,
    categoryNames,
    complete,
  };
}
