import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { BudgetBucket, BudgetState, BudgetTransaction } from "../types/budget";
import { restoreMissingSession } from "./restoreSession";
import {
  readBudgetHistoryMonths,
  readBudgetHistoryPage,
  readBudgetHistoryRevision,
  readBudgetHistorySetup,
  readBudgetMonthTotals,
} from "./budgetHistoryApi";
import type { PageCursor } from "./cursorPagination";
import { loadBudgetStateAndQueue } from "./budgetStorage";
import { selectActiveBudgetCycle } from "./budgetCycleSelector";
import { supabase } from "./supabase";

export type ExpenseHistoryQuery = {
  userId: string;
  search: string;
  bucket: BudgetBucket | "all";
  month: string | null;
  timeZone: string;
};

export type ExpenseMonthTotal =
  | { status: "exact"; total: number; count: number }
  | { status: "unavailable" };

export type ExpenseHistoryState = {
  rows: BudgetTransaction[];
  cursor: PageCursor | null;
  hasMore: boolean;
  revision: string | null;
  months: string[];
  monthTotals: Record<string, ExpenseMonthTotal>;
  categoryNames: Record<string, string>;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  cachedFallback: boolean;
};

export type LoadedExpensePage = {
  rows: BudgetTransaction[];
  cursor: PageCursor | null;
  hasMore: boolean;
  revision: string;
  monthSubtotal: ExpenseMonthTotal | null;
};

export function filterOfflineExpenseRows(
  rows: BudgetTransaction[],
  categories: { id: string; name: string }[],
  query: ExpenseHistoryQuery,
  window: { start: string; end: string },
  activeCycleId: string | null,
): BudgetTransaction[] {
  const categoryNames = new Map(categories.map((category) => [category.id, category.name.toLocaleLowerCase()]));
  const search = query.search.trim().toLocaleLowerCase();
  const windowStart = Date.parse(window.start);
  const windowEnd = Date.parse(window.end);
  return rows.filter((row) => {
    if (row.userId !== query.userId) return false;
    const occurredAt = Date.parse(row.occurredAt);
    const inRetainedWindow = Number.isFinite(occurredAt) && Number.isFinite(windowStart) &&
      Number.isFinite(windowEnd) && occurredAt >= windowStart && occurredAt < windowEnd;
    if (row.cycleId !== activeCycleId && !inRetainedWindow) return false;
    if (query.bucket !== "all" && row.bucket !== query.bucket) return false;
    if (query.month && monthKeyAt(row.occurredAt, query.timeZone) !== query.month) return false;
    if (search) {
      const categoryName = row.categoryId ? categoryNames.get(row.categoryId) ?? "uncategorized" : "uncategorized";
      if (!row.note?.toLocaleLowerCase().includes(search) && !categoryName.includes(search)) return false;
    }
    return true;
  }).sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt) || b.id.localeCompare(a.id));
}

const emptyState: ExpenseHistoryState = {
  rows: [], cursor: null, hasMore: false, revision: null, months: [],
  monthTotals: {}, categoryNames: {}, loading: false, loadingMore: false, error: null, cachedFallback: false,
};

/**
 * State to show while a history load starts. A save makes `hasPendingWrites` flip, which
 * restarts the load; keep the rows already on screen when only that flag changed, so the
 * list does not collapse to the pending edit until the server reload finishes.
 */
export function createExpenseHistoryLoadingState(
  current: ExpenseHistoryState,
  sameData: boolean,
  hasQuery: boolean,
): ExpenseHistoryState {
  if (!hasQuery) return emptyState;
  if (!sameData) return { ...emptyState, loading: true };
  return { ...current, loading: true, loadingMore: false, error: null };
}

export function createCachedExpenseHistoryState(
  cached: Pick<BudgetState, "userId" | "transactions" | "categories" | "cycles" | "historyCoverage">,
  query: ExpenseHistoryQuery,
): ExpenseHistoryState {
  if (cached.userId !== query.userId) throw new Error("Saved budget history belongs to another account.");
  const coverage = cached.historyCoverage;
  const window = { start: coverage?.windowStart ?? "", end: coverage?.windowEnd ?? "" };
  const activeCycleId = selectActiveBudgetCycle(cached.cycles)?.id ?? null;
  const rows = filterOfflineExpenseRows(cached.transactions, cached.categories, query, window, activeCycleId);
  const monthRows = filterOfflineExpenseRows(cached.transactions, cached.categories, {
    ...query, month: null,
  }, window, activeCycleId);
  const months = [...new Set(monthRows.map((row) => monthKeyAt(row.occurredAt, query.timeZone)).filter(Boolean))];
  return {
    ...emptyState,
    rows,
    months,
    categoryNames: Object.fromEntries(cached.categories.map((category) => [category.id, category.name])),
    monthTotals: Object.fromEntries(months.map((month) => [month, { status: "unavailable" as const }])),
    loading: true,
  };
}

function monthKeyAt(instant: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit",
  }).formatToParts(new Date(instant));
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  return year && month ? `${year}-${month}` : "";
}

/** Summarize a complete, already-filtered history snapshot in the requested local time zone. */
export function summarizeExpenseRowsByMonth(
  rows: BudgetTransaction[],
  timeZone: string,
): Record<string, ExpenseMonthTotal> {
  const totals = new Map<string, { cents: number; count: number }>();
  for (const row of rows) {
    if (!Number.isFinite(Date.parse(row.occurredAt)) || !Number.isFinite(row.amount)) continue;
    const month = monthKeyAt(row.occurredAt, timeZone);
    if (!month) continue;
    const current = totals.get(month) ?? { cents: 0, count: 0 };
    current.cents += Math.round(row.amount * 100);
    current.count += 1;
    totals.set(month, current);
  }
  return Object.fromEntries([...totals].map(([month, total]) => [month, {
    status: "exact" as const,
    total: total.cents / 100,
    count: total.count,
  }]));
}

function monthStartForKey(key: string): string {
  return `${key}-01`;
}

function monthEndForKey(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
}

function isStaleRevision(error: unknown): boolean {
  return !!error && typeof error === "object" && (error as { code?: unknown }).code === "40001";
}

export function getExpenseHistoryErrorMessage(_error: unknown): string {
  return "Couldn't load your expenses. Please try again.";
}

function errorText(error: unknown): string {
  return getExpenseHistoryErrorMessage(error);
}

export async function loadExpensePage(
  query: ExpenseHistoryQuery,
  cursor: PageCursor | null = null,
  expectedRevision?: string,
): Promise<LoadedExpensePage> {
  const revision = expectedRevision ?? await readBudgetHistoryRevision();
  const page = await readBudgetHistoryPage({
    expectedRevision: revision, cursor, pageSize: 100,
    search: query.search.trim() || null,
    bucket: query.bucket === "all" ? null : query.bucket,
    monthStart: query.month ? monthStartForKey(query.month) : null,
    monthEnd: query.month ? monthEndForKey(query.month) : null,
    timeZone: query.timeZone,
  });
  if (page.rows.some((row) => row.userId !== query.userId)) {
    throw new TypeError("Expense history returned a row outside the signed-in account.");
  }
  let monthSubtotal: ExpenseMonthTotal | null = null;
  if (query.month) {
    try {
      const result = await readBudgetMonthTotals({
        monthStart: monthStartForKey(query.month), expectedRevision: revision,
        search: query.search.trim() || null, bucket: query.bucket, timeZone: query.timeZone,
      });
      monthSubtotal = { status: "exact", total: result.total, count: result.count };
    } catch (error) {
      if (isStaleRevision(error)) throw error;
      monthSubtotal = { status: "unavailable" };
    }
  }
  return { rows: page.rows, cursor: page.nextCursor, hasMore: page.hasMore, revision, monthSubtotal };
}

export async function assertExpenseHistoryOwner(userId: string): Promise<void> {
  if (!supabase) throw new Error("Expense history service is unavailable");
  // Loaded on demand: the auth module pulls in native Expo modules.
  await restoreMissingSession(supabase.auth, () => (require("./auth") as typeof import("./auth")).refreshStoredSession());
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (data.user?.id !== userId) throw new Error("Your account changed. Reload expenses to continue.");
}

export function createExpenseHistoryRequestGate() {
  let generation = 0;
  return {
    begin: () => ++generation,
    invalidate: () => { generation += 1; },
    isCurrent: (requestGeneration: number) => requestGeneration === generation,
  };
}

export function useExpenseHistory(
  query: ExpenseHistoryQuery | null,
  hasPendingWrites: boolean,
): ExpenseHistoryState & { loadMore: () => Promise<void>; retry: () => void; refresh: () => void } {
  const [state, setState] = useState<ExpenseHistoryState>(emptyState);
  const [resolvedQueryKey, setResolvedQueryKey] = useState("");
  const [retryVersion, setRetryVersion] = useState(0);
  const gateRef = useRef(createExpenseHistoryRequestGate());
  const cursorRef = useRef<PageCursor | null>(null);
  const queryRef = useRef<ExpenseHistoryQuery | null>(query);
  queryRef.current = query;
  const pendingWritesRef = useRef(hasPendingWrites);
  pendingWritesRef.current = hasPendingWrites;
  const loadingMoreRef = useRef(false);
  // Which rows are shown: owner, filters and window. Pending writes are excluded on purpose.
  const dataKey = useMemo(() => query ? JSON.stringify([
    query.userId, query.search.trim(), query.bucket, query.month, query.timeZone,
  ]) : "", [query]);
  const lastDataKeyRef = useRef<string | null>(null);
  const queryKey = useMemo(() => query ? JSON.stringify([
    query.userId, query.search.trim(), query.bucket, query.month, query.timeZone, hasPendingWrites,
  ]) : "", [query, hasPendingWrites]);

  const reload = useCallback(() => setRetryVersion((version) => version + 1), []);

  useEffect(() => {
    const gate = gateRef.current;
    const activeQuery = queryRef.current;
    const generation = gate.begin();
    cursorRef.current = null;
    loadingMoreRef.current = false;
    const sameData = lastDataKeyRef.current === dataKey;
    lastDataKeyRef.current = dataKey;
    setState((current) => createExpenseHistoryLoadingState(current, sameData, Boolean(activeQuery)));
    setResolvedQueryKey(queryKey);
    if (!activeQuery) return () => gate.invalidate();

    const selectedMonth = activeQuery.month;
    const bucket = activeQuery.bucket;
    const search = activeQuery.search.trim() || null;
    let remoteSettled = false;
    const cachedHistory = loadBudgetStateAndQueue(activeQuery.userId).then(({ state: cached, queue }) => {
      if (cached.userId !== activeQuery.userId || queue.userId !== activeQuery.userId) {
        throw new Error("Saved budget history belongs to another account.");
      }
      return { state: createCachedExpenseHistoryState(cached, activeQuery) } as const;
    }).catch((error: unknown) => ({ error } as const));
    void cachedHistory.then((result) => {
      if (gate.isCurrent(generation) && !remoteSettled && "state" in result) setState(result.state);
    });

    void (async () => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          await assertExpenseHistoryOwner(activeQuery.userId);
          const revision = await readBudgetHistoryRevision();
          const [monthsResult, setup, page] = await Promise.all([
            readBudgetHistoryMonths({ expectedRevision: revision, search, bucket, timeZone: activeQuery.timeZone }),
            readBudgetHistorySetup(revision),
            loadExpensePage(activeQuery, null, revision),
          ]);
          const rowMonths = [...new Set(page.rows.map((row) => monthKeyAt(row.occurredAt, activeQuery.timeZone)).filter(Boolean))];
          const totals = await Promise.all(rowMonths.map(async (month) => {
            if (pendingWritesRef.current) return [month, { status: "unavailable" } as ExpenseMonthTotal] as const;
            if (selectedMonth === month && page.monthSubtotal) return [month, page.monthSubtotal] as const;
            try {
              const result = await readBudgetMonthTotals({
                monthStart: monthStartForKey(month), expectedRevision: revision,
                search, bucket, timeZone: activeQuery.timeZone,
              });
              return [month, { status: "exact", total: result.total, count: result.count } as ExpenseMonthTotal] as const;
            } catch (error) {
              if (isStaleRevision(error)) throw error;
              return [month, { status: "unavailable" } as ExpenseMonthTotal] as const;
            }
          }));
          await assertExpenseHistoryOwner(activeQuery.userId);
          if (!gate.isCurrent(generation)) return;
          remoteSettled = true;
          cursorRef.current = page.cursor;
          setState({
            rows: page.rows, cursor: page.cursor, hasMore: page.hasMore,
            revision, months: monthsResult.months.map((month) => month.slice(0, 7)),
            monthTotals: Object.fromEntries(totals),
            categoryNames: Object.fromEntries(setup.categories
              .filter((category) => typeof category.id === "string" && typeof category.name === "string")
              .map((category) => [String(category.id), String(category.name)])),
            loading: false, loadingMore: false, error: null, cachedFallback: false,
          });
          return;
        } catch (error) {
          if (isStaleRevision(error) && attempt === 0) continue;
          if (!gate.isCurrent(generation)) return;
          try {
            remoteSettled = true;
            const cacheResult = await cachedHistory;
            if (!gate.isCurrent(generation)) return;
            if ("error" in cacheResult) throw cacheResult.error;
            setState({
              ...cacheResult.state,
              loading: false,
              error: errorText(error),
              cachedFallback: true,
            });
          } catch {
            if (!gate.isCurrent(generation)) return;
            setState({ ...emptyState, loading: false, error: errorText(error) });
          }
          return;
        }
      }
    })();
    return () => gate.invalidate();
  }, [queryKey, dataKey, retryVersion]);

  const loadMore = useCallback(async () => {
    const currentQuery = queryRef.current;
    const cursor = cursorRef.current;
    const revision = state.revision;
    if (resolvedQueryKey !== queryKey || !currentQuery || !cursor || !revision || !state.hasMore || loadingMoreRef.current) return;
    const generation = gateRef.current.begin();
    // A page request belongs to the same query generation, so begin a new token
    // and keep it as current until the next query effect invalidates it.
    loadingMoreRef.current = true;
    setState((current) => ({ ...current, loadingMore: true, error: null }));
    try {
      await assertExpenseHistoryOwner(currentQuery.userId);
      const page = await loadExpensePage(currentQuery, cursor, revision);
      if (!gateRef.current.isCurrent(generation)) return;
      const rowMonths = [...new Set(page.rows.map((row) => monthKeyAt(row.occurredAt, currentQuery.timeZone)).filter(Boolean))];
      const newTotals = await Promise.all(rowMonths.map(async (month) => {
        if (pendingWritesRef.current) return [month, { status: "unavailable" } as ExpenseMonthTotal] as const;
        if (currentQuery.month === month && page.monthSubtotal) return [month, page.monthSubtotal] as const;
        try {
          const result = await readBudgetMonthTotals({
            monthStart: monthStartForKey(month), expectedRevision: revision,
            search: currentQuery.search.trim() || null, bucket: currentQuery.bucket,
            timeZone: currentQuery.timeZone,
          });
          return [month, { status: "exact", total: result.total, count: result.count } as ExpenseMonthTotal] as const;
        } catch (error) {
          if (isStaleRevision(error)) throw error;
          return [month, { status: "unavailable" } as ExpenseMonthTotal] as const;
        }
      }));
      await assertExpenseHistoryOwner(currentQuery.userId);
      if (!gateRef.current.isCurrent(generation)) return;
      cursorRef.current = page.cursor;
      setState((current) => ({
        ...current,
        rows: [...current.rows, ...page.rows.filter((row) => !current.rows.some((existing) => existing.id === row.id))],
        cursor: page.cursor,
        hasMore: page.hasMore,
        monthTotals: { ...current.monthTotals, ...Object.fromEntries(newTotals) },
        loadingMore: false,
      }));
    } catch (error) {
      if (!gateRef.current.isCurrent(generation)) return;
      if (isStaleRevision(error)) {
        setState((current) => ({ ...current, loadingMore: false, error: "Budget history changed. Reloading expenses…" }));
        reload();
      } else {
        setState((current) => ({ ...current, loadingMore: false, error: errorText(error) }));
      }
    } finally {
      loadingMoreRef.current = false;
    }
  }, [queryKey, reload, resolvedQueryKey, state.hasMore, state.revision]);

  const retry = useCallback(() => {
    if (state.rows.length > 0 && state.hasMore) void loadMore();
    else reload();
  }, [loadMore, reload, state.hasMore, state.rows.length]);
  const visibleState = resolvedQueryKey === queryKey
    ? state
    : (query ? { ...emptyState, loading: true } : emptyState);
  return { ...visibleState, loadMore, retry, refresh: reload };
}
