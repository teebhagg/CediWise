import type { BudgetHistoryCoverage, BudgetHistoryStage, BudgetQueue, BudgetState, BudgetTransaction } from "../types/budget";
import { mapBudgetHistoryRow, readBudgetHistoryPage, readBudgetHistoryRevision, type BudgetHistoryPage, type BudgetHistoryPageArgs, type BudgetHistoryWindow } from "./budgetHistoryApi";
import { supabase } from "./supabase";
import {
  loadBudgetQueue,
  loadBudgetQueueWithinHistoryOperation,
  loadBudgetState,
  replayBudgetMutationIntents,
  restoreStagedBudgetHistoryProjection,
  updateBudgetState,
} from "./budgetStorage";
import {
  activateBudgetHistoryGeneration,
  invalidateBudgetHistoryGeneration,
  isBudgetHistoryGenerationActive,
} from "./budgetHistoryGeneration";
import { withBudgetHistoryOperationLock } from "./budgetHistoryOperationLock";
import { hasPendingBudgetSettingsUpload } from "./budgetEngine";

export { activateBudgetHistoryGeneration, invalidateBudgetHistoryGeneration };

function assertGeneration(userId: string, generation: number, state: BudgetState): void {
  if (state.userId !== userId || !isBudgetHistoryGenerationActive(userId, generation)) {
    throw new Error("Budget history scan was superseded");
  }
}

type BudgetSetup = Pick<BudgetState, "prefs" | "incomeSources" | "cycles" | "categories">;

/** Setup rows the server committed for a stage: rolling back a stage must not discard them. */
function committedSetupDependencies(
  queue: BudgetQueue,
  stage: { remoteSetup?: { cycles: { id: string }[]; categories: { id: string }[] } } | null | undefined,
): { cycleIds: Set<string>; categoryIds: Set<string> } {
  const queued = queuedSetupDependencies(queue);
  return {
    cycleIds: new Set<string>([...queued.cycleIds, ...(stage?.remoteSetup?.cycles ?? []).map((row) => row.id)]),
    categoryIds: new Set<string>([...queued.categoryIds, ...(stage?.remoteSetup?.categories ?? []).map((row) => row.id)]),
  };
}

function queuedSetupDependencies(queue: BudgetQueue): { cycleIds: Set<string>; categoryIds: Set<string> } {
  const cycleIds = new Set<string>();
  const categoryIds = new Set<string>();
  for (const item of queue.items) {
    const payload = item.payload && typeof item.payload === "object" ? item.payload as Record<string, unknown> : {};
    if (item.kind === "upsert_cycle" && typeof payload.id === "string") cycleIds.add(payload.id);
    if (["upsert_category", "archive_category", "update_category_limit", "delete_category"].includes(item.kind) && typeof payload.id === "string") {
      categoryIds.add(payload.id);
    }
    if (typeof payload.cycle_id === "string" && ["upsert_category", "archive_category", "update_category_limit"].includes(item.kind)) {
      cycleIds.add(payload.cycle_id);
    }
    if (["insert_transaction", "update_transaction"].includes(item.kind)) {
      if (typeof payload.cycle_id === "string") cycleIds.add(payload.cycle_id);
      if (typeof payload.category_id === "string") categoryIds.add(payload.category_id);
    }
  }
  return { cycleIds, categoryIds };
}

function setupSnapshot(state: BudgetSetup): BudgetSetup {
  return {
    prefs: { ...state.prefs },
    incomeSources: [...state.incomeSources],
    cycles: [...state.cycles],
    categories: [...state.categories],
  };
}

function mergeBudgetSetup(
  current: BudgetSetup,
  remote: BudgetSetup,
  queue: BudgetQueue,
  mode: "replace" | "merge",
): BudgetSetup {
  const payloadId = (item: BudgetQueue["items"][number]) => {
    const payload = item.payload && typeof item.payload === "object" ? item.payload as Record<string, unknown> : {};
    return String(payload.id ?? payload.record_id ?? "");
  };
  const mergeRows = <T extends { id: string }>(
    remoteRows: T[], localRows: T[], pendingUpserts: Set<string>, pendingDeletes: Set<string>,
  ): T[] => {
    const byId = new Map(remoteRows.filter((row) => !pendingDeletes.has(row.id)).map((row) => [row.id, row]));
    for (const row of localRows) {
      if (pendingDeletes.has(row.id)) continue;
      if (pendingUpserts.has(row.id) || (mode === "merge" && !byId.has(row.id))) byId.set(row.id, row);
    }
    return [...byId.values()];
  };
  const pendingCategoryUpserts = new Set(queue.items.filter((item) => item.kind === "upsert_category").map(payloadId).filter(Boolean));
  const pendingCategoryDeletes = new Set(queue.items.filter((item) => item.kind === "delete_category").map(payloadId).filter(Boolean));
  const pendingCycleUpserts = new Set(queue.items.filter((item) => item.kind === "upsert_cycle").map(payloadId).filter(Boolean));
  const pendingIncomeUpserts = new Set(queue.items.filter((item) => item.kind === "upsert_income_source").map(payloadId).filter(Boolean));
  const pendingIncomeDeletes = new Set(queue.items.filter((item) => item.kind === "delete_income_source").map(payloadId).filter(Boolean));
  const pendingProfileUpdate = hasPendingBudgetSettingsUpload(queue.items);
  const prefs = { ...current.prefs, ...remote.prefs };
  if (pendingProfileUpdate) {
    prefs.budgetEngineMode = current.prefs.budgetEngineMode;
    if (current.prefs.paydayDay !== undefined) prefs.paydayDay = current.prefs.paydayDay;
    if (current.prefs.interests !== undefined) prefs.interests = current.prefs.interests;
  }
  return {
    prefs,
    incomeSources: mergeRows(remote.incomeSources, current.incomeSources, pendingIncomeUpserts, pendingIncomeDeletes),
    cycles: mergeRows(remote.cycles, current.cycles, pendingCycleUpserts, new Set()),
    categories: mergeRows(remote.categories, current.categories, pendingCategoryUpserts, pendingCategoryDeletes),
  };
}

function projectStagedRows(
  transactions: BudgetTransaction[],
  rows: BudgetTransaction[],
  queue: BudgetQueue,
): BudgetTransaction[] {
  const payloadId = (item: BudgetQueue["items"][number]) => {
    const payload = item.payload && typeof item.payload === "object" ? item.payload as Record<string, unknown> : {};
    return String(payload.id ?? payload.record_id ?? "");
  };
  const pendingIds = new Set(queue.items.map(payloadId).filter(Boolean));
  const pendingDeletes = new Set(queue.items.filter((item) => item.kind === "delete_transaction").map(payloadId).filter(Boolean));
  const deletedCategories = new Set(queue.items.filter((item) => item.kind === "delete_category").map(payloadId).filter(Boolean));
  const byId = new Map(transactions.map((row) => [row.id, row]));
  for (const row of rows) {
    if (pendingDeletes.has(row.id)) continue;
    const current = byId.get(row.id);
    if (!pendingIds.has(row.id) || !current) {
      byId.set(row.id, deletedCategories.has(String(row.categoryId ?? "")) ? { ...row, categoryId: null } : row);
    }
  }
  return [...byId.values()].filter((row) => !pendingDeletes.has(row.id)).map((row) =>
    deletedCategories.has(String(row.categoryId ?? "")) ? { ...row, categoryId: null } : row,
  );
}

export async function beginHistoryStage(
  userId: string,
  generation: number,
  revision: string,
  window: BudgetHistoryWindow,
): Promise<void> {
  if (window.cycleIds.length > 1) throw new Error("A history window can select only the app's active cycle");
  await withBudgetHistoryOperationLock(userId, async () => {
    activateBudgetHistoryGeneration(userId, generation);
    await updateBudgetState(userId, (state) => {
      assertGeneration(userId, generation, state);
      return {
        ...state,
        historyStage: {
          generation,
          revision,
          windowStart: window.windowStart,
          windowEnd: window.windowEnd,
          cycleIds: [...window.cycleIds],
          rows: [],
          projectedRows: [],
          previousRows: [],
          insertedIds: [],
          cursor: null,
          hasMore: true,
        },
        historyCoverage: {
          revision,
          windowStart: window.windowStart,
          windowEnd: window.windowEnd,
          state: "partial",
        },
      };
    });
  });
}

export async function initializeBudgetHistoryFirstPage(
  userId: string,
  generation: number,
  baseState: BudgetState,
  baseQueue: BudgetQueue,
  remoteState: BudgetState,
  revision: string,
  window: BudgetHistoryWindow,
  page: BudgetHistoryPage,
  mode: "replace" | "merge",
): Promise<void> {
  await withBudgetHistoryOperationLock(userId, async () => {
    if (!isBudgetHistoryGenerationActive(userId, generation)) throw new Error("Budget history scan was superseded");
    if (baseState.userId !== userId || baseQueue.userId !== userId) {
      throw new Error("Budget hydration snapshot belongs to another account");
    }
    const queue = await loadBudgetQueueWithinHistoryOperation(userId);
    const sameQueueIds = (left: BudgetQueue, right: BudgetQueue) =>
      left.items.length === right.items.length && left.items.every((item, index) => item.id === right.items[index]?.id);
    if (!sameQueueIds(queue, baseQueue)) throw new Error("Budget mutation queue changed during hydration");
    if (page.revision !== revision || page.request.expectedRevision !== revision ||
        page.request.windowStart !== window.windowStart || page.request.windowEnd !== window.windowEnd ||
        page.request.cycleId !== (window.cycleIds[0] ?? null)) {
      throw new Error("First budget history page does not match its setup revision or window");
    }
    if (page.rows.some((row) => row.userId !== userId)) {
      throw new Error("First budget history page contains another account's row");
    }

    const payloadId = (item: BudgetQueue["items"][number]) => {
      const payload = item.payload && typeof item.payload === "object" ? item.payload as Record<string, unknown> : {};
      return String(payload.id ?? payload.record_id ?? "");
    };
    const pendingIds = new Set(queue.items.map(payloadId).filter(Boolean));
    const pendingDeletes = new Set(queue.items.filter((item) => item.kind === "delete_transaction").map(payloadId).filter(Boolean));
    await updateBudgetState(userId, (current) => {
      assertGeneration(userId, generation, current);
      if ((current.persistenceRevision ?? 0) !== (baseState.persistenceRevision ?? 0)) {
        throw new Error("Budget state changed while hydration was in flight");
      }
      const priorState = restoreStagedBudgetHistoryProjection(current, pendingIds);
      const setup = mergeBudgetSetup(priorState, remoteState, queue, mode);
      const transactionById = new Map(priorState.transactions.map((row) => [row.id, row]));
      const pendingCategoryDeletes = new Set(queue.items.filter((item) => item.kind === "delete_category").map(payloadId).filter(Boolean));
      for (const [id, row] of transactionById) {
        if (pendingCategoryDeletes.has(String(row.categoryId ?? ""))) {
          transactionById.set(id, { ...row, categoryId: null });
        }
      }
      const previousRows: BudgetTransaction[] = [];
      const previousRowIds = new Set(previousRows.map((row) => row.id));
      const insertedIds: string[] = [];
      const insertedIdSet = new Set(insertedIds);
      const projectedRows: BudgetTransaction[] = [];
      for (const row of page.rows) {
        if (pendingDeletes.has(row.id)) continue;
        const existing = transactionById.get(row.id);
        if (existing && !previousRowIds.has(row.id)) {
          previousRows.push(existing);
          previousRowIds.add(row.id);
        } else if (!existing && !insertedIdSet.has(row.id)) {
          insertedIds.push(row.id);
          insertedIdSet.add(row.id);
        }
        const normalized = pendingCategoryDeletes.has(String(row.categoryId ?? ""))
          ? { ...row, categoryId: null }
          : row;
        if (!pendingIds.has(row.id) || !existing) {
          transactionById.set(row.id, normalized);
          projectedRows.push(normalized);
        }
      }
      const transactions = [...transactionById.values()].filter((row) => !pendingDeletes.has(row.id));
      return {
        ...remoteState,
        ...setup,
        transactions,
        historyCoverage: {
          revision,
          windowStart: window.windowStart,
          windowEnd: window.windowEnd,
          state: "partial",
        },
        historyStage: {
          generation,
          revision,
          windowStart: window.windowStart,
          windowEnd: window.windowEnd,
          cycleIds: [...window.cycleIds],
          rows: page.rows,
          projectedRows,
          previousRows,
          insertedIds,
          previousSetup: setupSnapshot(priorState),
          remoteSetup: setupSnapshot({ ...remoteState, ...setup }),
          cursor: page.nextCursor,
          hasMore: page.hasMore,
        },
        historyConfirmedIds: priorState.historyConfirmedIds ?? [],
      };
    });
  });
}

export async function resumeHistoryStage(
  userId: string,
  generation: number,
  revision: string,
  window: BudgetHistoryWindow,
  remoteState: BudgetState,
  mode: "replace" | "merge",
): Promise<void> {
  await withBudgetHistoryOperationLock(userId, async () => {
    if (!isBudgetHistoryGenerationActive(userId, generation)) throw new Error("Budget history scan was superseded");
    const queue = await loadBudgetQueueWithinHistoryOperation(userId);
    await updateBudgetState(userId, (state) => {
      assertGeneration(userId, generation, state);
      const stage = state.historyStage;
      if (!stage || stage.revision !== revision || stage.windowStart !== window.windowStart ||
          stage.windowEnd !== window.windowEnd || stage.cycleIds.join(",") !== window.cycleIds.join(",")) {
        throw new Error("Saved budget history stage no longer matches remote setup");
      }
      const restored = restoreStagedBudgetHistoryProjection(state);
      const setup = mergeBudgetSetup(restored, remoteState, queue, mode);
      return {
        ...restored,
        ...setup,
        transactions: projectStagedRows(restored.transactions, stage.rows, queue),
        historyCoverage: {
          ...(state.historyCoverage ?? { windowStart: stage.windowStart, windowEnd: stage.windowEnd }),
          state: "partial",
        },
        historyStage: {
          ...stage,
          generation,
          remoteSetup: setupSnapshot({ ...remoteState, ...setup }),
        },
      };
    });
  });
}

export async function commitHistoryStage(
  userId: string,
  generation: number,
  revision: string,
  page: BudgetHistoryPage,
  expectedCursor: BudgetHistoryStage["cursor"],
  nextCursor: BudgetHistoryStage["cursor"],
): Promise<void> {
  if (page.revision !== revision || page.request.expectedRevision !== revision) {
    await markHistoryStageStale(userId, generation, revision);
    throw new Error("Budget history revision changed; staged pages were discarded");
  }
  await withBudgetHistoryOperationLock(userId, async () => {
    const queue = await loadBudgetQueueWithinHistoryOperation(userId);
    const payloadId = (item: BudgetQueue["items"][number]) => {
      const payload = item.payload && typeof item.payload === "object" ? item.payload as Record<string, unknown> : {};
      return String(payload.id ?? payload.record_id ?? "");
    };
    const pendingIds = new Set(queue.items.map(payloadId).filter(Boolean));
    const pendingDeletes = new Set(queue.items.filter((item) => item.kind === "delete_transaction").map(payloadId).filter(Boolean));
    const pendingCategoryDeletes = new Set(queue.items.filter((item) => item.kind === "delete_category").map(payloadId).filter(Boolean));
    await updateBudgetState(userId, (state) => {
      assertGeneration(userId, generation, state);
      const stage = state.historyStage;
      if (!stage || stage.generation !== generation || stage.revision !== revision || page.revision !== revision ||
          page.request.expectedRevision !== revision || page.request.windowStart !== stage.windowStart ||
          page.request.windowEnd !== stage.windowEnd || page.request.cycleId !== (stage.cycleIds[0] ?? null) ||
          page.request.search !== null || page.request.bucket !== null || page.request.monthStart !== null ||
          page.request.monthEnd !== null || !sameCursor(page.request.cursor, expectedCursor) ||
          !sameCursor(stage.cursor, expectedCursor)) {
        throw new Error("Budget history page does not match the active revision, window or cursor");
      }
      if ((page.hasMore && !nextCursor) || (!page.hasMore && nextCursor) ||
          !sameCursor(nextCursor, page.nextCursor)) {
        throw new Error("Budget history cursor does not match the returned page");
      }
      const ids = new Set(stage.rows.map((row) => row.id));
      const rows = [...stage.rows];
      const previousRows = [...(stage.previousRows ?? [])];
      const previousRowIds = new Set(previousRows.map((row) => row.id));
      const insertedIds = [...(stage.insertedIds ?? [])];
      const insertedIdSet = new Set(insertedIds);
      const projectedRows = [...(stage.projectedRows ?? stage.rows)];
      const transactions = new Map(state.transactions.map((row) => [row.id, row]));
      for (const row of page.rows) {
        if (row.userId !== userId) throw new Error("Budget history row belongs to another account");
        const isNewStagedRow = !ids.has(row.id);
        if (isNewStagedRow) {
          ids.add(row.id);
          rows.push(row);
        }
        const existing = transactions.get(row.id);
        if (isNewStagedRow && existing && !previousRowIds.has(row.id)) {
          previousRows.push(existing);
          previousRowIds.add(row.id);
        } else if (isNewStagedRow && !existing && !insertedIdSet.has(row.id)) {
          insertedIds.push(row.id);
          insertedIdSet.add(row.id);
        }
        const normalized = pendingCategoryDeletes.has(String(row.categoryId ?? ""))
          ? { ...row, categoryId: null }
          : row;
        if (!pendingDeletes.has(row.id) && (!pendingIds.has(row.id) || !existing)) {
          transactions.set(row.id, normalized);
          if (isNewStagedRow) projectedRows.push(normalized);
        }
      }
      for (const id of pendingDeletes) transactions.delete(id);
      return {
        ...state,
        transactions: [...transactions.values()],
        historyStage: { ...stage, rows, previousRows, projectedRows, insertedIds, cursor: nextCursor, hasMore: page.hasMore },
        historyCoverage: { revision, windowStart: stage.windowStart, windowEnd: stage.windowEnd, state: "partial" },
      };
    });
  });
}

/** Fetch a page and commit it; SQLSTATE 40001 means the RPC rejected its revision. */
export async function readAndCommitHistoryPage(
  userId: string,
  generation: number,
  revision: string,
  args: BudgetHistoryPageArgs,
): Promise<BudgetHistoryPage> {
  try {
    const page = await readBudgetHistoryPage(args);
    const state = await loadBudgetState(userId);
    const cursor = state.historyStage?.cursor ?? null;
    await commitHistoryStage(userId, generation, revision, page, cursor, page.nextCursor);
    return page;
  } catch (error) {
    if (isSerializationFailure(error)) await markHistoryStageStale(userId, generation, revision);
    throw error;
  }
}

function isSerializationFailure(error: unknown): boolean {
  return !!error && typeof error === "object" && "code" in error && error.code === "40001";
}

function sameCursor(left: BudgetHistoryStage["cursor"], right: BudgetHistoryStage["cursor"]): boolean {
  return left === right || (!!left && !!right && left.value === right.value && left.id === right.id);
}

function isInWindow(row: BudgetTransaction, window: BudgetHistoryWindow): boolean {
  const date = Date.parse(row.occurredAt);
  return window.cycleIds.includes(row.cycleId) || (date >= Date.parse(window.windowStart) && date < Date.parse(window.windowEnd));
}

async function confirmLegacyRows(userId: string, revision: string, ids: string[]): Promise<BudgetTransaction[]> {
  if (!ids.length) return [];
  if (!supabase) throw new Error("Cannot verify legacy budget history while offline");
  const rows: BudgetTransaction[] = [];
  for (let start = 0; start < ids.length; start += 500) {
    const { data, error } = await supabase.rpc("read_budget_history_rows", {
      p_expected_revision: revision,
      p_ids: ids.slice(start, start + 500),
    });
    if (error) throw error;
    const record = (Array.isArray(data) ? data[0] : data) as { revision?: unknown; rows?: unknown } | null;
    if (!record || String(record.revision) !== revision || !Array.isArray(record.rows)) {
      throw new Error("Legacy history verification returned a different revision");
    }
    const requested = new Set(ids.slice(start, start + 500));
    for (const item of record.rows) {
      const row = mapBudgetHistoryRow(item);
      if (row.userId !== userId || !requested.has(row.id)) {
        throw new Error("Legacy history lookup returned an unexpected row");
      }
      rows.push(row);
    }
  }
  return rows;
}

export async function replaceConfirmedWindow(
  userId: string,
  generation: number,
  revision: string,
  window: BudgetHistoryWindow,
): Promise<void> {
  let state = await loadBudgetState(userId);
  assertGeneration(userId, generation, state);
  const stage = state.historyStage;
  if (!stage || stage.generation !== generation || stage.revision !== revision || stage.hasMore ||
      stage.windowStart !== window.windowStart || stage.windowEnd !== window.windowEnd ||
      [...stage.cycleIds].sort().join(",") !== [...window.cycleIds].sort().join(",")) {
    throw new Error("Budget history stage is incomplete or out of date");
  }
  const oldRows = state.transactions;
  const confirmed = new Set(state.historyConfirmedIds ?? []);
  const stagedIds = new Set(stage.rows.map((row) => row.id));
  const queue = await loadBudgetQueue(userId);
  const mutationId = (item: (typeof queue.items)[number]) => {
    const payload = item.payload && typeof item.payload === "object" ? item.payload as Record<string, unknown> : {};
    return String(payload.id ?? payload.record_id ?? "");
  };
  const pendingIds = new Set(queue.items.map(mutationId).filter(Boolean));
  const legacyIds = oldRows.filter((row) => isInWindow(row, window) && !confirmed.has(row.id) &&
    !stagedIds.has(row.id) && !pendingIds.has(row.id)).map((row) => row.id);
  let legacyRemote: BudgetTransaction[];
  try {
    legacyRemote = await confirmLegacyRows(userId, revision, legacyIds);
    // The server check is a network call, so it runs outside the history lock. A hung
    // request must not block queue writes (saves) that also need the lock.
    const checkedRevision = await readBudgetHistoryRevision(revision);
    if (checkedRevision !== revision) throw new Error("Budget history revision changed during the scan");
    await withBudgetHistoryOperationLock(userId, async () => {
      const latestQueue = await loadBudgetQueueWithinHistoryOperation(userId);
      const latestPendingIds = new Set(latestQueue.items.map(mutationId).filter(Boolean));
      const latestPendingDeletes = new Set(latestQueue.items.filter((item) => item.kind === "delete_transaction").map(mutationId).filter(Boolean));
      const remoteLegacyIds = new Set(legacyRemote.map((row) => row.id));
      await updateBudgetState(userId, (current) => {
        assertGeneration(userId, generation, current);
        const currentStage = current.historyStage;
        if (!currentStage || currentStage.generation !== generation || currentStage.revision !== revision || currentStage.hasMore ||
            currentStage.windowStart !== window.windowStart || currentStage.windowEnd !== window.windowEnd ||
            [...currentStage.cycleIds].sort().join(",") !== [...window.cycleIds].sort().join(",") ||
            !sameCursor(currentStage.cursor, stage.cursor) || !sameRows(currentStage.rows, stage.rows)) {
          throw new Error("Budget history stage changed during final verification");
        }
        const currentConfirmed = new Set(current.historyConfirmedIds ?? []);
        const stillUnverified = current.transactions
          .filter((row) => isInWindow(row, window) && !currentConfirmed.has(row.id) &&
            !stage.rows.some((staged) => staged.id === row.id) && !latestPendingIds.has(row.id))
          .map((row) => row.id);
        if (stillUnverified.some((id) => !legacyIds.includes(id))) {
          throw new Error("New unverified rows arrived while the history scan was finalizing");
        }

        const latestPendingCategoryDeletes = new Set(latestQueue.items.filter((item) => item.kind === "delete_category").map(mutationId).filter(Boolean));
        const serverRows = new Map(stage.rows.filter((row) => !latestPendingDeletes.has(row.id)).map((row) => [
          row.id,
          latestPendingCategoryDeletes.has(String(row.categoryId ?? "")) ? { ...row, categoryId: null } : row,
        ]));
        for (const row of legacyRemote) {
          if (isInWindow(row, window) && !latestPendingDeletes.has(row.id)) {
            serverRows.set(row.id, latestPendingCategoryDeletes.has(String(row.categoryId ?? ""))
              ? { ...row, categoryId: null }
              : row);
          }
        }
        // A missing ID lookup is unresolved legacy data, not proof of deletion.
        const unresolvedIds = new Set(legacyIds.filter((id) => !remoteLegacyIds.has(id)));
        const keep = current.transactions.filter((row) =>
          !latestPendingDeletes.has(row.id) && (latestPendingIds.has(row.id) ||
            (!serverRows.has(row.id) && (!isInWindow(row, window) || unresolvedIds.has(row.id))))
        );
        const merged = [...keep, ...serverRows.values()].filter((row, index, rows) => rows.findIndex((item) => item.id === row.id) === index);
        const nextConfirmed = new Set(current.historyConfirmedIds ?? []);
        for (const row of current.transactions) if (isInWindow(row, window)) nextConfirmed.delete(row.id);
        for (const row of serverRows.values()) nextConfirmed.add(row.id);
        const coverage: BudgetHistoryCoverage = {
          revision,
          windowStart: window.windowStart,
          windowEnd: window.windowEnd,
          state: "complete",
          checkedAt: new Date().toISOString(),
        };
        return {
          ...current,
          transactions: merged,
          historyCoverage: coverage,
          historyStage: null,
          historyConfirmedIds: [...nextConfirmed],
        };
      });
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (isSerializationFailure(error) || /revision changed|stage changed|out of date/i.test(message)) {
      await markHistoryStageStale(userId, generation, revision);
    } else {
      await suspendHistoryStage(userId, generation, revision);
    }
    throw error;
  }
}

export async function discardHistoryStage(userId: string, generation: number): Promise<void> {
  await markHistoryStageStale(userId, generation);
}

export async function suspendHistoryStage(userId: string, generation: number, revision: string): Promise<void> {
  await withBudgetHistoryOperationLock(userId, async () => {
    const queue = await loadBudgetQueueWithinHistoryOperation(userId);
    const payloadId = (item: BudgetQueue["items"][number]) => {
      const payload = item.payload && typeof item.payload === "object" ? item.payload as Record<string, unknown> : {};
      return String(payload.id ?? payload.record_id ?? "");
    };
    const pendingIds = new Set(queue.items.map(payloadId).filter(Boolean));
    await updateBudgetState(userId, (current) => {
      const stage = current.historyStage;
      if (!isBudgetHistoryGenerationActive(userId, generation) || !stage || stage.generation !== generation || stage.revision !== revision) {
        return current;
      }
      // The server's committed setup is not a local change: keep it when the fill is suspended.
      const restored = replayBudgetMutationIntents(
        restoreStagedBudgetHistoryProjection(current, pendingIds, committedSetupDependencies(queue, stage)),
        queue,
      );
      return {
        ...restored,
        historyCoverage: { ...(current.historyCoverage ?? { windowStart: stage.windowStart, windowEnd: stage.windowEnd }), state: "stale" },
      };
    });
  });
}

/** Roll back any visible partial projection before a new attempt can supersede it. */
export async function suspendStagedBudgetProjection(userId: string): Promise<void> {
  await withBudgetHistoryOperationLock(userId, async () => {
    const queue = await loadBudgetQueueWithinHistoryOperation(userId);
    const payloadId = (item: BudgetQueue["items"][number]) => {
      const payload = item.payload && typeof item.payload === "object" ? item.payload as Record<string, unknown> : {};
      return String(payload.id ?? payload.record_id ?? "");
    };
    const pendingIds = new Set(queue.items.map(payloadId).filter(Boolean));
    await updateBudgetState(userId, (current) => {
      if (!current.historyStage) return current;
      const dependencies = committedSetupDependencies(queue, current.historyStage);
      const restored = replayBudgetMutationIntents(
        restoreStagedBudgetHistoryProjection(current, pendingIds, dependencies),
        queue,
      );
      return {
        ...restored,
        historyCoverage: {
          ...(current.historyCoverage ?? { windowStart: current.historyStage.windowStart, windowEnd: current.historyStage.windowEnd }),
          state: "stale",
        },
      };
    });
  });
}

async function markHistoryStageStale(userId: string, generation: number, revision?: string): Promise<void> {
  await withBudgetHistoryOperationLock(userId, async () => {
    const queue = await loadBudgetQueueWithinHistoryOperation(userId);
    const payloadId = (item: BudgetQueue["items"][number]) => {
      const payload = item.payload && typeof item.payload === "object" ? item.payload as Record<string, unknown> : {};
      return String(payload.id ?? payload.record_id ?? "");
    };
    const pendingIds = new Set(queue.items.map(payloadId).filter(Boolean));
    await updateBudgetState(userId, (current) => {
      const stage = current.historyStage;
      if (!isBudgetHistoryGenerationActive(userId, generation) || !stage || stage.generation !== generation ||
          (revision !== undefined && stage.revision !== revision)) return current;
      const dependencies = committedSetupDependencies(queue, stage);
      const restored = replayBudgetMutationIntents(
        restoreStagedBudgetHistoryProjection(current, pendingIds, dependencies),
        queue,
      );
      return {
        ...restored,
        historyStage: null,
        historyCoverage: { ...(current.historyCoverage ?? { windowStart: "", windowEnd: "" }), state: "stale" },
      };
    });
  });
}

function sameRows(left: BudgetTransaction[], right: BudgetTransaction[]): boolean {
  return left.length === right.length && left.every((row, index) =>
    row.id === right[index]?.id && row.occurredAt === right[index]?.occurredAt && row.cycleId === right[index]?.cycleId
  );
}
