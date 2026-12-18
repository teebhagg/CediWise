import type { BudgetBucket, BudgetCycle, BudgetTransaction } from "../types/budget";
import type { PageCursor } from "./cursorPagination";
import { selectActiveBudgetCycle } from "./budgetCycleSelector";
import { supabase } from "./supabase";

export type BudgetHistoryWindow = {
  windowStart: string;
  windowEnd: string;
  cycleIds: string[];
};

export type BudgetHistoryPage = {
  revision: string;
  rows: BudgetTransaction[];
  nextCursor: PageCursor | null;
  hasMore: boolean;
  request: {
    expectedRevision: string | null;
    cursor: PageCursor | null;
    search: string | null;
    bucket: BudgetBucket | null;
    cycleId: string | null;
    windowStart: string | null;
    windowEnd: string | null;
    monthStart: string | null;
    monthEnd: string | null;
    timeZone: string;
  };
};

export type BudgetHistoryPageArgs = {
  expectedRevision?: string;
  cursor?: PageCursor | null;
  pageSize?: number;
  search?: string | null;
  bucket?: BudgetBucket | null;
  cycleId?: string | null;
  windowStart?: string | null;
  windowEnd?: string | null;
  monthStart?: string | null;
  monthEnd?: string | null;
  timeZone: string;
  /** Read through the paid-only export RPC. Server rejects non-entitled users. */
  forExport?: boolean;
};

export type BudgetHistorySetup = {
  revision: string;
  cycles: Record<string, unknown>[];
  categories: Record<string, unknown>[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const BUCKETS = new Set(["needs", "wants", "savings"]);
function validDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
function validInstant(value: string): boolean {
  return ISO_INSTANT.test(value) && Number.isFinite(Date.parse(value));
}

function validTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format(0);
    return true;
  } catch {
    return false;
  }
}

function asRevision(value: unknown): string {
  const revision = String(value ?? "");
  if (!/^\d+$/.test(revision)) throw new TypeError("Invalid budget history revision");
  return revision;
}

function assertExpectedRevision(actual: string, expected: string | undefined): void {
  if (expected != null && actual !== expected) {
    const error = new Error("Budget history revision changed") as Error & { code: string };
    error.code = "40001";
    throw error;
  }
}

export function mapBudgetHistoryRow(value: unknown): BudgetTransaction {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("Invalid budget history row");
  }
  const row = value as Record<string, unknown>;
  const id = String(row.id ?? "");
  const userId = String(row.user_id ?? "");
  const cycleId = String(row.cycle_id ?? "");
  const occurredAt = String(row.occurred_at ?? "");
  const categoryId = row.category_id == null ? null : String(row.category_id);
  const debtId = row.debt_id == null ? null : String(row.debt_id);
  if (!UUID.test(id) || !UUID.test(userId) || !UUID.test(cycleId) || !Number.isFinite(Date.parse(occurredAt))) {
    throw new TypeError("Invalid budget history row identity or timestamp");
  }
  if ((categoryId !== null && !UUID.test(categoryId)) || (debtId !== null && !UUID.test(debtId))) {
    throw new TypeError("Invalid budget history nullable relation ID");
  }
  const rawAmount = typeof row.amount === "number" ? row.amount : Number(row.amount);
  const bucket = BUCKETS.has(String(row.bucket)) ? String(row.bucket) as BudgetBucket : "needs";
  const source = row.source === "sms_webhook" ? "sms_webhook" : "manual";
  return {
    id,
    userId,
    cycleId,
    bucket,
    categoryId,
    amount: Number.isFinite(rawAmount) ? Math.max(0, rawAmount) : 0,
    note: row.note == null ? undefined : String(row.note),
    occurredAt,
    source,
    debtId,
    createdAt: String(row.created_at ?? occurredAt),
    ...(Number.isSafeInteger(Number(row.version)) && Number(row.version) > 0 ? { version: Number(row.version) } : {}),
  };
}

export function validateBudgetHistoryPageArgs(args: BudgetHistoryPageArgs): void {
  if (!validTimeZone(args.timeZone)) throw new TypeError("Invalid budget history time zone");
  if (args.expectedRevision != null && !/^\d+$/.test(args.expectedRevision)) {
    throw new TypeError("Invalid budget history revision");
  }
  if (args.pageSize != null && (!Number.isInteger(args.pageSize) || args.pageSize < 1 || args.pageSize > 500)) {
    throw new TypeError("Budget history page size must be between 1 and 500");
  }
  if (args.search != null && (args.search.length > 200 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(args.search))) {
    throw new TypeError("Invalid budget history search");
  }
  if (args.bucket != null && !BUCKETS.has(args.bucket)) throw new TypeError("Invalid budget bucket");
  if (args.cycleId != null && !UUID.test(args.cycleId)) throw new TypeError("Invalid budget cycle ID");
  if ((args.windowStart == null) !== (args.windowEnd == null)) throw new TypeError("History window needs both bounds");
  if (args.windowStart && (!validInstant(args.windowStart) || !validInstant(args.windowEnd!) || Date.parse(args.windowStart) >= Date.parse(args.windowEnd!))) {
    throw new TypeError("Invalid budget history window");
  }
  if ((args.monthStart == null) !== (args.monthEnd == null)) throw new TypeError("Month filter needs both bounds");
  if (args.monthStart && (!validDate(args.monthStart) || !validDate(args.monthEnd!) || args.monthStart >= args.monthEnd!)) {
    throw new TypeError("Invalid budget history month filter");
  }
  if (args.cursor && (!validInstant(args.cursor.value) || !UUID.test(args.cursor.id) || !args.expectedRevision)) {
    throw new TypeError("History cursor requires a valid timestamp, ID and revision");
  }
}

export async function readBudgetHistoryPage(args: BudgetHistoryPageArgs): Promise<BudgetHistoryPage> {
  validateBudgetHistoryPageArgs(args);
  if (!supabase) throw new Error("Budget history service is unavailable");
  const { data, error } = await supabase.rpc(args.forExport ? "read_budget_history_export_page" : "read_budget_history_page", {
    p_expected_revision: args.expectedRevision ?? null,
    p_cursor_occurred_at: args.cursor?.value ?? null,
    p_cursor_id: args.cursor?.id ?? null,
    p_page_size: args.pageSize ?? 100,
    p_search: args.search ?? null,
    p_bucket: args.bucket ?? null,
    p_cycle_id: args.cycleId ?? null,
    p_window_start: args.windowStart ?? null,
    p_window_end: args.windowEnd ?? null,
    p_month_start: args.monthStart ?? null,
    p_month_end: args.monthEnd ?? null,
    p_time_zone: args.timeZone,
  });
  if (error) {
    if (args.forExport && error.message === "expense_export_not_available") {
      throw new Error("CSV export is available on paid plans. Upgrade to export your expenses.");
    }
    throw error;
  }
  const record = Array.isArray(data) ? data[0] : data;
  if (!record || typeof record !== "object") throw new TypeError("Empty budget history response");
  const result = record as Record<string, unknown>;
  if (!Array.isArray(result.rows)) throw new TypeError("Invalid budget history rows");
  const rows = result.rows.map(mapBudgetHistoryRow);
  if (typeof result.has_more !== "boolean") throw new TypeError("Invalid budget history continuation flag");
  const hasMore = result.has_more;
  let nextCursor: PageCursor | null = null;
  if (result.next_cursor != null) {
    const cursor = result.next_cursor as Record<string, unknown>;
    const value = String(cursor.occurred_at ?? "");
    const id = String(cursor.id ?? "");
    if (!validInstant(value) || !UUID.test(id)) throw new TypeError("Invalid server history cursor");
    nextCursor = { value, id };
  }
  if ((hasMore && (!nextCursor || rows.length === 0)) || (!hasMore && nextCursor)) {
    throw new TypeError("Incomplete budget history page");
  }
  const revision = asRevision(result.revision);
  assertExpectedRevision(revision, args.expectedRevision);
  return {
    revision,
    rows,
    nextCursor,
    hasMore,
    request: {
      expectedRevision: args.expectedRevision ?? null,
      cursor: args.cursor ?? null,
      search: args.search ?? null,
      bucket: args.bucket ?? null,
      cycleId: args.cycleId ?? null,
      windowStart: args.windowStart ?? null,
      windowEnd: args.windowEnd ?? null,
      monthStart: args.monthStart ?? null,
      monthEnd: args.monthEnd ?? null,
      timeZone: args.timeZone,
    },
  };
}

export async function readBudgetHistoryRevision(expectedRevision?: string): Promise<string> {
  if (expectedRevision != null && !/^\d+$/.test(expectedRevision)) throw new TypeError("Invalid budget history revision");
  if (!supabase) throw new Error("Budget history service is unavailable");
  const { data, error } = await supabase.rpc("read_budget_history_revision", {
    p_expected_revision: expectedRevision ?? null,
  });
  if (error) throw error;
  return asRevision(data);
}

export type BudgetHistoryMonthTotals = { revision: string; total: number; count: number };

export async function readBudgetHistoryMonths(args: {
  expectedRevision: string;
  search?: string | null;
  bucket?: BudgetBucket | "all";
  timeZone: string;
}): Promise<{ revision: string; months: string[] }> {
  if (!/^\d+$/.test(args.expectedRevision) || !validTimeZone(args.timeZone) ||
      (args.search != null && args.search.length > 200)) {
    throw new TypeError("Invalid budget history month query");
  }
  if (!supabase) throw new Error("Budget history service is unavailable");
  const { data, error } = await supabase.rpc("read_budget_history_months", {
    p_expected_revision: args.expectedRevision,
    p_search: args.search?.trim() || null,
    p_bucket: args.bucket && args.bucket !== "all" ? args.bucket : null,
    p_time_zone: args.timeZone,
  });
  if (error) throw error;
  const value = Array.isArray(data) ? data[0] : data;
  if (!value || typeof value !== "object") throw new TypeError("Empty budget history months response");
  const result = value as Record<string, unknown>;
  const revision = asRevision(result.revision);
  assertExpectedRevision(revision, args.expectedRevision);
  if (!Array.isArray(result.months) ||
      result.months.some((month) => typeof month !== "string" || !DATE.test(month) || !month.endsWith("-01"))) {
    throw new TypeError("Invalid budget history months response");
  }
  return { revision, months: result.months as string[] };
}

export async function readBudgetMonthTotals(args: {
  monthStart: string;
  expectedRevision: string;
  search?: string | null;
  bucket?: BudgetBucket | "all";
  timeZone: string;
}): Promise<BudgetHistoryMonthTotals> {
  if (!validDate(args.monthStart) || !args.monthStart.endsWith("-01") ||
      !/^\d+$/.test(args.expectedRevision) || !validTimeZone(args.timeZone) ||
      (args.search != null && args.search.length > 200)) {
    throw new TypeError("Invalid budget month totals query");
  }
  if (!supabase) throw new Error("Budget history service is unavailable");
  const { data, error } = await supabase.rpc("read_budget_month_totals", {
    p_month: args.monthStart,
    p_expected_revision: args.expectedRevision,
    p_search: args.search?.trim() || null,
    p_bucket: args.bucket && args.bucket !== "all" ? args.bucket : null,
    p_time_zone: args.timeZone,
  });
  if (error) throw error;
  const value = Array.isArray(data) ? data[0] : data;
  if (!value || typeof value !== "object") throw new TypeError("Empty budget month totals response");
  const result = value as Record<string, unknown>;
  const revision = asRevision(result.revision);
  const total = typeof result.total === "number" ? result.total : Number(result.total);
  const count = typeof result.count === "number" ? result.count : Number(result.count);
  assertExpectedRevision(revision, args.expectedRevision);
  if (!Number.isFinite(total) || total < 0 || !Number.isSafeInteger(count) || count < 0) {
    throw new TypeError("Invalid budget month totals response");
  }
  return { revision, total, count };
}

/** Resolve a paged-only transaction through an owner- and revision-bound ID lookup. */
export async function readBudgetHistoryRows(userId: string, ids: readonly string[]): Promise<BudgetTransaction[]> {
  if (!UUID.test(userId) || ids.length === 0 || ids.length > 500 || ids.some((id) => !UUID.test(id))) {
    throw new TypeError("Budget history lookup requires a user and at most 500 valid transaction IDs");
  }
  if (!supabase) throw new Error("Budget history service is unavailable");
  const { data: revisionData, error: revisionError } = await supabase.rpc("read_budget_history_revision", {
    p_expected_revision: null,
  });
  if (revisionError) throw revisionError;
  const revision = asRevision(revisionData);
  const { data, error } = await supabase.rpc("read_budget_history_rows", {
    p_expected_revision: revision,
    p_ids: [...ids],
  });
  if (error) throw error;
  const record = Array.isArray(data) ? data[0] : data;
  if (!record || typeof record !== "object" || String((record as Record<string, unknown>).revision) !== revision ||
      !Array.isArray((record as Record<string, unknown>).rows)) {
    throw new TypeError("Budget history lookup returned an invalid revision-bound response");
  }
  const requested = new Set(ids);
  const rows = ((record as Record<string, unknown>).rows as unknown[]).map(mapBudgetHistoryRow);
  if (rows.some((row) => row.userId !== userId || !requested.has(row.id)) || new Set(rows.map((row) => row.id)).size !== rows.length) {
    throw new TypeError("Budget history lookup returned rows outside the requested account or IDs");
  }
  return rows;
}

export async function readBudgetHistorySetup(expectedRevision?: string): Promise<BudgetHistorySetup> {
  if (expectedRevision != null && !/^\d+$/.test(expectedRevision)) {
    throw new TypeError("Invalid budget history revision");
  }
  if (!supabase) throw new Error("Budget history service is unavailable");
  const { data, error } = await supabase.rpc("read_budget_history_setup", {
    p_expected_revision: expectedRevision ?? null,
  });
  if (error) throw error;
  const record = Array.isArray(data) ? data[0] : data;
  if (!record || typeof record !== "object") throw new TypeError("Empty budget history setup response");
  const result = record as Record<string, unknown>;
  if (!Array.isArray(result.cycles) || !Array.isArray(result.categories)) {
    throw new TypeError("Invalid budget history setup response");
  }
  const cycles = result.cycles.filter((item): item is Record<string, unknown> =>
    !!item && typeof item === "object" && !Array.isArray(item));
  const categories = result.categories.filter((item): item is Record<string, unknown> =>
    !!item && typeof item === "object" && !Array.isArray(item));
  if (cycles.length !== result.cycles.length || categories.length !== result.categories.length) {
    throw new TypeError("Invalid budget history setup rows");
  }
  return { revision: asRevision(result.revision), cycles, categories };
}

function dateParts(date: Date, timeZone: string): [number, number, number] {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return [get("year"), get("month"), get("day")];
}

function instantAtLocalMidnight([year, month, day]: [number, number, number], timeZone: string): string {
  const target = Date.UTC(year, month - 1, day);
  const offsets = new Set<number>();
  for (const delta of [-36, -12, 0, 12, 36]) {
    const sample = new Date(target + delta * 60 * 60 * 1000);
    // Derive the zone offset from formatted wall-clock parts, including DST.
    const wall = new Intl.DateTimeFormat("en-CA", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(sample);
    const p = (type: string) => Number(wall.find((part) => part.type === type)?.value);
    const wallAsUtc = Date.UTC(p("year"), p("month") - 1, p("day"), p("hour"), p("minute"), p("second"));
    offsets.add(wallAsUtc - (sample.getTime() - sample.getUTCMilliseconds()));
  }
  const candidates = [...offsets].map((offset) => target - offset).sort((a, b) => a - b);
  const exact = candidates.find((candidate) => {
    const [y, m, d] = dateParts(new Date(candidate), timeZone);
    return y === year && m === month && d === day && new Intl.DateTimeFormat("en-GB", { timeZone, hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(candidate)) === "00:00:00";
  });
  if (exact != null) return new Date(exact).toISOString();
  // Rare zones have skipped midnight. Resolve to the earliest representable instant on that date.
  const sameDay = candidates.filter((candidate) => {
    const [y, m, d] = dateParts(new Date(candidate), timeZone);
    return y === year && m === month && d === day;
  });
  if (sameDay.length) return new Date(Math.min(...sameDay)).toISOString();
  throw new RangeError("Could not resolve local midnight in the requested time zone");
}

export function resolveBudgetHistoryWindow(cycles: BudgetCycle[], now: Date, ianaTimeZone: string): BudgetHistoryWindow {
  if (!Number.isFinite(now.getTime()) || !validTimeZone(ianaTimeZone)) throw new TypeError("Invalid history window clock or time zone");
  const [year, month, day] = dateParts(now, ianaTimeZone);
  const endDate = new Date(Date.UTC(year, month - 1, day + 1));
  const startDate = new Date(Date.UTC(year, month - 1, day - 89));
  const startParts: [number, number, number] = [startDate.getUTCFullYear(), startDate.getUTCMonth() + 1, startDate.getUTCDate()];
  const endParts: [number, number, number] = [endDate.getUTCFullYear(), endDate.getUTCMonth() + 1, endDate.getUTCDate()];
  return {
    windowStart: instantAtLocalMidnight(startParts, ianaTimeZone),
    windowEnd: instantAtLocalMidnight(endParts, ianaTimeZone),
    // Match useBudget's current selector: latest start date wins even if its
    // date window does not contain today. The separate date window covers
    // recent history outside that cycle.
    cycleIds: [selectActiveBudgetCycle(cycles)?.id].filter((id): id is string => Boolean(id)),
  };
}
