import { usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";
import { StandardHeader } from "@/components/CediWiseHeader";
import { BackButton } from "@/components/BackButton";
import { AppTextField } from "@/components/AppTextField";
import { retryOnStateRevisionChange } from "@/utils/budgetMutationBase";
import { ButtonText } from "@/components/ButtonText";
import { CategoryIcon } from "@/components/CategoryIcon";
import { categoryIconBackgroundColor, getCategoryIcon, type CategoryIconName } from "@/constants/categoryIcons";
import { PrimaryButton } from "@/components/PrimaryButton";
import { FeatureLockSheet } from "@/components/FeatureLockSheet";
import { NativeFilterChip } from "@/components/common/NativeFilterChip";
import * as Haptics from "expo-haptics";
import { Stack } from "expo-router";
import { Calendar, Download, Pencil, Search, Trash2, WifiOff } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, Platform, ScrollView, SectionList, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { KeyboardAvoidingView, useKeyboardState } from "react-native-keyboard-controller";
import { MonthYearPickerModal } from "@/components/common/MonthYearPickerModal";
import { EditConflictDialog } from "@/components/features/expenses/EditConflictDialog";
import { EDIT_CONFLICT_ERROR } from "@/utils/editConflicts";
import { confirmConflictWriteSaved } from "@/utils/editConflictResolution";
import { confirmExpenseDelete } from "@/utils/expenseDeleteFlow";
import { AddExpenseMenu } from "@/components/features/expenses/AddExpenseMenu";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BatchTransactionModal } from "@/components/BatchTransactionModal";
import { BudgetTransactionModal } from "@/components/BudgetTransactionModal";
import { Card } from "@/components/Card";
import { ConfirmModal } from "@/components/ConfirmModal";
import { useAppToast } from "@/hooks/useAppToast";
import { useConnectivity } from "@/hooks/useConnectivity";
import { useAuth } from "@/hooks/useAuth";
import { useTierContext } from "@/contexts/TierContext";
import { useBudget } from "@/hooks/useBudget";
import { useBudgetStore } from "@/stores/budgetStore";
import type { BudgetBucket, BudgetTransaction } from "@/types/budget";
import { bucketLabel } from "@/utils/budgetHelpers";
import { assertExpenseHistoryOwner, summarizeExpenseRowsByMonth, useExpenseHistory, type ExpenseMonthTotal } from "@/utils/expenseHistory";
import { filterLocalExpenseExportRows } from "@/utils/expenseLocalExport";
import { createExportOwnerGuard } from "@/utils/expenseExportOwnerGuard";
import { presentAfterSheetSettles } from "@/utils/exportSharePresentation";
import { observeExpenseExportCacheCleanup, expenseExportUnavailableMessage, isExpenseExportDisabled, loadAllExpenseExportRows, saveExpenseHistoryCsv, shareExpenseHistoryCsv, UNCATEGORIZED_CATEGORY_FILTER, type ExpenseExportFilters } from "@/utils/expenseHistoryExport";
import { formatCurrency } from "@/utils/formatCurrency";
import { createReconnectRetryGate } from "@/utils/reconnectRetry";
import { unsyncedExpenseStatus } from "@/utils/unsyncedExpenses";
import { confirmExportAllowed, shouldInvalidatePreparedExpenseExport } from "@/utils/expenseExportEntitlement";
import { loadBudgetQueue } from "@/utils/budgetStorage";
import { getStandardHeaderBodyOffsetTop, getStandardHeaderWithBottomBodyOffsetTop } from "@/utils/screenHeaderInsets";

type ExpenseSection = {
  monthKey: string;
  title: string;
  subtotal: ExpenseMonthTotal;
  data: BudgetTransaction[];
};

/**
 * Width reserved on each side of the centred header title. The header actions
 * (offline icon, calendar, add) must fit inside it; otherwise they overflow
 * into the title, which is what made the Offline pill overlap "Expenses".
 */
const PENDING_HISTORY_WRITE_KINDS: string[] = ["insert_transaction", "update_transaction", "delete_transaction", "upsert_category", "archive_category", "update_category_limit", "delete_category"];
const EXPENSES_HEADER_SIDE_WIDTH = 128;

function monthYearKey(iso: string | Date, timeZone: string): string {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit" }).formatToParts(d);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  return year && month ? `${year}-${month}` : "";
}

function formatMonthYearTitle(key: string): string {
  const [ys, ms] = key.split("-");
  const y = Number(ys);
  const mo = Number(ms);
  if (!y || !mo) return key;
  return new Date(y, mo - 1, 1).toLocaleString("en-GB", {
    month: "long",
    year: "numeric",
  });
}

function expenseDateAndNoteLabel(transaction: BudgetTransaction): string {
  const date = new Date(transaction.occurredAt).toLocaleDateString("en-GB", {
    month: "short",
    day: "numeric",
  });
  const note = transaction.note?.trim();
  return note ? `${date} • ${note}` : date;
}

export default function ExpensesScreen() {
  const { user } = useAuth();
  const { canExportExpenses, isLoading: tierLoading, refreshTierForDecision } = useTierContext();
  const { isConnected } = useConnectivity();
  const {
    state,
    queue,
    activeCycle,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    submitBatchTransactions,
    syncBatch,
  } = useBudget(user?.id);

  const [filter, setFilter] = useState<"all" | BudgetBucket>("all");
  const [searchText, setSearchText] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [preparedExport, setPreparedExport] = useState<{
    ownerId: string;
    revision: string;
    filters: ExpenseExportFilters;
    categoryNames: Record<string, string>;
    rows: BudgetTransaction[];
    complete?: boolean;
    generation: number;
    source: "local" | "server";
  } | null>(null);
  const [preparingExport, setPreparingExport] = useState(false);
  const [exportFooterHeight, setExportFooterHeight] = useState(0);
  const [sharingExport, setSharingExport] = useState(false);
  const [showExportUpgrade, setShowExportUpgrade] = useState(false);
  const [categoryHistory, setCategoryHistory] = useState<{ queryKey: string; rows?: BudgetTransaction[]; error?: string } | null>(null);
  const [categoryRetryVersion, setCategoryRetryVersion] = useState(0);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [editingTx, setEditingTx] = useState<BudgetTransaction | null>(null);
  const [txToDelete, setTxToDelete] = useState<BudgetTransaction | null>(null);
  const actionOwnerRef = useRef(user?.id);
  const exportGenerationRef = useRef(0);
  useEffect(() => {
    if (actionOwnerRef.current === user?.id) return;
    actionOwnerRef.current = user?.id;
    exportGenerationRef.current += 1;
    setEditingTx(null);
    setTxToDelete(null);
    setShowAddModal(false);
  }, [user?.id]);
  const [selectedMonthAndYear, setSelectedMonthAndYear] = useState<
    string | null
  >(null);
  const [tempSelectedMonthAndYear, setTempSelectedMonthAndYear] = useState<
    string | null
  >(null);
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  const keyboardVisible = useKeyboardState((keyboard) => keyboard.isVisible);
  const insets = useSafeAreaInsets();
  const { showError, showInfo, showSuccess } = useAppToast();
  const isActionOwnerCurrent = actionOwnerRef.current === user?.id;
  const visibleEditingTx = isActionOwnerCurrent && editingTx?.userId === user?.id ? editingTx : null;
  const visibleTxToDelete = isActionOwnerCurrent && txToDelete?.userId === user?.id ? txToDelete : null;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const hasPendingHistoryWrite = (queue?.items ?? []).some((item) =>
    PENDING_HISTORY_WRITE_KINDS.includes(item.kind),
  );
  const expenseHistory = useExpenseHistory(user?.id ? {
    userId: user.id,
    search: debouncedSearch,
    bucket: filter,
    month: selectedMonthAndYear,
    timeZone,
  } : null, hasPendingHistoryWrite);
  const refreshExpenseHistory = expenseHistory.refresh;
  const categoryQueryKey = JSON.stringify([user?.id, debouncedSearch, filter, selectedMonthAndYear, timeZone, selectedCategoryId, expenseHistory.revision, categoryRetryVersion]);

  useEffect(() => {
    const subscription = observeExpenseExportCacheCleanup((listener) => AppState.addEventListener("change", listener));
    return () => subscription.remove();
  }, []);

  const activeCycleId = activeCycle?.id ?? null;
  const cycleCategories = useMemo(() => {
    if (!state || !activeCycleId) return [];
    return state.categories.filter((c) => c.cycleId === activeCycleId && !c.isArchived);
  }, [state, activeCycleId]);

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedSearch(searchText), 250);
    return () => clearTimeout(timeout);
  }, [searchText]);

  const pendingTransactionMutations = useMemo(() => (queue && queue.userId === user?.id ? queue.items : []).filter((item) =>
    ["insert_transaction", "update_transaction", "delete_transaction"].includes(item.kind),
  ), [queue?.items, queue?.userId, user?.id]);
  const unsyncedStatus = useMemo(() => unsyncedExpenseStatus(pendingTransactionMutations), [pendingTransactionMutations]);
  const pendingTransactionIds = useMemo(() => new Set(
    pendingTransactionMutations.map((item) => String(item.payload.id ?? "")),
  ), [pendingTransactionMutations]);
  const deletedTransactionIds = useMemo(() => new Set(pendingTransactionMutations
    .filter((item) => item.kind === "delete_transaction")
    .map((item) => String(item.payload.id ?? ""))), [pendingTransactionMutations]);
  const pendingLocalTransactions = useMemo(() => (state && state.userId === user?.id ? state.transactions : []).filter((transaction) =>
    pendingTransactionIds.has(transaction.id) && !deletedTransactionIds.has(transaction.id),
  ), [deletedTransactionIds, pendingTransactionIds, state?.transactions, state?.userId, user?.id]);
  // A complete on-device ledger lets export run offline, so the blocking message only applies without it.
  const localLedgerComplete = useBudgetStore((s) => s.state?.historyCoverage?.state === "complete");
  const exportUnavailableMessage = localLedgerComplete || isConnected === false
    ? null
    : expenseExportUnavailableMessage(hasPendingHistoryWrite, expenseHistory.cachedFallback);
  useEffect(() => {
    if (!shouldInvalidatePreparedExpenseExport({
      hasPreparedExport: preparedExport !== null,
      tierLoading,
      canExportExpenses,
    })) return;
    setPreparedExport(null);
  }, [canExportExpenses, preparedExport, tierLoading]);
  useEffect(() => {
    if (!selectedCategoryId || !user?.id || !expenseHistory.revision) {
      return;
    }
    if (hasPendingHistoryWrite || expenseHistory.cachedFallback) {
      return;
    }
    let active = true;
    void loadAllExpenseExportRows({ userId: user.id, search: debouncedSearch, bucket: filter, month: selectedMonthAndYear, timeZone }, selectedCategoryId)
      .then((result) => {
        if (!active) return;
        if (result.revision !== expenseHistory.revision) {
          refreshExpenseHistory();
          return;
        }
        setCategoryHistory({ queryKey: categoryQueryKey, rows: result.rows });
      })
      .catch((error) => { if (active) setCategoryHistory({ queryKey: categoryQueryKey, error: error instanceof Error ? error.message : "Complete history could not be loaded." }); });
    return () => { active = false; };
  }, [selectedCategoryId, user?.id, hasPendingHistoryWrite, expenseHistory.cachedFallback, expenseHistory.revision, refreshExpenseHistory, debouncedSearch, filter, selectedMonthAndYear, timeZone, categoryQueryKey, categoryRetryVersion]);
  const categorySnapshotCurrent = categoryHistory?.queryKey === categoryQueryKey && categoryHistory.rows !== undefined;
  const categorySnapshotError = categoryHistory?.queryKey === categoryQueryKey ? categoryHistory.error : undefined;
  const loadingCategoryHistory = Boolean(selectedCategoryId && user?.id && expenseHistory.revision && !hasPendingHistoryWrite && !expenseHistory.cachedFallback && !categorySnapshotCurrent && !categorySnapshotError);
  const categoryMonthTotals = useMemo(() => {
    if (!categorySnapshotCurrent || hasPendingHistoryWrite || expenseHistory.cachedFallback || !categoryHistory?.rows) return {};
    return summarizeExpenseRowsByMonth(categoryHistory.rows, timeZone);
  }, [categoryHistory?.rows, categorySnapshotCurrent, expenseHistory.cachedFallback, hasPendingHistoryWrite, timeZone]);
  const displayedTransactions = useMemo(() => {
    const historyRows = selectedCategoryId && !hasPendingHistoryWrite && !expenseHistory.cachedFallback
      ? categoryHistory?.queryKey === categoryQueryKey && categoryHistory.rows ? categoryHistory.rows : []
      : expenseHistory.rows;
    const byId = new Map(historyRows
      .filter((transaction) => !pendingTransactionIds.has(transaction.id))
      .map((transaction) => [transaction.id, transaction]));
    const search = debouncedSearch.trim().toLocaleLowerCase();
    for (const transaction of pendingLocalTransactions) {
      if (filter !== "all" && transaction.bucket !== filter) continue;
      if (selectedMonthAndYear && monthYearKey(transaction.occurredAt, timeZone) !== selectedMonthAndYear) continue;
      const category = transaction.categoryId
        ? state?.categories.find((item) => item.id === transaction.categoryId)?.name ?? "Uncategorized"
        : "Uncategorized";
      if (search && !transaction.note?.toLowerCase().includes(search) && !category.toLowerCase().includes(search)) continue;
      if (selectedCategoryId === UNCATEGORIZED_CATEGORY_FILTER && (transaction.categoryId || transaction.debtId)) continue;
      if (selectedCategoryId && selectedCategoryId !== UNCATEGORIZED_CATEGORY_FILTER && transaction.categoryId !== selectedCategoryId) continue;
      byId.set(transaction.id, transaction);
    }
    return [...byId.values()].filter((transaction) => selectedCategoryId === UNCATEGORIZED_CATEGORY_FILTER
      ? !transaction.categoryId && !transaction.debtId
      : !selectedCategoryId || transaction.categoryId === selectedCategoryId);
  }, [categoryHistory, categoryQueryKey, debouncedSearch, expenseHistory.cachedFallback, expenseHistory.rows, filter, hasPendingHistoryWrite, pendingLocalTransactions, pendingTransactionIds, selectedCategoryId, selectedMonthAndYear, state?.categories, timeZone]);

  const expenseSections = useMemo((): ExpenseSection[] => {
    const txs = [...displayedTransactions];
    txs.sort(
      (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime(),
    );
    const byMonth = new Map<string, BudgetTransaction[]>();
    for (const t of txs) {
      const key = monthYearKey(t.occurredAt, timeZone);
      if (!byMonth.has(key)) byMonth.set(key, []);
      byMonth.get(key)!.push(t);
    }
    const keys = Array.from(byMonth.keys()).sort((a, b) => b.localeCompare(a));
    return keys.map((monthKey) => {
      const data = byMonth.get(monthKey)!;
      return {
        monthKey,
        title: formatMonthYearTitle(monthKey),
        subtotal: selectedCategoryId
          ? categoryMonthTotals[monthKey] ?? { status: "unavailable" }
          : expenseHistory.monthTotals[monthKey] ?? { status: "unavailable" },
        data,
      };
    });
  }, [categoryMonthTotals, displayedTransactions, expenseHistory.monthTotals, selectedCategoryId, timeZone]);

  const exportFilters = useMemo<ExpenseExportFilters>(() => ({
    search: debouncedSearch, bucket: filter, month: selectedMonthAndYear, timeZone, categoryId: selectedCategoryId,
  }), [debouncedSearch, filter, selectedMonthAndYear, timeZone, selectedCategoryId]);
  const exportFiltersKey = JSON.stringify(exportFilters);
  useEffect(() => {
    exportGenerationRef.current += 1;
  }, [exportFiltersKey]);
  useEffect(() => () => { exportGenerationRef.current += 1; }, []);
  const prepareExport = useCallback(async () => {
    if (tierLoading) return;
    if (!canExportExpenses) {
      setShowExportUpgrade(true);
      return;
    }
    if (!user?.id) return;
    const requestedOwner = user.id;
    const requestedFilters = { ...exportFilters };
    const requestGeneration = ++exportGenerationRef.current;
    const offlineNow = isConnected === false || expenseHistory.cachedFallback;
    if (offlineNow) {
      // Offline: export from the on-device ledger when its history is complete.
      const local = useBudgetStore.getState().state;
      const localExport = filterLocalExpenseExportRows(
        local?.transactions ?? [],
        { userId: requestedOwner, ...requestedFilters },
        local?.historyCoverage,
        Object.fromEntries((local?.categories ?? []).map((category) => [category.id, category.name])),
      );
      if (localExport) {
        if (requestGeneration !== exportGenerationRef.current) return;
        setPreparedExport({ ownerId: requestedOwner, revision: localExport.revision, filters: requestedFilters, categoryNames: localExport.categoryNames, rows: localExport.rows, complete: localExport.complete, generation: requestGeneration, source: "local" });
        return;
      }
      showInfo("Export unavailable", "Your saved expenses do not cover the full history yet. Reconnect so they can load, then export.");
      return;
    }
    if (hasPendingHistoryWrite) {
      showInfo("Export unavailable", "Sync pending changes before exporting a complete history.");
      return;
    }
    setPreparingExport(true);
    try {
      const loaded = await loadAllExpenseExportRows({ userId: requestedOwner, ...requestedFilters }, requestedFilters.categoryId);
      if (requestGeneration !== exportGenerationRef.current) return;
      setPreparedExport({ ownerId: requestedOwner, revision: loaded.revision, filters: requestedFilters, categoryNames: loaded.categoryNames, rows: loaded.rows, generation: requestGeneration, source: "server" });
    } catch (error) {
      showError("Could not prepare export", error instanceof Error ? error.message : "Expense history could not be loaded completely.");
    } finally {
      setPreparingExport(false);
    }
  }, [tierLoading, canExportExpenses, user, hasPendingHistoryWrite, expenseHistory.cachedFallback, isConnected, showInfo, showError, exportFilters]);

  const confirmExport = useCallback(async () => {
    if (tierLoading) return;
    // Re-read the entitlement before sharing: a downgrade may have happened since
    // the preview was prepared, and the in-memory tier only updates on foreground.
    const fresh = await refreshTierForDecision().catch(() => null);
    if (!confirmExportAllowed(fresh, canExportExpenses)) {
      setPreparedExport(null);
      setShowExportUpgrade(true);
      return;
    }
    if (!preparedExport || preparedExport.ownerId !== user?.id || preparedExport.generation !== exportGenerationRef.current || JSON.stringify(preparedExport.filters) !== exportFiltersKey) {
      showInfo("Export expired", "The account or filters changed. Prepare the export again.");
      return;
    }
    setSharingExport(true);
    try {
      const assertExportOwner = createExportOwnerGuard({
        source: preparedExport.source,
        ownerId: preparedExport.ownerId,
        currentUserId: () => user?.id ?? null,
        verifyServerOwner: assertExpenseHistoryOwner,
      });
      const assertCanExport = async () => {
        if (preparedExport.generation !== exportGenerationRef.current) throw new Error("The export changed. Prepare it again before saving or sharing.");
        await assertExportOwner();
        // iOS: a change made or queued after preparation would be missing from the file. Android is handled separately.
        if (Platform.OS === "ios") {
          const queued = (await loadBudgetQueue(preparedExport.ownerId)).items;
          if (queued.some((item) => PENDING_HISTORY_WRITE_KINDS.includes(item.kind))) {
            throw new Error("Sync pending changes before sharing a complete history. Prepare the export again.");
          }
        }
        if (preparedExport.generation !== exportGenerationRef.current) throw new Error("The export changed. Prepare it again before saving or sharing.");
      };
      if (Platform.OS === "android") {
        const filename = await saveExpenseHistoryCsv(preparedExport.rows, preparedExport.categoryNames, preparedExport.filters, assertCanExport);
        if (filename) {
          showSuccess(`Saved ${filename} to your selected folder.`);
          setPreparedExport(null);
        }
      } else {
        // Present only after the confirm sheet has torn down; see presentAfterSheetSettles.
        await presentAfterSheetSettles(() => shareExpenseHistoryCsv(preparedExport.rows, preparedExport.categoryNames, preparedExport.filters, assertCanExport));
        setPreparedExport(null);
      }
    } catch (error) {
      showError(Platform.OS === "android" ? "Could not save export" : "Could not share export", error instanceof Error ? error.message : "The CSV export could not be completed.");
    } finally {
      setSharingExport(false);
    }
  }, [tierLoading, canExportExpenses, refreshTierForDecision, preparedExport, user?.id, exportFiltersKey, showInfo, showError, showSuccess]);

  const txModalVisible = (isActionOwnerCurrent && showAddModal) || !!visibleEditingTx;

  const handleCloseTxModal = useCallback(() => {
    setShowAddModal(false);
    setEditingTx(null);
  }, []);

  const handleAddSubmit = useCallback(
    async (payload: {
      amount: number;
      note?: string;
      bucket: BudgetBucket;
      categoryId?: string | null;
    }) => {
      // Optimistic: close now; the write is queued locally and syncs behind the screen.
      handleCloseTxModal();
      void addTransaction({
        ...payload,
        occurredAt: new Date(),
      })
        .then(() => refreshExpenseHistory())
        .catch((error: unknown) => showError("Couldn't save expense", error instanceof Error ? error.message : "Try again."));
    },
    [addTransaction, handleCloseTxModal, refreshExpenseHistory, showError],
  );

  const handleUpdateSubmit = useCallback(
    async (
      id: string,
      payload: {
        amount: number;
        note?: string;
        bucket: BudgetBucket;
        categoryId?: string | null;
        occurredAt: string;
      },
    ) => {
      // Optimistic: close now; the edit is queued and syncs behind the screen.
      handleCloseTxModal();
      void updateTransaction(id, {
        ...payload,
        expectedVersion: visibleEditingTx?.version,
        seenRow: visibleEditingTx ?? undefined,
      })
        .then((result) => {
          refreshExpenseHistory();
          // A refused edit is handled by the conflict prompt, not a toast.
          if (result?.syncError && result.syncError !== EDIT_CONFLICT_ERROR) {
            if (result.syncError.includes("removed on another device")) {
              showError("Expense no longer available", result.syncError);
            } else {
              showInfo("Edit saved", result.syncError);
            }
          }
        })
        .catch((error: unknown) => showError("Couldn't save edit", error instanceof Error ? error.message : "Try again."));
    },
    [updateTransaction, visibleEditingTx, handleCloseTxModal, refreshExpenseHistory, showError, showInfo],
  );

  const handleDeleteConfirm = useCallback(async () => {
    if (!visibleTxToDelete) return;
    await confirmExpenseDelete(visibleTxToDelete, {
      close: () => setTxToDelete(null),
      remove: (tx) => deleteTransaction(tx.id, tx.version, tx),
      refresh: refreshExpenseHistory,
      onError: (message) => showError("Couldn't delete expense", message),
      onQueued: () => showInfo("Deleted on this device", "It will sync when the connection is back."),
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      },
    });
  }, [deleteTransaction, refreshExpenseHistory, showError, visibleTxToDelete]);

  const expenseItemSeparator = useCallback(
    () => <View className="h-3 shrink-0" />,
    [],
  );

  const monthAndYearOptions = expenseHistory.months;

  /** Chronological keys for calendar min/max (picker spans first → last month with data). */
  const monthKeysChrono = useMemo(
    () => [...monthAndYearOptions].sort((a, b) => a.localeCompare(b)),
    [monthAndYearOptions],
  );

  const openMonthPicker = useCallback(() => {
    if (monthKeysChrono.length === 0) {
      showInfo(
        "No months yet",
        "Add an expense first, then you can jump to that month here.",
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    setTempSelectedMonthAndYear(selectedMonthAndYear);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setShowMonthPicker(true);
  }, [monthKeysChrono.length, selectedMonthAndYear, showInfo]);

  // Replace the offline snapshot with live history once the network returns.
  const { cachedFallback, retry: retryHistory } = expenseHistory;
  const [shouldRetryOnReconnect] = useState(createReconnectRetryGate);
  useEffect(() => {
    if (shouldRetryOnReconnect(isConnected !== false, cachedFallback)) retryHistory();
  }, [cachedFallback, isConnected, retryHistory, shouldRetryOnReconnect]);

  const categoryName = useCallback(
    (tx: BudgetTransaction) => {
      if (tx.debtId) return "Debt Payment";
      const categoryId = tx.categoryId;
      if (!categoryId) return "Uncategorized";
      return expenseHistory.categoryNames[categoryId] ??
        state?.categories.find((item) => item.id === categoryId)?.name ?? "Uncategorized";
    },
    [expenseHistory.categoryNames, state?.categories],
  );

  const categoryIconProps = useCallback(
    (tx: BudgetTransaction) => {
      const category = state?.categories.find((item) => item.id === tx.categoryId);
      const name = categoryName(tx);
      return {
        icon: tx.debtId
          ? ("Receipt" as const)
          : ((category?.icon as CategoryIconName | null | undefined) ?? getCategoryIcon(name)),
        backgroundColor: categoryIconBackgroundColor(tx.categoryId ?? name),
      };
    },
    [categoryName, state?.categories],
  );

  const renderExpenseItem = useCallback(
    ({ item: t }: { item: BudgetTransaction }) => (
      <Card>
        <View className="flex-row items-start justify-between gap-3">
          <CategoryIcon {...categoryIconProps(t)} size={40} />
          <View className="flex-1 min-w-0 space-y-1">
            <View className="flex-row items-center gap-2 flex-wrap">
              <Text
                className="text-slate-200 font-medium"
                numberOfLines={1}
                ellipsizeMode="tail">
                {categoryName(t)}
              </Text>
              {t.source === "sms_webhook" ? (
                <View className="bg-emerald-500/15 px-2 py-0.5 rounded">
                  <Text className="text-emerald-300 text-xs font-medium">
                    Auto-imported
                  </Text>
                </View>
              ) : null}
            </View>
            <View className="mt-1 flex-row flex-wrap items-center gap-2">
              <View className="bg-slate-500/25 px-2 py-0.5 rounded">
                <Text className="text-slate-300 text-xs font-medium">
                  {bucketLabel(t.bucket)}
                </Text>
              </View>
              {unsyncedStatus.has(t.id) ? (
                <View className={unsyncedStatus.get(t.id) === "failed" ? "bg-red-500/20 px-2 py-0.5 rounded" : "bg-amber-500/20 px-2 py-0.5 rounded"}>
                  <Text className={unsyncedStatus.get(t.id) === "failed" ? "text-red-300 text-xs font-medium" : "text-amber-300 text-xs font-medium"}>
                    {unsyncedStatus.get(t.id) === "failed" ? "Sync failed" : "Not synced yet"}
                  </Text>
                </View>
              ) : null}
              {t.source === "sms_webhook" ? (
                <View className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5">
                  <Text className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">MoMo</Text>
                </View>
              ) : null}
              <Text
                className="text-slate-500 text-xs"
                style={{ flexShrink: 1, minWidth: 0 }}
                numberOfLines={1}
                ellipsizeMode="tail"
                accessibilityLabel={expenseDateAndNoteLabel(t)}>
                {expenseDateAndNoteLabel(t)}
              </Text>
            </View>
          </View>
          <View className={t.debtId ? "items-end gap-1" : "flex-row items-center gap-2"}>
            <Text className="text-red-300 font-bold">
              -₵{formatCurrency(t.amount)}
            </Text>
            {t.debtId ? (
              <View className="items-end">
                <Text className="text-right text-slate-400 text-[11px] font-medium">Debt payment</Text>
                <Text className="text-right text-slate-500 text-[10px]">Edit in Debts</Text>
              </View>
            ) : (
              <>
                <Pressable
                  onPress={() => {
                    try {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    } catch {
                      // ignore
                    }
                    setEditingTx(t);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${categoryName(t)} expense, ₵${formatCurrency(t.amount)}`}
                  hitSlop={6}
                  className="p-2.5 rounded-full bg-slate-500/20">
                  <Pencil size={16} color="#94a3b8" />
                </Pressable>
                <Pressable
                  onPress={() => {
                    try {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    } catch {
                      // ignore
                    }
                    setTxToDelete(t);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${categoryName(t)} expense, ₵${formatCurrency(t.amount)}`}
                  hitSlop={6}
                  className="p-2.5 rounded-full bg-red-500/20">
                  <Trash2 size={16} color="#f87171" />
                </Pressable>
              </>
            )}
          </View>
        </View>
      </Card>
    ),
    [categoryIconProps, categoryName, unsyncedStatus],
  );

  const renderExpenseSectionHeader = useCallback(
    ({ section }: { section: ExpenseSection }) => (
      <View style={expensesSectionHeaderStyles.stickyRoot} className="flex-row items-start">
        <View className="mt-1.5 w-3 h-3 rounded-full bg-emerald-500 mr-3" />
        <View className="flex-1 min-w-0">
          <Text className="text-emerald-400 font-semibold text-base">
            {section.title}
          </Text>
          {section.subtotal.status === "exact" ? (
            <Text className="text-slate-500 text-xs mt-1">
              {section.subtotal.count} expense{section.subtotal.count === 1 ? "" : "s"} · ₵{formatCurrency(section.subtotal.total)}
            </Text>
          ) : (
            <Text className="text-slate-500 text-xs mt-1">
              {section.data.length} loaded · full month total unavailable
            </Text>
          )}
        </View>
      </View>
    ),
    [],
  );

  if (!activeCycleId) {
    return (
      <>
        <View
          style={{ flex: 1, backgroundColor: "black" }}
          className="flex-1 bg-[#0A0A0A]">
          {usesIOS26NativeHeader() ? <Stack.Screen options={{ title: "Expenses", headerLargeTitle: false, headerBackButtonDisplayMode: "minimal" }} /> : <StandardHeader title="Expenses" leading={<BackButton />} centered />}
          <View
            className="px-5 py-4"
            style={{ paddingTop: getStandardHeaderWithBottomBodyOffsetTop(insets.top) }}
          >
            <Text className="text-slate-400 mt-8 text-center">
              No budget cycle set. Set up your budget first.
            </Text>
          </View>
        </View>
      </>
    );
  }

  const categoryFilter = (
    <View style={{ gap: 12, paddingHorizontal: 4 }}>
      <AppTextField
        value={searchText}
        onChangeText={setSearchText}
        placeholder="Search expenses"
        accessibilityLabel="Search expenses by note or category"
        maxLength={200}
        returnKeyType="search"
        prefixIcon={<Search size={17} color="#94a3b8" />}
        inputClassName="pl-10"
      />
      {/* One scrolling row per group, so filters never push the list off screen. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, marginHorizontal: -24 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 24 }}>
        {(["all", "needs", "wants", "savings"] as const).map((f) => (
          <NativeFilterChip
            key={f}
            label={f === "all" ? "All" : bucketLabel(f)}
            selected={filter === f}
            onPress={() => setFilter(f)}
          />
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, marginHorizontal: -24 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 24 }}>
        {[{ id: null, name: "All categories" }, ...Object.entries(expenseHistory.categoryNames).map(([id, name]) => ({ id, name })), { id: UNCATEGORIZED_CATEGORY_FILTER, name: "Uncategorized" }].map((category) => (
          <NativeFilterChip
            key={category.id ?? "all-categories"}
            label={category.name}
            selected={selectedCategoryId === category.id}
            onPress={() => setSelectedCategoryId(category.id)}
          />
        ))}
      </ScrollView>
    </View>
  );

  const monthScopeBanner =
    selectedMonthAndYear ? (
      <View className="mb-3 flex-row items-center justify-between bg-emerald-500/10 p-3 rounded-xl border border-emerald-500/20">
        <View className="flex-row items-center gap-2">
          <Calendar size={16} color="#10b981" />
          <Text className="text-emerald-400 font-bold text-base">
            {formatMonthYearTitle(selectedMonthAndYear)}
          </Text>
        </View>
        <Pressable
          onPress={() => setSelectedMonthAndYear(null)}
          className="bg-emerald-500/20 px-3 py-1 rounded-full"
        >
          <Text className="text-emerald-400 text-xs font-medium">Clear</Text>
        </Pressable>
      </View>
    ) : null;

  return (
    <>
      <View
        style={{ flex: 1, backgroundColor: "black" }}
        className="flex-1 bg-[#0A0A0A]">
        {usesIOS26NativeHeader() ? <Stack.Screen options={{
        title: "Expenses",
        headerLargeTitle: false,
        headerBackButtonDisplayMode: "minimal",
        headerRight: () => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>{[
isConnected === false && (
              <View
                key="offline"
                accessible
                accessibilityRole="image"
                accessibilityLabel="Offline"
                className="mr-1 w-7 h-7 rounded-full bg-rose-500/15 border border-rose-500/30 items-center justify-center">
                <WifiOff size={14} color="#FCA5A5" />
              </View>
            ),
            <Pressable
              key="month-select"
              style={expensesHeaderStyles.actionTrigger}
              className={
                selectedMonthAndYear ? "bg-emerald-500/10 rounded-full" : ""
              }
              onPress={openMonthPicker}
              accessibilityLabel="Select month"
              accessibilityRole="button">
              <Calendar
                size={20}
                color={
                  monthKeysChrono.length === 0
                    ? "#475569"
                    : selectedMonthAndYear
                      ? "#10b981"
                      : "#94a3b8"
                }
              />
            </Pressable>,
            <AddExpenseMenu
              key="add-menu"
              onBatchAdd={() => setShowBatchModal(true)}
              onSingleExpense={() => setShowAddModal(true)}
            />
          ]}</View>
        ),
      }} /> : <StandardHeader
          title="Expenses"
          centered={true}
          centeredSideWidth={EXPENSES_HEADER_SIDE_WIDTH}
          leading={<BackButton />}
          actions={[
            isConnected === false && (
              <View
                key="offline"
                accessible
                accessibilityRole="image"
                accessibilityLabel="Offline"
                className="mr-1 w-7 h-7 rounded-full bg-rose-500/15 border border-rose-500/30 items-center justify-center">
                <WifiOff size={14} color="#FCA5A5" />
              </View>
            ),
            <Pressable
              key="month-select"
              style={expensesHeaderStyles.actionTrigger}
              className={
                selectedMonthAndYear ? "bg-emerald-500/10 rounded-full" : ""
              }
              onPress={openMonthPicker}
              accessibilityLabel="Select month"
              accessibilityRole="button">
              <Calendar
                size={20}
                color={
                  monthKeysChrono.length === 0
                    ? "#475569"
                    : selectedMonthAndYear
                      ? "#10b981"
                      : "#94a3b8"
                }
              />
            </Pressable>,
            <AddExpenseMenu
              key="add-menu"
              onBatchAdd={() => setShowBatchModal(true)}
              onSingleExpense={() => setShowAddModal(true)}
            />,
          ]}
        />}

        <KeyboardAvoidingView enabled={Platform.OS === "ios" && keyboardVisible} behavior="padding" style={{ flex: 1 }}>
        <View className="flex-1 px-5" style={{ paddingTop: getStandardHeaderBodyOffsetTop(insets.top), paddingBottom: Platform.OS === "ios" && keyboardVisible ? 0 : exportFooterHeight }}>
          {/* Filters sit in normal flow: their height varies with the category count. */}
          {categoryFilter}
          {(expenseHistory.loading || loadingCategoryHistory) && displayedTransactions.length === 0 ? (
            <View style={{ paddingTop: 24 }}>
              <ActivityIndicator color="#34d399" />
            </View>
          ) : expenseHistory.error && displayedTransactions.length === 0 ? (
            <View style={{ paddingTop: 20 }}>
              <Card>
                <Text style={{ color: "#94a3b8", paddingBottom: 12 }}>{expenseHistory.error}</Text>
                <Pressable onPress={expenseHistory.retry} accessibilityRole="button" style={{ borderRadius: 8, backgroundColor: "rgba(16,185,129,0.2)", paddingHorizontal: 16, paddingVertical: 12 }}>
                  <Text style={{ color: "#6ee7b7", fontWeight: "600" }}>Retry</Text>
                </Pressable>
              </Card>
            </View>
          ) : expenseSections.length === 0 ? (
            <View style={{ paddingTop: 20 }}>
              {expenseHistory.cachedFallback ? <View style={{ marginBottom: 12, padding: 12, borderRadius: 10, backgroundColor: "#422006" }}><Text style={{ color: "#fde68a" }}>Showing saved history that may be incomplete while offline. Reconnect and retry for the full list.</Text></View> : null}
              {selectedCategoryId && !categorySnapshotCurrent && hasPendingHistoryWrite ? <View style={{ marginBottom: 12, padding: 12, borderRadius: 10, backgroundColor: "#422006" }}><Text style={{ color: "#fde68a" }}>Category matches are limited to loaded history while changes are pending. Load older expenses to continue.</Text></View> : null}
              {monthScopeBanner}
              <Card>
                {categorySnapshotError ? (
                  <>
                    <Text className="text-slate-400 py-4">{categorySnapshotError}</Text>
                    <Pressable onPress={() => setCategoryRetryVersion((version) => version + 1)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ color: "#6ee7b7" }}>Retry category filter</Text></Pressable>
                  </>
                ) : selectedCategoryId && !categorySnapshotCurrent && expenseHistory.hasMore ? (
                  <>
                    <Text className="text-slate-400 py-4">No matching expenses on the loaded page yet. Continue loading older expenses.</Text>
                    <Pressable onPress={() => { void expenseHistory.loadMore(); }} disabled={expenseHistory.loadingMore} accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ color: "#6ee7b7" }}>{expenseHistory.loadingMore ? "Loading…" : "Load older expenses"}</Text></Pressable>
                  </>
                ) : expenseHistory.error && expenseHistory.hasMore ? (
                  <>
                    <Text className="text-slate-400 py-4">{expenseHistory.error}</Text>
                    <Pressable onPress={expenseHistory.retry} accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ color: "#6ee7b7" }}>Retry loading history</Text></Pressable>
                  </>
                ) : <Text className="text-slate-400 py-4">No expenses match your filters.</Text>}
              </Card>
            </View>
          ) : (
            <SectionList<BudgetTransaction, ExpenseSection>
              sections={expenseSections}
              keyExtractor={(t) => t.id}
              renderItem={renderExpenseItem}
              renderSectionHeader={renderExpenseSectionHeader}
              ItemSeparatorComponent={expenseItemSeparator}
              stickySectionHeadersEnabled
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 16 }}
              style={{ marginTop: 8 }}
              ListHeaderComponent={<>{expenseHistory.cachedFallback ? <View style={{ marginBottom: 12, padding: 12, borderRadius: 10, backgroundColor: "#422006" }}><Text style={{ color: "#fde68a" }}>Showing saved history that may be incomplete while offline. Reconnect and retry for the full list.</Text></View> : null}{selectedCategoryId && !categorySnapshotCurrent && hasPendingHistoryWrite ? <View style={{ marginBottom: 12, padding: 12, borderRadius: 10, backgroundColor: "#422006" }}><Text style={{ color: "#fde68a" }}>Category matches are limited to loaded history while changes are pending. Load older expenses to continue.</Text></View> : null}{expenseHistory.error && expenseHistory.rows.length > 0 && !expenseHistory.cachedFallback ? <View style={{ marginBottom: 12, padding: 12, borderRadius: 10, backgroundColor: "#422006" }}><Text style={{ color: "#fde68a" }}>Some older expenses could not be loaded. Retry to continue loading the history.</Text></View> : null}{monthScopeBanner}</>}
              onEndReached={() => { void expenseHistory.loadMore(); }}
              onEndReachedThreshold={0.5}
              ListFooterComponent={expenseHistory.loadingMore ? <ActivityIndicator color="#34d399" style={{ padding: 20 }} /> : expenseHistory.error ? (
                <Pressable onPress={expenseHistory.retry} accessibilityRole="button" style={{ marginVertical: 16, borderRadius: 8, backgroundColor: "#1e293b", paddingHorizontal: 16, paddingVertical: 12 }}>
                  <Text style={{ textAlign: "center", color: "#6ee7b7" }}>Could not load more. Tap to retry.</Text>
                </Pressable>
              ) : null}
            />
          )}
        </View>
        </KeyboardAvoidingView>
        {/* Android resizes the viewport for the keyboard; iOS hides the footer while typing. */}
        {Platform.OS === "ios" && keyboardVisible ? null : (
        <View onLayout={(event) => setExportFooterHeight(event.nativeEvent.layout.height)} style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12) }}>
          {exportUnavailableMessage ? (
            <Text accessibilityRole="alert" style={{ color: "#fcd34d", fontSize: 14, lineHeight: 20, marginBottom: 8, textAlign: "center" }}>
              {exportUnavailableMessage}
            </Text>
          ) : null}
          <PrimaryButton onPress={() => { void prepareExport(); }} loading={tierLoading || preparingExport} disabled={tierLoading || isExpenseExportDisabled({ canExport: canExportExpenses, online: isConnected !== false, localLedgerComplete, hasPendingWrite: hasPendingHistoryWrite, cachedFallback: expenseHistory.cachedFallback })} accessibilityLabel={tierLoading ? "Checking expense export access" : canExportExpenses ? "Prepare CSV export of matching expenses" : "Export CSV, paid feature"}>
            <Download size={16} color="#020617" />
            <ButtonText className="text-slate-900 text-base">{tierLoading ? "Checking access…" : canExportExpenses ? "Export CSV" : "Export CSV · Paid"}</ButtonText>
          </PrimaryButton>
        </View>
        )}
      </View>

      <BudgetTransactionModal
        visible={txModalVisible}
        categories={state?.userId === user?.id ? cycleCategories : []}
        preservedCategory={state && state.userId === user?.id ? state.categories.find((category) => category.id === visibleEditingTx?.categoryId) ?? null : null}
        initialTransaction={visibleEditingTx}
        onClose={handleCloseTxModal}
        onSubmit={handleAddSubmit}
        onUpdate={handleUpdateSubmit}
      />

      <BatchTransactionModal
        visible={showBatchModal}
        categories={state?.userId === user?.id ? cycleCategories : []}
        onClose={() => {
          setShowBatchModal(false);
        }}
        onSubmitAll={async () => {
          const attempted =
            useBudgetStore.getState().getDraftBatchTransactions().length;
          const result = await submitBatchTransactions();
          const failedRemainder =
            useBudgetStore.getState().getDraftBatchTransactions().length;

          if (result.success) {
            refreshExpenseHistory();
            setShowBatchModal(false);
            if (result.count > 0) {
              showSuccess(`${result.count} expenses added to queue`);
            }
            if (result.mutationIds.length > 0) {
              const synced = await syncBatch(result.mutationIds);
              if (synced) {
                showSuccess("Data synchronized now");
              }
            }
            return;
          }

          if (result.count > 0) {
            refreshExpenseHistory();
            showSuccess(
              "Partial save",
              `${result.count} expense${result.count === 1 ? "" : "s"} queued.`,
            );
            showError(
              "Some drafts not saved",
              failedRemainder > 0
                ? `${failedRemainder} draft${failedRemainder === 1 ? "" : "s"} still need attention.`
                : "Fix remaining items and try again.",
            );
            if (result.mutationIds.length > 0) {
              const synced = await syncBatch(result.mutationIds);
              if (!synced) {
                showError("Sync failed", "Queued items will retry when you're online.");
              }
            }
            return;
          }

          showError(
            "No expenses submitted",
            attempted > 0
              ? "Please fix drafts and try again."
              : "Nothing to submit.",
          );
        }}
      />

      <MonthYearPickerModal
        visible={showMonthPicker}
        months={monthAndYearOptions}
        value={tempSelectedMonthAndYear ?? selectedMonthAndYear ?? monthKeysChrono.at(-1) ?? ""}
        onChange={setTempSelectedMonthAndYear}
        onDismiss={() => setShowMonthPicker(false)}
        onClear={() => {
          setTempSelectedMonthAndYear(null);
          setSelectedMonthAndYear(null);
          setShowMonthPicker(false);
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }}
        onConfirm={() => {
          setSelectedMonthAndYear(tempSelectedMonthAndYear ?? selectedMonthAndYear ?? monthKeysChrono.at(-1) ?? null);
          setShowMonthPicker(false);
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }}
      />

      <EditConflictDialog
        userId={user?.id}
        categoryName={categoryName}
        onUseMine={async (current, mine) => {
          const result = await retryOnStateRevisionChange(() =>
            updateTransaction(current.id, { ...mine, expectedVersion: current.version }),
          );
          // An empty result means nothing was written; keep the conflict instead of clearing it.
          return confirmConflictWriteSaved(result);
        }}
        onDeleteAnyway={async (current) =>
          retryOnStateRevisionChange(() => deleteTransaction(current.id, current.version, current))
        }
        onResolved={refreshExpenseHistory}
      />
      <ConfirmModal
        visible={!!visibleTxToDelete}
        title="Delete expense?"
        description={
          visibleTxToDelete
            ? `Remove this expense of ₵${formatCurrency(visibleTxToDelete.amount)}? This cannot be undone.`
            : "Remove this expense?"
        }
        confirmLabel="Delete"
        onClose={() => setTxToDelete(null)}
        onConfirm={handleDeleteConfirm}
      />
      <FeatureLockSheet
        isOpen={showExportUpgrade}
        onOpenChange={setShowExportUpgrade}
        featureName="Expense CSV export"
        featureDescription="Save or share your expense history with a paid plan."
        tierRequired="budget"
      />
      <ConfirmModal
        visible={preparedExport !== null && preparedExport.ownerId === user?.id && JSON.stringify(preparedExport.filters) === exportFiltersKey}
        title={Platform.OS === "android" ? "Save expense history?" : "Share expense history?"}
        description={preparedExport ? `${preparedExport.rows.length} matching expense${preparedExport.rows.length === 1 ? "" : "s"} will be ${Platform.OS === "android" ? "saved as CSV in a folder you select" : "shared as CSV"}. Currency is GHS. Dates are UTC. ${preparedExport.complete === false ? " Offline: exported from expenses saved on this device, so older history may be missing." : ""} Filters: ${[preparedExport.filters.search.trim() && `search “${preparedExport.filters.search.trim()}”`, preparedExport.filters.bucket !== "all" && bucketLabel(preparedExport.filters.bucket), preparedExport.filters.month, preparedExport.filters.categoryId === UNCATEGORIZED_CATEGORY_FILTER ? "Uncategorized" : preparedExport.filters.categoryId && preparedExport.categoryNames[preparedExport.filters.categoryId]].filter(Boolean).join(", ") || "all expenses"}.` : "Export matching expenses as CSV."}
        confirmLabel={Platform.OS === "android" ? "Save CSV" : "Share CSV"}
        loading={sharingExport}
        onClose={() => setPreparedExport(null)}
        onConfirm={() => { void confirmExport(); }}
      />
    </>
  );
}

// Header action buttons: min 44px touch target (mobile-design)
const expensesHeaderStyles = StyleSheet.create({
  actionTrigger: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});


/** Opaque fill so sticky section headers do not show list content bleeding through. */
const expensesSectionHeaderStyles = StyleSheet.create({
  stickyRoot: {
    backgroundColor: "#000000",
    paddingTop: 12,
    paddingBottom: 10,
    marginBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(148, 163, 184, 0.22)",
  },
});
