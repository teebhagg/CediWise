import type {
  BudgetCategory,
  BudgetCycle,
  BudgetHistoryCoverage,
  BudgetState,
  BudgetTransaction,
  IncomeSource,
} from "../types/budget";
import { hasPendingBudgetSettingsUpload, isBudgetEngineMode, resolveEngineMode } from "./budgetEngine";
import { dedupePrimaryIncomeSources } from "./incomeSourceHelpers";
import { isOnline } from "./connectivity";
import { supabase } from "./supabase";
import {
  readBudgetHistoryPage,
  readBudgetHistoryRevision,
  readBudgetHistorySetup,
  resolveBudgetHistoryWindow,
  type BudgetHistoryPage,
  type BudgetHistoryWindow,
} from "./budgetHistoryApi";
import {
  loadBudgetHydrationSnapshot,
  loadBudgetState,
  enqueueMutation,
} from "./budgetStorage";
import { uuidv4 } from "./uuid";
import {
  initializeBudgetHistoryFirstPage,
  readAndCommitHistoryPage,
  replaceConfirmedWindow,
  resumeHistoryStage,
  suspendStagedBudgetProjection,
  suspendHistoryStage,
} from "./budgetHistoryCache";
import {
  beginBudgetHydrationSession,
  isBudgetHydrationSessionActive,
  type BudgetHydrationStatus,
} from "./budgetHydrateSession";
import { readProfileFields } from "./profileRead";
import { cyclePay } from "./cycleIncome";

export type HydrateResult =
  | { ok: true; hydrated: true }
  | { ok: true; hydrated: false; reason: "offline" | "no_remote_data" }
  | { ok: false; error: string };

/**
 * Re-run a hydrate that failed with an error (for example a local write landed
 * mid-hydrate). Offline and "no remote data" results are final and never retried.
 * Returns the last result; it does not throw.
 */
export async function hydrateBudgetStateWithRetry(
  run: () => Promise<HydrateResult>,
  options: { attempts?: number; delayMs?: number; wait?: (ms: number) => Promise<unknown> } = {},
): Promise<HydrateResult> {
  // Startup bursts can exhaust the database connection pool for a few seconds.
  const attempts = Math.max(1, options.attempts ?? 4);
  const delayMs = options.delayMs ?? 2000;
  const wait = options.wait ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  let last: HydrateResult = { ok: false, error: "Budget hydrate did not run" };
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    last = await run();
    if (last.ok) return last;
    if (attempt < attempts) await wait(delayMs * attempt);
  }
  return last;
}

export type HydrateMode = "replace" | "merge";

const FIRST_PAGE_SIZE = 100;
const inFlightHydrations = new Map<string, Promise<HydrateResult>>();

export type BudgetFirstPage = {
  state: BudgetState;
  revision: string;
  window: BudgetHistoryWindow;
  page: BudgetHistoryPage;
  coverage: BudgetHistoryCoverage;
  // False on a backend without the budget_engine_mode column: no mode can be saved there.
  modeColumnAvailable: boolean;
};

const toNumber = (v: unknown): number => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim().length > 0) {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return 0;
};

async function fetchBudgetFirstPageAttempt(userId: string): Promise<BudgetFirstPage | null> {
  if (!supabase) return null;
  const setup = await readBudgetHistorySetup();
  if (setup.cycles.some((row) => String(row.user_id ?? "") !== userId) ||
      setup.categories.some((row) => String(row.user_id ?? "") !== userId)) {
    throw new Error("Budget history setup belongs to another account");
  }

  // Fetch profile prefs we mirror into local budget state. The mode is read outside the
  // shared profile batch, so a missing column (backends before migration 20261218200000)
  // cannot fail the other profile reads batched with this one.
  const profileRes = await readProfileFields(userId, ["id", "payday_day", "interests"]);
  if (profileRes.error) throw profileRes.error;
  let storedMode: unknown;
  let modeColumnAvailable = true;
  {
    const { data, error } = await supabase
      .from("profiles")
      .select("budget_engine_mode")
      .eq("id", userId)
      .maybeSingle();
    if (error) {
      // 42703: column missing. PGRST204: column missing from the API schema cache.
      if (error.code !== "42703" && error.code !== "PGRST204") throw error;
      modeColumnAvailable = false;
    } else {
      storedMode = (data as { budget_engine_mode?: unknown } | null)?.budget_engine_mode;
    }
  }
  if (profileRes.data && String((profileRes.data as any).id ?? "") !== userId) {
    throw new Error("Budget profile belongs to another account");
  }

  const paydayDay =
    typeof (profileRes.data as any)?.payday_day === "number"
      ? ((profileRes.data as any).payday_day as number)
      : undefined;
  const interests = Array.isArray((profileRes.data as any)?.interests)
    ? ((profileRes.data as any).interests as string[]).filter(
        (x) => typeof x === "string"
      )
    : undefined;
  
  const budgetEngineMode = isBudgetEngineMode(storedMode) ? storedMode : undefined;

  // Income sources
  const incomeRes = await supabase
    .from("income_sources")
    .select(
      "id, user_id, name, type, amount, apply_deductions, created_at, updated_at"
    )
    .eq("user_id", userId);
  if (incomeRes.error) throw incomeRes.error;
  if ((incomeRes.data ?? []).some((row: any) => String(row.user_id ?? "") !== userId)) {
    throw new Error("Budget income source belongs to another account");
  }

  const incomeSources: IncomeSource[] = (incomeRes.data ?? []).map(
    (r: any) => ({
      id: String(r.id),
      userId: String(r.user_id),
      name: String(r.name ?? "Income"),
      type: r.type === "side" ? "side" : "primary",
      amount: Math.max(0, toNumber(r.amount)),
      applyDeductions: !!r.apply_deductions,
      createdAt: String(r.created_at ?? new Date().toISOString()),
      updatedAt: String(r.updated_at ?? new Date().toISOString()),
    })
  );

  const cycles: BudgetCycle[] = setup.cycles.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id ?? userId),
    startDate: String(r.start_date),
    endDate: String(r.end_date),
    paydayDay: Math.max(
      1,
      Math.min(31, Math.floor(toNumber(r.payday_day)) || 1)
    ),
    needsPct: Math.max(0, Math.min(1, toNumber(r.needs_pct))),
    wantsPct: Math.max(0, Math.min(1, toNumber(r.wants_pct))),
    savingsPct: Math.max(0, Math.min(1, toNumber(r.savings_pct))),
    rolloverFromPrevious:
      r.rollover_from_previous && typeof r.rollover_from_previous === "object"
        ? {
            needs: Math.max(
              0,
              toNumber((r.rollover_from_previous as any).needs)
            ),
            wants: Math.max(
              0,
              toNumber((r.rollover_from_previous as any).wants)
            ),
            savings: Math.max(
              0,
              toNumber((r.rollover_from_previous as any).savings)
            ),
          }
        : { needs: 0, wants: 0, savings: 0 },
    reallocationApplied: !!r.reallocation_applied,
    ...cyclePay(
      r.income_mode === "variable" ? toNumber(r.income_target) : null,
      r.carried_in_confirmed == null ? null : toNumber(r.carried_in_confirmed),
    ),
    createdAt: String(r.created_at ?? new Date().toISOString()),
    updatedAt: String(r.updated_at ?? new Date().toISOString()),
  }));

  const categories: BudgetCategory[] = setup.categories.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id ?? userId),
    cycleId: String(r.cycle_id),
    bucket:
      r.bucket === "needs" || r.bucket === "wants" || r.bucket === "savings"
        ? r.bucket
        : r.bucket === "utilities"
        ? "needs"
        : "needs",
    name: String(r.name ?? "Category"),
    icon: r.icon != null ? String(r.icon) : null,
    limitAmount: Math.max(0, toNumber(r.limit_amount)),
    isCustom: !!r.is_custom,
    parentId: r.parent_id != null ? String(r.parent_id) : null,
    sortOrder:
      typeof r.sort_order === "number" && Number.isFinite(r.sort_order)
        ? r.sort_order
        : 0,
    suggestedLimit:
      r.suggested_limit != null && Number.isFinite(Number(r.suggested_limit))
        ? Number(r.suggested_limit)
        : null,
    isArchived: !!r.is_archived,
    manualOverride: !!r.manual_override,
    createdAt: String(r.created_at ?? new Date().toISOString()),
    updatedAt: String(r.updated_at ?? new Date().toISOString()),
  }));

  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const window = resolveBudgetHistoryWindow(cycles, new Date(), timeZone);
  const page = await readBudgetHistoryPage({
    expectedRevision: setup.revision,
    pageSize: FIRST_PAGE_SIZE,
    timeZone,
    cycleId: window.cycleIds[0] ?? null,
    windowStart: window.windowStart,
    windowEnd: window.windowEnd,
  });
  if (page.revision !== setup.revision) throw new Error("Budget setup and history page revisions do not match");
  await readBudgetHistoryRevision(setup.revision);
  const transactions: BudgetTransaction[] = page.rows;

  // If absolutely nothing exists remotely, treat as no data (caller won't replace local).
  // When hasAny is true but cycles/categories/transactions are empty (e.g. profile row
  // only), we still build and return a state; replace mode can then overwrite local with
  // that empty state (server as source of truth). Rare if server was cleared.
  const hasAny =
    !!profileRes.data ||
    incomeSources.length > 0 ||
    cycles.length > 0 ||
    categories.length > 0 ||
    transactions.length > 0;
  if (!hasAny) return null;

  const next: BudgetState = {
    version: 1,
    userId,
    prefs: {
      ...(paydayDay ? { paydayDay } : {}),
      ...(interests ? { interests } : {}),
      ...(budgetEngineMode ? { budgetEngineMode } : {}),
    },
    incomeSources: dedupePrimaryIncomeSources(incomeSources),
    cycles,
    categories,
    transactions,
    updatedAt: new Date().toISOString(),
  };

  return {
    state: next,
    revision: setup.revision,
    window,
    page,
    coverage: {
      revision: setup.revision,
      windowStart: window.windowStart,
      windowEnd: window.windowEnd,
      state: "partial",
    },
    modeColumnAvailable,
  };
}

export async function hydrateBudgetFirstPage(userId: string): Promise<BudgetFirstPage | null> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await fetchBudgetFirstPageAttempt(userId);
    } catch (error) {
      if (!isRevisionMismatch(error) || attempt === 2) throw error;
    }
  }
  return null;
}

function isRevisionMismatch(error: unknown): boolean {
  return !!error && typeof error === "object" && "code" in error && error.code === "40001";
}

function mergeById<T extends { id: string }>(remote: T[], local: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of remote) map.set(item.id, item);
  // Local wins for conflicts (keeps unsynced changes visible)
  for (const item of local) map.set(item.id, item);
  return Array.from(map.values());
}

export function mergeBudgetState(
  remote: BudgetState,
  local: BudgetState
): BudgetState {
  return {
    version: 1,
    userId: local.userId,
    persistenceRevision: local.persistenceRevision,
    // Prefer local prefs, but keep any remote keys we don't have.
    prefs: { ...remote.prefs, ...local.prefs },
    incomeSources: dedupePrimaryIncomeSources(
      mergeById(remote.incomeSources, local.incomeSources),
    ),
    cycles: mergeById(remote.cycles, local.cycles),
    categories: mergeById(remote.categories, local.categories),
    transactions: mergeById(remote.transactions, local.transactions),
    updatedAt: new Date().toISOString(),
  };
}

export function hydrateBudgetStateFromRemote(
  userId: string,
  options?: {
    mode?: HydrateMode;
    force?: boolean;
    onStatus?: (status: BudgetHydrationStatus, error?: string | null) => void;
    revisionRestartCount?: number;
  },
): Promise<HydrateResult> {
  const existing = inFlightHydrations.get(userId);
  if (existing) return existing;
  let request: Promise<HydrateResult>;
  request = hydrateBudgetStateFromRemoteOnce(userId, options).finally(() => {
    if (inFlightHydrations.get(userId) === request) inFlightHydrations.delete(userId);
  });
  inFlightHydrations.set(userId, request);
  return request;
}

async function hydrateBudgetStateFromRemoteOnce(
  userId: string,
  options?: {
    mode?: HydrateMode;
    force?: boolean;
    onStatus?: (status: BudgetHydrationStatus, error?: string | null) => void;
    revisionRestartCount?: number;
  }
): Promise<HydrateResult> {
  const generation = beginBudgetHydrationSession(userId);

  try {
    options?.onStatus?.("loading", null);
    await suspendStagedBudgetProjection(userId);
    if (!isBudgetHydrationSessionActive(userId, generation)) {
      return { ok: true, hydrated: false, reason: "no_remote_data" };
    }
    const online = await isOnline();
    if (!isBudgetHydrationSessionActive(userId, generation)) {
      return { ok: true, hydrated: false, reason: "no_remote_data" };
    }
    if (!online) {
      options?.onStatus?.("unavailable", null);
      return { ok: true, hydrated: false, reason: "offline" };
    }
    // Offline-first: the user's pending writes sync before any history scan takes the lock.
    const { flushBudgetQueue } = await import("./budgetSync");
    await flushBudgetQueue(userId).catch(() => undefined);
    if (!isBudgetHydrationSessionActive(userId, generation)) {
      return { ok: true, hydrated: false, reason: "no_remote_data" };
    }
    // Suspension can persist a rollback and advance the local revision. Capture
    // state only after that write so subsequent staged commits use a current CAS.
    const snapshot = await loadBudgetHydrationSnapshot(userId);
    if (!isBudgetHydrationSessionActive(userId, generation)) {
      return { ok: true, hydrated: false, reason: "no_remote_data" };
    }
    const mode = options?.mode ?? (snapshot.queue.items.length > 0 ? "merge" : "replace");
    if (snapshot.queue.items.some((item) => item.kind === "reset_budget")) {
      return { ok: true, hydrated: false, reason: "no_remote_data" };
    }
    const firstPage = await hydrateBudgetFirstPage(userId);
    if (!isBudgetHydrationSessionActive(userId, generation)) {
      return { ok: true, hydrated: false, reason: "no_remote_data" };
    }
    if (!firstPage) {
      options?.onStatus?.("unavailable", null);
      return { ok: true, hydrated: false, reason: "no_remote_data" };
    }
    const engine = resolveEngineMode(
      firstPage.state.prefs.budgetEngineMode,
      snapshot.state.prefs?.budgetEngineMode,
      hasPendingBudgetSettingsUpload(snapshot.queue.items),
    );
    firstPage.state.prefs.budgetEngineMode = engine.mode;
    const stage = snapshot.state.historyStage;
    if (stage && stage.revision === firstPage.revision && stage.windowStart === firstPage.window.windowStart &&
        stage.windowEnd === firstPage.window.windowEnd && stage.cycleIds.join(",") === firstPage.window.cycleIds.join(",")) {
      await resumeHistoryStage(userId, generation, firstPage.revision, firstPage.window, firstPage.state, mode);
    } else {
      await initializeBudgetHistoryFirstPage(
        userId, generation, snapshot.state, snapshot.queue, firstPage.state,
        firstPage.revision, firstPage.window, firstPage.page, mode,
      );
    }
    // After the staged commits, so it cannot invalidate their revision.
    if (engine.backfill && firstPage.modeColumnAvailable) {
      // Best effort: the next load retries it.
      await enqueueMutation(userId, {
        id: uuidv4(), userId, createdAt: new Date().toISOString(), kind: "upsert_profile",
        payload: { id: userId, budget_engine_mode: engine.backfill, enable_auto_reallocation: false },
      }).catch(() => undefined);
    }
    if (!isBudgetHydrationSessionActive(userId, generation)) {
      return { ok: true, hydrated: false, reason: "no_remote_data" };
    }
    options?.onStatus?.("partial", null);
    void continueBudgetHistoryFill(
      userId,
      generation,
      firstPage.revision,
      firstPage.window,
      options?.onStatus,
      options?.revisionRestartCount ?? 0,
    ).catch((error) => {
      if (isBudgetHydrationSessionActive(userId, generation)) {
        options?.onStatus?.("error", error instanceof Error ? error.message : "History sync failed");
      }
    });
    return { ok: true, hydrated: true };
  } catch (e) {
    if (!isBudgetHydrationSessionActive(userId, generation)) {
      return { ok: true, hydrated: false, reason: "no_remote_data" };
    }
    const msg = e instanceof Error ? e.message : "Failed to hydrate budget";
    options?.onStatus?.("error", msg);
    return { ok: false, error: msg };
  }
}

export async function continueBudgetHistoryFill(
  userId: string,
  generation: number,
  revision: string,
  window: BudgetHistoryWindow,
  onStatus?: (status: BudgetHydrationStatus, error?: string | null) => void,
  revisionRestartCount = 0,
): Promise<void> {
  try {
    while (isBudgetHydrationSessionActive(userId, generation)) {
      const current = await loadBudgetState(userId);
      const stage = current.historyStage;
      if (!stage || stage.generation !== generation || stage.revision !== revision) {
        throw new Error("Budget history session was superseded");
      }
      if (!stage.hasMore) {
        await replaceConfirmedWindow(userId, generation, revision, window);
        if (!isBudgetHydrationSessionActive(userId, generation)) return;
        onStatus?.("complete", null);
        return;
      }
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      await readAndCommitHistoryPage(userId, generation, revision, {
        expectedRevision: revision,
        cursor: stage.cursor,
        pageSize: FIRST_PAGE_SIZE,
        timeZone,
        cycleId: window.cycleIds[0] ?? null,
        windowStart: window.windowStart,
        windowEnd: window.windowEnd,
      });
      if (!isBudgetHydrationSessionActive(userId, generation)) return;
    }
  } catch (error) {
    if (!isBudgetHydrationSessionActive(userId, generation)) return;
    if (isRevisionMismatch(error) && revisionRestartCount < 1) {
      if (!isBudgetHydrationSessionActive(userId, generation)) return;
      const restarted = await hydrateBudgetStateFromRemote(userId, {
        force: true,
        onStatus,
        revisionRestartCount: revisionRestartCount + 1,
      });
      if (restarted.ok && restarted.hydrated) return;
      throw new Error(restarted.ok ? "Budget history restart found no remote data" : restarted.error);
    }
    await suspendHistoryStage(userId, generation, revision);
    throw error;
  }
}
