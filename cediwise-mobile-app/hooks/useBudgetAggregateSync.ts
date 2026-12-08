import { useCallback, useEffect, useMemo, useRef } from "react";

import { useBudgetAggregateStore } from "../stores/budgetAggregateStore";
import { useBudgetStore } from "../stores/budgetStore";
import {
  claimBudgetCycleStaleRecovery,
  readBudgetCycleTotalsForUser,
} from "../utils/budgetAggregateApi";
import {
  BUDGET_AGGREGATE_MUTATION_KINDS,
  hasBudgetAggregateMutation,
  hasPendingBudgetAggregateMutation,
} from "../utils/budgetAggregateMutations";
import {
  acceptBudgetAggregateResult,
  createBudgetAggregateEntry,
  invalidateBudgetAggregateEntries,
  markBudgetAggregateStale,
  markBudgetAggregateUnavailable,
  type BudgetAggregateMutation,
} from "../utils/budgetAggregateState";
import type { BudgetCycleAggregate } from "../utils/budgetAggregateApi";
import { hydrateBudgetStateFromRemote } from "../utils/budgetHydrate";
import { budgetHydrationAttemptKey } from "../utils/budgetHydrationAttempt";
import { loadBudgetQueue } from "../utils/budgetStorage";

/**
 * The single owner of server cycle totals: refreshes stale history and reads
 * totals into `useBudgetAggregateStore`. Mount exactly once, at the app root.
 */
export function useBudgetAggregateSync(userId?: string | null): void {
  const owned = useBudgetStore((store) => store.userId === (userId ?? null));
  const state = useBudgetStore((store) => (owned ? store.state : null));
  const queue = useBudgetStore((store) => (owned ? store.queue : null));
  const isLoading = useBudgetStore((store) => store.isLoading);
  const setCycleAggregates = useBudgetAggregateStore((store) => store.setCycleAggregates);
  const aggregateHydrationAttemptRef = useRef<string | null>(null);

  useEffect(() => {
    aggregateHydrationAttemptRef.current = null;
    useBudgetAggregateStore.getState().reset(userId ?? null);
  }, [userId]);

  const hydrateFromRemote = useCallback(
    async (_options?: { force?: boolean }) => {
      if (!userId || useBudgetStore.getState().userId !== userId) return;
      const res = await hydrateBudgetStateFromRemote(userId, {
        onStatus: (status, error) => {
          useBudgetStore.getState().setHydrationStatus(userId, status, error);
        },
      });
      if (res.ok && res.hydrated) await useBudgetStore.getState().reload();
    },
    [userId],
  );

  const cycleIdsKey = useMemo(
    () => (state?.cycles ?? []).map((item) => item.id).sort().join(","),
    [state?.cycles],
  );
  const aggregateMutationItems = useMemo(
    () => (queue?.items ?? []).filter((item) => BUDGET_AGGREGATE_MUTATION_KINDS.has(item.kind)),
    [queue?.items],
  );
  const aggregateMutationKey = aggregateMutationItems.map((item) => `${item.id}:${item.lastError ?? ""}`).join("|");

  useEffect(() => {
    if (!userId || isLoading || !state || aggregateMutationItems.length > 0) return;
    const attemptKey = budgetHydrationAttemptKey(userId, state);
    if (!attemptKey || aggregateHydrationAttemptRef.current === attemptKey) return;
    aggregateHydrationAttemptRef.current = attemptKey;
    void hydrateFromRemote({ force: true }).catch(() => undefined);
  }, [aggregateMutationItems.length, hydrateFromRemote, isLoading, state, userId]);

  useEffect(() => {
    if (!userId || isLoading || !state) return;
    const cycleIds = cycleIdsKey ? cycleIdsKey.split(",") : [];
    if (cycleIds.length === 0) {
      setCycleAggregates({});
      return;
    }
    if (aggregateMutationItems.length > 0) {
      setCycleAggregates((previous) => {
        const entries = cycleIds.map((cycleId) => createBudgetAggregateEntry(
          { kind: "cycle", cycleId },
          previous[cycleId] ?? markBudgetAggregateUnavailable<BudgetCycleAggregate>(),
        ));
        const invalidated = aggregateMutationItems.reduce((current, item) => {
          const payload = item.payload && typeof item.payload === "object" ? item.payload : {};
          const isDebtPayment = item.kind === "record_debt_payment" || item.kind === "void_debt_payment";
          const entity = item.kind.includes("transaction") || isDebtPayment ? "transaction" : "category";
          const operation = item.kind === "insert_transaction" || item.kind === "record_debt_payment" || item.kind === "upsert_category" ? "create"
            : item.kind === "update_transaction" || item.kind === "archive_category" || item.kind === "update_category_limit" ? "update"
              : item.kind === "void_debt_payment" ? "update"
              : "delete";
          const mutation: BudgetAggregateMutation = {
            entity,
            operation,
            state: item.lastError ? "unresolved" : "pending",
            after: {
              ...(typeof payload.cycle_id === "string" ? { cycleId: payload.cycle_id } : {}),
              ...(payload.bucket === "needs" || payload.bucket === "wants" || payload.bucket === "savings" ? { bucket: payload.bucket } : {}),
              ...(payload.category_id === null || typeof payload.category_id === "string" ? { categoryId: payload.category_id } : {}),
              ...(typeof payload.occurred_at === "string" ? { occurredAt: payload.occurred_at } : {}),
            },
          };
          return invalidateBudgetAggregateEntries(current, mutation);
        }, entries);
        return Object.fromEntries(invalidated.map((entry) => [entry.scope.kind === "cycle" ? entry.scope.cycleId : entry.key, entry.state]));
      });
      return;
    }

    const coverage = state.historyCoverage;
    if (!coverage?.revision || (coverage.state !== "partial" && coverage.state !== "complete")) {
      setCycleAggregates((previous) => Object.fromEntries(cycleIds.map((cycleId) => [
        cycleId,
        markBudgetAggregateStale(previous[cycleId]),
      ])));
      return;
    }
    let cancelled = false;
    const revision = coverage.revision;
    const expectedIds = [...cycleIds].sort();
    setCycleAggregates((previous) => Object.fromEntries(cycleIds.map((cycleId) => [
      cycleId,
      markBudgetAggregateStale(previous[cycleId]),
    ])));
    void (async () => {
      const durableQueue = await loadBudgetQueue(userId);
      const beforeRead = useBudgetStore.getState();
      if (cancelled || beforeRead.userId !== userId || beforeRead.state?.historyCoverage?.revision !== revision ||
          hasPendingBudgetAggregateMutation() || hasBudgetAggregateMutation(durableQueue.items)) return;

      const result = await readBudgetCycleTotalsForUser(userId, cycleIds, revision);
      const durableQueueAfterRead = await loadBudgetQueue(userId);
      const current = useBudgetStore.getState();
      const currentIds = (current.state?.cycles ?? []).map((cycle) => cycle.id).sort();
      const currentCoverageState = current.state?.historyCoverage?.state;
      if (cancelled || current.userId !== userId || current.state?.historyCoverage?.revision !== revision ||
          (currentCoverageState !== "partial" && currentCoverageState !== "complete") ||
          hasBudgetAggregateMutation(current.queue?.items ?? []) || hasBudgetAggregateMutation(durableQueueAfterRead.items) ||
          currentIds.length !== expectedIds.length || currentIds.some((id, index) => id !== expectedIds[index])) return;
      const next = Object.fromEntries(result.cycles.map((cycle) => [
        cycle.cycleId,
        acceptBudgetAggregateResult({ value: cycle, revision: result.revision, checkedAt: result.checkedAt }, revision, cycle.count === 0),
      ]));
      setCycleAggregates(next);
    })().catch((error) => {
      if (cancelled) return;
      setCycleAggregates((previous) => Object.fromEntries(cycleIds.map((cycleId) => [
        cycleId,
        markBudgetAggregateStale(previous[cycleId]),
      ])));
      const current = useBudgetStore.getState();
      const currentCoverageState = current.state?.historyCoverage?.state;
      if (error instanceof Error && "kind" in error && error.kind === "stale" &&
          current.userId === userId && current.state?.historyCoverage?.revision === revision &&
          (currentCoverageState === "partial" || currentCoverageState === "complete") &&
          !hasBudgetAggregateMutation(current.queue?.items ?? [])) {
        void loadBudgetQueue(userId).then((durableQueue) => {
          const latest = useBudgetStore.getState();
          const latestCoverageState = latest.state?.historyCoverage?.state;
          if (cancelled || latest.userId !== userId || latest.state?.historyCoverage?.revision !== revision ||
              (latestCoverageState !== "partial" && latestCoverageState !== "complete") ||
              hasBudgetAggregateMutation(latest.queue?.items ?? []) || hasBudgetAggregateMutation(durableQueue.items) ||
              !claimBudgetCycleStaleRecovery(userId, revision)) return;
          return hydrateFromRemote({ force: true });
        }).catch(() => undefined);
      }
    });
    return () => { cancelled = true; };
  }, [aggregateMutationKey, aggregateMutationItems, cycleIdsKey, hydrateFromRemote, isLoading, state, userId]);
}
