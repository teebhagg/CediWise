import type { BudgetBucket } from "../types/budget";
import { supabase } from "./supabase";

export type BudgetInsightsRange = "1W" | "1M" | "6M" | "1Y";
export type BudgetInsightsGranularity = "day" | "week" | "cycle" | "month";

export type BudgetCycleAggregate = {
  cycleId: string;
  total: number;
  exactTotal?: string;
  count: number;
  buckets: Record<BudgetBucket, number>;
  categories: { bucket: BudgetBucket; categoryId: string | null; amount: number; count: number }[];
};

export type BudgetCycleTotals = { revision: string; cycles: BudgetCycleAggregate[] };
export type BudgetMonthTotals = { revision: string; total: number; count: number };
export type BudgetInsights = {
  revision: string;
  granularity: BudgetInsightsGranularity;
  series: { labels: string[]; values: number[]; maxValue: number; avgValue: number };
  totalSpent: number;
  spentWindowSpanDays: number;
  averageLabel: string;
  dateRangeLabel: string;
  categoryBreakdown: {
    name: string;
    categoryId: string;
    icon: string | null;
    colorIndex: number;
    amount: number;
    count: number;
    percent: number;
  }[];
};

export class BudgetAggregateRequestError extends Error {
  constructor(readonly kind: "transport" | "stale" | "invalid", message: string) {
    super(message);
    this.name = "BudgetAggregateRequestError";
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKETS: readonly BudgetBucket[] = ["needs", "wants", "savings"];
const GRANULARITIES: readonly BudgetInsightsGranularity[] = ["day", "week", "cycle", "month"];
const RANGES: readonly BudgetInsightsRange[] = ["1W", "1M", "6M", "1Y"];
const CYCLE_TOTALS_CACHE_TTL_MS = 1_500;
const cycleTotalsRequests = new Map<string, Promise<BudgetCycleTotals & { checkedAt: string }>>();
const cycleTotalsCacheByUser = new Map<string, { key: string; value: BudgetCycleTotals; checkedAt: string; cachedAt: number }>();
const latestCycleTotalsKeyByUser = new Map<string, string>();
const staleCycleRecoveryRevisionByUser = new Map<string, string>();

/** Shares identical background reads across mounted budget consumers. */
export function readBudgetCycleTotalsForUser(
  userId: string,
  cycleIds: readonly string[],
  expectedRevision: string,
): Promise<BudgetCycleTotals & { checkedAt: string }> {
  const key = JSON.stringify([userId, expectedRevision, [...cycleIds].sort()]);
  const cached = cycleTotalsCacheByUser.get(userId);
  if (cached?.key === key && Date.now() - cached.cachedAt < CYCLE_TOTALS_CACHE_TTL_MS) {
    return Promise.resolve({ ...cached.value, checkedAt: cached.checkedAt });
  }
  const existing = cycleTotalsRequests.get(key);
  if (existing) return existing;

  latestCycleTotalsKeyByUser.set(userId, key);
  const request = readBudgetCycleTotals(cycleIds, expectedRevision).then((value) => {
    const checkedAt = new Date().toISOString();
    if (latestCycleTotalsKeyByUser.get(userId) === key) {
      cycleTotalsCacheByUser.set(userId, { key, value, checkedAt, cachedAt: Date.now() });
    }
    return { ...value, checkedAt };
  });
  cycleTotalsRequests.set(key, request);
  void request.finally(() => {
    if (cycleTotalsRequests.get(key) === request) cycleTotalsRequests.delete(key);
  }).catch(() => undefined);
  return request;
}

/** Allows one automatic re-hydration for a stale background revision per account. */
export function claimBudgetCycleStaleRecovery(userId: string, rejectedRevision: string): boolean {
  if (staleCycleRecoveryRevisionByUser.get(userId) === rejectedRevision) return false;
  staleCycleRecoveryRevisionByUser.set(userId, rejectedRevision);
  return true;
}

function asRecord(value: unknown, description: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new BudgetAggregateRequestError("invalid", `Invalid budget ${description} response`);
  }
  return value as Record<string, unknown>;
}

function asFiniteAmount(value: unknown, description: string): number {
  const amount = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  if (!Number.isFinite(amount) || amount < 0) {
    throw new BudgetAggregateRequestError("invalid", `Invalid budget ${description} amount`);
  }
  return amount;
}

function asExactAmount(value: unknown, description: string): string {
  if (typeof value !== "string" || !/^\d+(?:\.\d+)?$/.test(value)) {
    throw new BudgetAggregateRequestError("invalid", `Invalid exact budget ${description}`);
  }
  return value;
}

function asCount(value: unknown, description: string): number {
  const count = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new BudgetAggregateRequestError("invalid", `Invalid budget ${description} count`);
  }
  return count;
}

function asRevision(value: unknown, expectedRevision: string): string {
  const revision = String(value ?? "");
  if (!/^\d+$/.test(revision)) throw new BudgetAggregateRequestError("invalid", "Invalid budget aggregate revision");
  if (revision !== expectedRevision) throw new BudgetAggregateRequestError("stale", "Budget aggregate revision changed; refresh the budget data.");
  return revision;
}

function responseRow(data: unknown, description: string): Record<string, unknown> {
  const value = Array.isArray(data) ? data[0] : data;
  if (value == null) throw new BudgetAggregateRequestError("invalid", `Empty budget ${description} response`);
  return asRecord(value, description);
}

async function callAggregateRpc(name: string, args: Record<string, unknown>): Promise<unknown> {
  if (!supabase) throw new BudgetAggregateRequestError("transport", "Budget aggregate service is unavailable");
  let result: { data: unknown; error: unknown };
  try {
    result = await supabase.rpc(name, args);
  } catch {
    throw new BudgetAggregateRequestError("transport", "Could not load exact budget totals.");
  }
  const { data, error } = result;
  if (error) {
    const code = (error as { code?: unknown }).code;
    throw new BudgetAggregateRequestError(code === "40001" ? "stale" : "transport", "Could not load exact budget totals.");
  }
  return data;
}

function asText(value: unknown, description: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new BudgetAggregateRequestError("invalid", `Invalid budget ${description}`);
  }
  return value;
}

function validateExpectedRevision(expectedRevision: string): void {
  if (!/^\d+$/.test(expectedRevision)) throw new TypeError("Expected a valid budget history revision");
}

export async function readBudgetRolloverIncomeRevision(): Promise<string> {
  const data = await callAggregateRpc("read_budget_rollover_income_revision", {});
  const row = responseRow(data, "rollover income revision");
  const revision = String(row.revision ?? "");
  if (!/^\d+$/.test(revision)) {
    throw new BudgetAggregateRequestError("invalid", "Invalid rollover income revision");
  }
  return revision;
}

export async function readBudgetCycleTotals(cycleIds: readonly string[], expectedRevision: string): Promise<BudgetCycleTotals> {
  validateExpectedRevision(expectedRevision);
  if (cycleIds.some((id) => !UUID.test(id)) || new Set(cycleIds).size !== cycleIds.length) {
    throw new TypeError("Budget cycle totals require unique valid cycle IDs");
  }
  const data = await callAggregateRpc("read_budget_cycle_totals", {
    p_cycle_ids: [...cycleIds],
    p_expected_revision: expectedRevision,
  });
  const row = responseRow(data, "cycle totals");
  const revision = asRevision(row.revision, expectedRevision);
  if (!Array.isArray(row.cycles)) throw new BudgetAggregateRequestError("invalid", "Invalid budget cycle totals rows");
  const cycles = row.cycles.map((item) => {
    const value = asRecord(item, "cycle totals row");
    const cycleId = String(value.cycle_id ?? "");
    if (!UUID.test(cycleId) || !cycleIds.includes(cycleId)) throw new BudgetAggregateRequestError("invalid", "Unexpected budget cycle in aggregate response");
    const bucketsValue = asRecord(value.buckets, "cycle buckets");
    const buckets = Object.fromEntries(BUCKETS.map((bucket) => [bucket, asFiniteAmount(bucketsValue[bucket], `cycle ${bucket}`)])) as Record<BudgetBucket, number>;
    if (!Array.isArray(value.categories)) throw new BudgetAggregateRequestError("invalid", "Invalid budget category aggregate rows");
    const categories = value.categories.map((categoryRow) => {
      const category = asRecord(categoryRow, "category total");
      const bucket = category.bucket;
      if (!BUCKETS.includes(bucket as BudgetBucket)) throw new BudgetAggregateRequestError("invalid", "Invalid budget category bucket");
      const categoryId = category.category_id == null ? null : String(category.category_id);
      if (categoryId !== null && !UUID.test(categoryId)) throw new BudgetAggregateRequestError("invalid", "Invalid budget aggregate category ID");
      return {
        bucket: bucket as BudgetBucket,
        categoryId,
        amount: asFiniteAmount(category.amount, "category total"),
        count: asCount(category.count, "category total"),
      };
    });
    return {
      cycleId,
      total: asFiniteAmount(value.total, "cycle total"),
      exactTotal: asExactAmount(value.exact_total, "cycle total"),
      count: asCount(value.count, "cycle total"),
      buckets,
      categories,
    };
  });
  if (cycles.length !== cycleIds.length || new Set(cycles.map((cycle) => cycle.cycleId)).size !== cycleIds.length) {
    throw new BudgetAggregateRequestError("invalid", "Budget cycle aggregate response omitted or duplicated a requested cycle");
  }
  return { revision, cycles };
}

export async function readBudgetMonthTotals(args: {
  monthStart: string;
  expectedRevision: string;
  timeZone: string;
  search?: string | null;
  bucket?: BudgetBucket | null;
}): Promise<BudgetMonthTotals> {
  validateExpectedRevision(args.expectedRevision);
  if (!/^\d{4}-\d{2}-01$/.test(args.monthStart) || !Number.isFinite(Date.parse(`${args.monthStart}T00:00:00Z`))) {
    throw new TypeError("Budget month totals require a month-start date");
  }
  if (args.search != null && (args.search.length > 200 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(args.search))) {
    throw new TypeError("Invalid budget aggregate search");
  }
  if (args.bucket != null && !BUCKETS.includes(args.bucket)) throw new TypeError("Invalid budget aggregate bucket");
  try {
    new Intl.DateTimeFormat("en", { timeZone: args.timeZone }).format(0);
  } catch {
    throw new TypeError("Invalid budget aggregate time zone");
  }
  const data = await callAggregateRpc("read_budget_month_totals", {
    p_month: args.monthStart,
    p_expected_revision: args.expectedRevision,
    p_search: args.search ?? null,
    p_bucket: args.bucket ?? null,
    p_time_zone: args.timeZone,
  });
  const row = responseRow(data, "month totals");
  return {
    revision: asRevision(row.revision, args.expectedRevision),
    total: asFiniteAmount(row.total, "month total"),
    count: asCount(row.count, "month total"),
  };
}

export async function readBudgetInsights(args: {
  range: BudgetInsightsRange;
  expectedRevision: string;
  timeZone: string;
  asOf?: string;
}): Promise<BudgetInsights> {
  validateExpectedRevision(args.expectedRevision);
  if (!RANGES.includes(args.range)) throw new TypeError("Invalid budget insights range");
  try {
    new Intl.DateTimeFormat("en", { timeZone: args.timeZone }).format(0);
  } catch {
    throw new TypeError("Invalid budget insights time zone");
  }
  if (args.asOf != null && !Number.isFinite(Date.parse(args.asOf))) throw new TypeError("Invalid budget insights as-of instant");
  const data = await callAggregateRpc("read_budget_insights", {
    p_range: args.range,
    p_chart_granularity: "auto",
    p_expected_revision: args.expectedRevision,
    p_time_zone: args.timeZone,
    ...(args.asOf ? { p_as_of: args.asOf } : {}),
  });
  const row = responseRow(data, "insights");
  const revision = asRevision(row.revision, args.expectedRevision);
  if (!GRANULARITIES.includes(row.granularity as BudgetInsightsGranularity)) throw new BudgetAggregateRequestError("invalid", "Invalid budget insights granularity");
  const series = asRecord(row.series, "insights series");
  if (!Array.isArray(series.labels) || !Array.isArray(series.values) || series.labels.some((label) => typeof label !== "string") ||
      series.values.some((value) => typeof value !== "number" || !Number.isFinite(value) || value < 0) || series.labels.length !== series.values.length) {
    throw new BudgetAggregateRequestError("invalid", "Invalid budget insights series");
  }
  if (!Array.isArray(row.category_breakdown)) throw new BudgetAggregateRequestError("invalid", "Invalid budget insights category breakdown");
  const categoryBreakdown = row.category_breakdown.map((item) => {
    const category = asRecord(item, "insights category");
    const categoryId = asText(category.categoryId, "insights category ID");
    return {
      name: asText(category.name, "insights category name"),
      categoryId,
      icon: category.icon == null ? null : String(category.icon),
      colorIndex: asCount(category.colorIndex, "insights category color index"),
      amount: asFiniteAmount(category.amount, "insights category"),
      count: asCount(category.count, "insights category"),
      percent: asFiniteAmount(category.percent, "insights category percentage"),
    };
  });
  const span = asCount(row.spent_window_span_days, "insights date span");
  if (span < 1) throw new BudgetAggregateRequestError("invalid", "Invalid budget insights date span");
  const labels = series.labels as string[];
  const values = series.values as number[];
  return {
    revision,
    granularity: row.granularity as BudgetInsightsGranularity,
    series: {
      labels,
      values,
      maxValue: asFiniteAmount(series.maxValue, "insights maximum"),
      avgValue: asFiniteAmount(series.avgValue, "insights average"),
    },
    totalSpent: asFiniteAmount(row.total_spent, "insights total"),
    spentWindowSpanDays: span,
    averageLabel: asText(row.average_label, "insights average label"),
    dateRangeLabel: asText(row.date_range_label, "insights date range label"),
    categoryBreakdown,
  };
}
