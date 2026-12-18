import { cacheDirectory, deleteAsync, readDirectoryAsync, StorageAccessFramework, writeAsStringAsync } from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";

import type { BudgetBucket, BudgetTransaction } from "../types/budget";
import { readBudgetHistoryPage, readBudgetHistoryRevision, readBudgetHistorySetup } from "./budgetHistoryApi";
import type { PageCursor } from "./cursorPagination";
import { assertExpenseHistoryOwner, type ExpenseHistoryQuery } from "./expenseHistory";

export type ExpenseExportFilters = Pick<ExpenseHistoryQuery, "search" | "bucket" | "month" | "timeZone"> & {
  categoryId: string | null;
};
export const UNCATEGORIZED_CATEGORY_FILTER = "__cediwise_uncategorized__";
const EXPENSE_EXPORT_TTL_MS = 24 * 60 * 60 * 1000;

export function expenseExportUnavailableMessage(
  hasPendingChanges: boolean,
  hasCachedFallback: boolean,
): string | null {
  if (hasCachedFallback && hasPendingChanges) {
    return "Reconnect and sync your changes before exporting your complete expense history.";
  }
  if (hasCachedFallback) {
    return "Reconnect and refresh your expenses before exporting your complete history.";
  }
  if (hasPendingChanges) {
    return "Sync your pending changes before exporting your complete expense history.";
  }
  return null;
}

/**
 * Whether the Export button is disabled. Online, a complete server export must wait for pending
 * writes. Offline, the export reads the on-device ledger, which already includes unsynced rows
 * (flagged incomplete when the local history does not cover the whole period), so it stays enabled.
 */
export function isExpenseExportDisabled(input: {
  canExport: boolean;
  online: boolean;
  localLedgerComplete: boolean;
  hasPendingWrite: boolean;
  cachedFallback: boolean;
}): boolean {
  if (!input.canExport || !input.online) return false;
  return input.hasPendingWrite || (!input.localLedgerComplete && input.cachedFallback);
}

export type PreparedExpenseExport = {
  rows: BudgetTransaction[];
  revision: string;
  categoryNames: Record<string, string>;
  /** False for an offline export of cached rows that may omit older history. Server exports are complete. */
  complete?: boolean;
};

export function filterExpenseExportRows(
  rows: BudgetTransaction[], categoryId: string | null,
): BudgetTransaction[] {
  if (categoryId === UNCATEGORIZED_CATEGORY_FILTER) return rows.filter((row) => !row.categoryId && !row.debtId);
  return categoryId ? rows.filter((row) => row.categoryId === categoryId) : rows;
}

export async function loadAllExpenseExportRows(
  query: ExpenseHistoryQuery,
  categoryId: string | null,
): Promise<PreparedExpenseExport> {
  await assertExpenseHistoryOwner(query.userId);
  const revision = await readBudgetHistoryRevision();
  const setup = await readBudgetHistorySetup(revision);
  if (setup.revision !== revision) throw new Error("Budget history changed while preparing the export. Try again.");
  if (setup.categories.some((category) => typeof category.user_id === "string" && category.user_id !== query.userId)) {
    throw new TypeError("Expense export metadata belongs to another account.");
  }
  const categoryNames = Object.fromEntries(setup.categories.flatMap((category) =>
    typeof category.id === "string" && typeof category.name === "string" ? [[category.id, category.name]] : [],
  ));
  let cursor: PageCursor | null = null;
  const rows: BudgetTransaction[] = [];
  const seen = new Set<string>();
  do {
    const page = await readBudgetHistoryPage({
      forExport: true,
      expectedRevision: revision,
      cursor,
      pageSize: 100,
      search: query.search.trim() || null,
      bucket: query.bucket === "all" ? null : query.bucket as BudgetBucket,
      monthStart: query.month ? `${query.month}-01` : null,
      monthEnd: query.month ? nextMonth(query.month) : null,
      timeZone: query.timeZone,
    });
    const pageIds = new Set<string>();
    if (page.rows.some((row) => {
      const invalid = row.userId !== query.userId || seen.has(row.id) || pageIds.has(row.id);
      pageIds.add(row.id);
      return invalid;
    })) {
      throw new TypeError("Expense export returned duplicate or out-of-account rows.");
    }
    page.rows.forEach((row) => { seen.add(row.id); });
    rows.push(...page.rows);
    cursor = page.nextCursor;
    if (!page.hasMore) break;
    if (!cursor) throw new TypeError("Expense export history is incomplete.");
  } while (true);
  await assertExpenseHistoryOwner(query.userId);
  return { rows: filterExpenseExportRows(rows, categoryId), revision, categoryNames };
}

function nextMonth(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
}

function csvCell(value: string | number): string {
  const raw = String(value);
  const safe = /^[\s]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function buildExpenseHistoryCsv(
  rows: BudgetTransaction[],
  categoryNames: Record<string, string>,
  filters: ExpenseExportFilters,
  exportedAt = new Date(),
): string {
  const filterSummary = [
    `Search: ${filters.search.trim() || "All"}`,
    `Bucket: ${filters.bucket === "all" ? "All" : filters.bucket}`,
    `Month: ${filters.month ?? "All time"}`,
    `Category: ${filters.categoryId === UNCATEGORIZED_CATEGORY_FILTER ? "Uncategorized" : filters.categoryId ? categoryNames[filters.categoryId] ?? "Selected category" : "All"}`,
    `Time zone: ${filters.timeZone}`,
  ];
  const lines = [
    ["CediWise expense history"],
    [`Exported at (UTC): ${exportedAt.toISOString()}`],
    [`Records included: ${rows.length}`],
    ["Currency: GHS"],
    ...filterSummary.map((line) => [line]),
    [],
    ["Occurred at (UTC)", "Bucket", "Category", "Note", "Amount (GHS)"],
  ].map((line) => line.map(csvCell).join(","));
  rows.forEach((row) => lines.push([
    new Date(row.occurredAt).toISOString(), row.bucket,
    row.debtId ? "Debt Payment" : row.categoryId ? categoryNames[row.categoryId] ?? "Uncategorized" : "Uncategorized",
    row.note ?? "", row.amount.toFixed(2),
  ].map(csvCell).join(",")));
  return `\uFEFF${lines.join("\r\n")}`;
}

export async function shareExpenseHistoryCsv(
  rows: BudgetTransaction[], categoryNames: Record<string, string>, filters: ExpenseExportFilters,
  assertCanShare: () => Promise<void>,
): Promise<void> {
  if (!cacheDirectory) throw new Error("App cache storage is unavailable.");
  await assertCanShare();
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this device.");
  await assertCanShare();
  await cleanupExpiredExpenseExports();
  await assertCanShare();
  const filename = `cediwise_expenses_${Date.now()}.csv`;
  const uri = `${cacheDirectory.replace(/\/$/, "")}/${filename}`;
  let shared = false;
  try {
    await writeAsStringAsync(uri, buildExpenseHistoryCsv(rows, categoryNames, filters), { encoding: "utf8" });
    await assertCanShare();
    await Sharing.shareAsync(uri, { mimeType: "text/csv", dialogTitle: "Export expenses", UTI: "public.comma-separated-values-text" });
    shared = true;
  } finally {
    if (!shared) await deleteAsync(uri, { idempotent: true });
  }
  setTimeout(() => {
    void deleteAsync(uri, { idempotent: true }).catch(() => console.warn("Temporary expense export cleanup failed."));
  }, EXPENSE_EXPORT_TTL_MS);
}

export async function saveExpenseHistoryCsv(
  rows: BudgetTransaction[], categoryNames: Record<string, string>, filters: ExpenseExportFilters,
  assertCanSave: () => Promise<void>,
): Promise<string | null> {
  await assertCanSave();
  const permission = await StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!permission.granted) return null;
  await assertCanSave();

  const filename = `cediwise_expenses_${Date.now()}.csv`;
  const fileUri = await StorageAccessFramework.createFileAsync(permission.directoryUri, filename, "text/csv");
  try {
    await writeAsStringAsync(fileUri, buildExpenseHistoryCsv(rows, categoryNames, filters), { encoding: "utf8" });
  } catch (error) {
    await deleteAsync(fileUri, { idempotent: true }).catch(() => console.warn("Could not remove incomplete expense export."));
    throw error;
  }
  return filename;
}

export async function cleanupExpiredExpenseExports(now = Date.now()): Promise<void> {
  if (!cacheDirectory) return;
  try {
    const directory = cacheDirectory.replace(/\/$/, "");
    const filenames = await readDirectoryAsync(directory);
    await Promise.all(filenames.flatMap((filename) => {
      const match = /^cediwise_expenses_(\d+)\.csv$/.exec(filename);
      const createdAt = match ? Number(match[1]) : Number.NaN;
      return Number.isFinite(createdAt) && now - createdAt >= EXPENSE_EXPORT_TTL_MS
        ? [deleteAsync(`${directory}/${filename}`, { idempotent: true })]
        : [];
    }));
  } catch {
    console.warn("Could not sweep expired expense exports from cache.");
  }
}

type AppStateChangeSubscription = { remove: () => void };
type AppStateChangeListener = (listener: (state: string) => void) => AppStateChangeSubscription;

/** How often a long foreground session re-checks the export cache for files past their TTL. */
const EXPENSE_EXPORT_SWEEP_INTERVAL_MS = 60 * 60 * 1000;

export function observeExpenseExportCacheCleanup(
  addAppStateListener: AppStateChangeListener,
  cleanup: () => Promise<void> = cleanupExpiredExpenseExports,
): AppStateChangeSubscription {
  void cleanup();
  // A session that never leaves the foreground would otherwise never sweep.
  const timer = setInterval(() => void cleanup(), EXPENSE_EXPORT_SWEEP_INTERVAL_MS);
  const appState = addAppStateListener((state) => {
    if (state === "active") void cleanup();
  });
  return {
    remove: () => {
      clearInterval(timer);
      appState.remove();
    },
  };
}
