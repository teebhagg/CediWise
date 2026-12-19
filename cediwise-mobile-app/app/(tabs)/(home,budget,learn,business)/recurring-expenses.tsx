import { usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";
import { StandardHeader } from "@/components/CediWiseHeader";
import { BackButton } from "@/components/BackButton";
import { RefreshStatus } from "@/components/common/RefreshStatus";
import { FeatureIntroButton } from "@/components/features/guides/FeatureIntroButton";
import { FeatureIntroSheet } from "@/components/features/guides/FeatureIntroSheet";
import { FEATURE_INTROS } from "@/constants/featureIntros";
import { useFeatureIntro } from "@/hooks/useFeatureIntro";
import { PullRefreshControl, PullRefreshRow, usePullRefreshScroll } from "@/components/common/PullRefresh";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { Button } from '@/components/PlatformButton';
import { FlashList } from "@shopify/flash-list";
import * as Haptics from "expo-haptics";
import { Stack, useRouter } from "expo-router";
import { Edit2, Pause, Play, Plus, Trash2 } from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AddRecurringExpenseModal } from "@/components/AddRecurringExpenseModal";
import { AppDialog } from "@/components/AppDialog";
import { Card } from "@/components/Card";
import { useTierContext } from "@/contexts/TierContext";
import { useAppToast } from "@/hooks/useAppToast";
import { useAuth } from "@/hooks/useAuth";
import { useBudget } from "@/hooks/useBudget";
import { useRecurringExpenses } from "@/hooks/useRecurringExpenses";
import { useRecurringExpensesStore } from "@/stores/recurringExpensesStore";
import type {
  BudgetBucket,
  RecurringExpense,
  RecurringExpenseFrequency,
} from "@/types/budget";
import { log } from "@/utils/logger";
import { supabase } from "@/utils/supabase";
import { recurringStatus, toMonthlyEquivalentAmount } from "@/utils/recurringHelpers";
import { saveThenRefresh } from "@/utils/saveThenRefresh";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import {
  loadRecurringExpenseConflicts,
  createRecurringExpenseConflictRetry,
  markRecurringExpenseConflictRetryApplied,
  reconcileAndDiscardQueuedRecurringExpenseUpdates,
  refreshThenDropRecurringExpenseConflict,
  subscribeRecurringExpenseConflicts,
  type RecurringExpenseConflict,
} from "@/utils/recurringExpenseConflicts";
import { retryRecurringExpenseConflictMutation } from "@/utils/budgetSync";


// Frequency display mapping
const FREQUENCY_LABELS: Record<RecurringExpenseFrequency, string> = {
  weekly: "Weekly",
  bi_weekly: "Bi-weekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
  annually: "Annually",
};

// Bucket color mapping
const BUCKET_COLORS: Record<BudgetBucket, string> = {
  needs: "#ef4444",
  wants: "#f59e0b",
  savings: "#10b981",
};

/** Vertical rhythm between FlashList rows (gap in contentContainerStyle does not space cells). */
const LIST_GAP_AFTER_BUCKET_HEADER = 10;
const LIST_GAP_BETWEEN_EXPENSE_CARDS = 12;
const LIST_GAP_BEFORE_NEXT_BUCKET = 20;

const ACTION_EDIT_FG = "#93c5fd";
const ACTION_PAUSE_FG = "#fcd34d";
const ACTION_DELETE_FG = "#fca5a5";
const ACTION_RESUME_FG = "#6ee7b7";

/** Haptics are optional feedback and must never interrupt a money-record action. */
const triggerHaptic = (action: () => Promise<unknown>) => {
  void action().catch(() => undefined);
};

type RecurringListItem =
  | { type: "header"; id: string; bucket: BudgetBucket; bucketTotal: number }
  | {
      type: "row";
      id: string;
      expense: RecurringExpense;
      bucket: BudgetBucket;
    };

function RecurringListSeparator({
  leadingItem,
  trailingItem,
}: {
  leadingItem: RecurringListItem;
  trailingItem: RecurringListItem;
}) {
  let height = LIST_GAP_BETWEEN_EXPENSE_CARDS;
  if (leadingItem.type === "header" && trailingItem.type === "row") {
    height = LIST_GAP_AFTER_BUCKET_HEADER;
  } else if (leadingItem.type === "row" && trailingItem.type === "header") {
    height = LIST_GAP_BEFORE_NEXT_BUCKET;
  } else if (leadingItem.type === "row" && trailingItem.type === "row") {
    height = LIST_GAP_BETWEEN_EXPENSE_CARDS;
  }
  return <View style={{ height }} />;
}

export default function RecurringExpensesScreen() {
  const recurring = useFeatureIntro("recurring", useAuth().user?.id);
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { pullY, scrollY: pullScrollY, onScroll: onPullScroll } = usePullRefreshScroll();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { canAccessBudget } = useTierContext();

  const { user } = useAuth();
  const budget = useBudget(user?.id);
  const { showSuccess, showError } = useAppToast();
  const showErrorRef = useRef(showError);
  showErrorRef.current = showError;
  const {
    recurringExpenses,
    isLoading,
    error: loadError,
    budgetQueueFlushError,
    clearBudgetQueueFlushError,
    addRecurringExpense,
    updateRecurringExpense,
    deleteRecurringExpense,
    getMonthlyTotal,
    getActiveExpenses,
    refresh,
  } = useRecurringExpenses();

  useEffect(() => {
    if (!budgetQueueFlushError) return;
    showError("Sync issue", budgetQueueFlushError);
    clearBudgetQueueFlushError();
  }, [
    budgetQueueFlushError,
    clearBudgetQueueFlushError,
    showError,
  ]);

  useEffect(() => {
    if (!canAccessBudget) {
      router.dismissTo("/(tabs)/(budget)");
    }
  }, [canAccessBudget, router]);

  const [refreshing, setRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editing, setEditing] = useState<RecurringExpense | null>(null);
  const [recurringConflicts, setRecurringConflicts] = useState<RecurringExpenseConflict[]>([]);
  const [resolvingConflict, setResolvingConflict] = useState(false);

  const reloadConflicts = useCallback(async () => {
    if (!user?.id) {
      setRecurringConflicts([]);
      return;
    }
    try {
      setRecurringConflicts(await loadRecurringExpenseConflicts(user.id));
    } catch (error) {
      log.error("[recurring-expenses] load conflicts", error);
      showErrorRef.current("Could not load update details", "Check your connection and refresh the page.");
    }
  }, [user?.id]);

  useEffect(() => {
    void reloadConflicts();
    return subscribeRecurringExpenseConflicts(() => void reloadConflicts());
  }, [reloadConflicts]);

  const activeConflict = recurringConflicts[0] ?? null;

  const activeCycleId = useMemo(() => {
    if (!budget.state?.cycles.length) return null;
    const sorted = [...budget.state.cycles].sort(
      (a, b) =>
        new Date(b.startDate).getTime() - new Date(a.startDate).getTime(),
    );
    return sorted[0]?.id ?? null;
  }, [budget.state?.cycles]);

  const cycleCategories = useMemo(() => {
    if (!budget.state || !activeCycleId) return [];
    return budget.state.categories.filter((c) => c.cycleId === activeCycleId && !c.isArchived);
  }, [budget.state, activeCycleId]);

  // Everything not counted this month, so no row can drop out of the screen.
  const inactiveExpenses = useMemo(
    () => recurringExpenses.filter((e) => recurringStatus(e) !== "active"),
    [recurringExpenses],
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    const start = Date.now();
    try {
      await refresh();
    } catch (error) {
      log.error("[recurring-expenses] refresh", error);
      showError("Could not refresh expenses", "Check your connection and try again.");
    } finally {
      const elapsed = Date.now() - start;
      if (elapsed < 500) {
        await new Promise<void>((r) => setTimeout(r, 500 - elapsed));
      }
      setRefreshing(false);
    }
  }, [refresh, showError]);

  const handleDelete = useCallback(
    (expense: RecurringExpense) => {
      triggerHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
      Alert.alert(
        "Delete Recurring Expense",
        `Are you sure you want to delete "${expense.name}"?`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: async () => {
              try {
                const result = await saveThenRefresh(
                  () => deleteRecurringExpense(expense.id),
                  () => budget.recalculateBudget(),
                );
                if (!result.refreshed) {
                  log.error("[recurring-expenses] delete succeeded but budget refresh failed", result.refreshError);
                  showError("Deleted, but totals need a refresh", "Open Budget and pull down to update the totals.");
                  return;
                }
                triggerHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
                showSuccess("Deleted", "Recurring expense removed successfully");
              } catch (err) {
                log.error("[recurring-expenses] delete failed", err);
                showError(
                  "Could not delete this expense",
                  "Check your connection and try again. If it still appears, check Queue for pending changes.",
                );
              }
            },
          },
        ],
      );
    },
    [budget, deleteRecurringExpense, showError, showSuccess],
  );

  const handleEdit = useCallback((expense: RecurringExpense) => {
    triggerHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    setEditing(expense);
    setShowAddModal(true);
  }, []);

  const handlePause = useCallback(
    async (expense: RecurringExpense) => {
      triggerHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
      try {
        const result = await saveThenRefresh(
          () => updateRecurringExpense(expense.id, { isActive: false }),
          () => budget.recalculateBudget(),
        );
        if (!result.refreshed) {
          log.error("[recurring-expenses] pause succeeded but budget refresh failed", result.refreshError);
          showError("Paused, but totals need a refresh", "Open Budget and pull down to update the totals.");
          return;
        }
        showSuccess("Paused", `${expense.name} is paused`);
      } catch (err) {
        log.error("[recurring-expenses] pause", err);
        showError("Could not pause this expense", "Check your connection and try again.");
      }
    },
    [budget, showError, showSuccess, updateRecurringExpense],
  );

  const handleResume = useCallback(
    async (expense: RecurringExpense) => {
      triggerHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
      try {
        const result = await saveThenRefresh(
          () => updateRecurringExpense(expense.id, { isActive: true }),
          () => budget.recalculateBudget(),
        );
        if (!result.refreshed) {
          log.error("[recurring-expenses] resume succeeded but budget refresh failed", result.refreshError);
          showError("Resumed, but totals need a refresh", "Open Budget and pull down to update the totals.");
          return;
        }
        showSuccess("Resumed", `${expense.name} is active again`);
      } catch (err) {
        log.error("[recurring-expenses] resume", err);
        showError("Could not resume this expense", "Check your connection and try again.");
      }
    },
    [budget, showError, showSuccess, updateRecurringExpense],
  );

  const handleModalClose = useCallback(() => {
    setShowAddModal(false);
    setEditing(null);
  }, []);

  const handleAddSubmit = useCallback(
    async (payload: {
      name: string;
      amount: number;
      frequency: RecurringExpenseFrequency;
      bucket: BudgetBucket;
      autoAllocate?: boolean;
      categoryId?: string | null;
      startDate: string;
      endDate?: string | null;
    }) => {
      const wasEditing = Boolean(editing);
      try {
        const result = await saveThenRefresh(
          async () => {
            if (editing) {
              await updateRecurringExpense(editing.id, {
                name: payload.name,
                amount: payload.amount,
                frequency: payload.frequency,
                bucket: payload.bucket,
                autoAllocate: payload.autoAllocate,
                categoryId: payload.categoryId,
                endDate: payload.endDate,
              }, { expectedVersion: editing.version });
              return;
            }
            await addRecurringExpense({
                name: payload.name,
                amount: payload.amount,
                frequency: payload.frequency,
                bucket: payload.bucket,
                autoAllocate: payload.autoAllocate,
                categoryId: payload.categoryId,
                startDate: payload.startDate,
                endDate: payload.endDate,
            });
          },
          () => budget.recalculateBudget(),
        );
        setEditing(null);
        if (!result.refreshed) {
          log.error("[recurring-expenses] save succeeded but budget refresh failed", result.refreshError);
          showError(
            "Saved, but totals need a refresh",
            "Your recurring expense was saved. Open Budget and pull down to update the totals.",
          );
          return;
        }
        if (wasEditing) {
          showSuccess("Saved", "Recurring expense updated");
        } else {
          showSuccess("Expense added", "Recurring expense added successfully");
        }
      } catch (err) {
        log.error("[recurring-expenses] recurring expense save failed", err);
        throw new Error(
          "Could not save this recurring expense. Check your connection and try again.",
        );
      }
    },
    [
      addRecurringExpense,
      budget,
      editing,
      showSuccess,
      updateRecurringExpense,
    ],
  );

  const resolveRecurringConflict = useCallback(async (conflict: RecurringExpenseConflict, keepMine: boolean) => {
    if (!user?.id || resolvingConflict) return;
    setResolvingConflict(true);
    try {
      const refreshAndRequireSuccess = async () => {
        await refresh();
        const loadError = useRecurringExpensesStore.getState().error;
        if (loadError) throw new Error(loadError);
      };
      const refreshAndResolveConflict = async () => refreshThenDropRecurringExpenseConflict(
        user.id,
        conflict.recordId,
        refresh,
        () => useRecurringExpensesStore.getState().error,
      );

      if (!keepMine) {
        // Wait for any background flush to settle, check ambiguous attempts by
        // their immutable receipt, then remove the unresolved queued retry.
        if (!supabase) throw new Error("Could not verify the saved retry. Keep this conflict open and retry sync.");
        const client = supabase;
        await reconcileAndDiscardQueuedRecurringExpenseUpdates(user.id, conflict.recordId, async (intentId) => {
          const { data, error } = await client.rpc("read_budget_mutation_receipt", { p_intent_uuid: intentId });
          return { data, error };
        });
        await refreshAndResolveConflict();
        await reloadConflicts();
        showSuccess("Updated", "The latest saved version is now shown.");
        return;
      }

      if (conflict.retryApplied) {
        await refreshAndResolveConflict();
        await reloadConflicts();
        showSuccess("Saved", "Your recurring expense update was applied.");
        return;
      }

      const retryParams = {
        ...(typeof conflict.mine.name === "string" ? { name: conflict.mine.name } : {}),
        ...(typeof conflict.mine.amount === "number" ? { amount: conflict.mine.amount } : {}),
        ...(typeof conflict.mine.frequency === "string" ? { frequency: conflict.mine.frequency as RecurringExpenseFrequency } : {}),
        ...(typeof conflict.mine.bucket === "string" ? { bucket: conflict.mine.bucket as BudgetBucket } : {}),
        ...(typeof conflict.mine.category_id === "string" || conflict.mine.category_id === null
          ? { categoryId: conflict.mine.category_id }
          : {}),
        ...(typeof conflict.mine.end_date === "string" || conflict.mine.end_date === null
          ? { endDate: conflict.mine.end_date }
          : {}),
        ...(typeof conflict.mine.is_active === "boolean" ? { isActive: conflict.mine.is_active } : {}),
        ...(typeof conflict.mine.auto_allocate === "boolean" ? { autoAllocate: conflict.mine.auto_allocate } : {}),
      };
      const enqueueRetry = async (identity: { mutationId: string; intentId: string; expectedVersion: number; conflictRecordId: string }) => {
        await useRecurringExpensesStore.getState().updateRecurringExpense(conflict.recordId, retryParams, {
          deferSync: true,
          mutationId: identity.mutationId,
          intentId: identity.intentId,
          expectedVersion: identity.expectedVersion,
          conflictResolutionId: identity.conflictRecordId,
        });
      };

      if (!conflict.retryMutationId || !conflict.retryIntentId || !Number.isSafeInteger(conflict.retryExpectedVersion)) {
        await refreshAndRequireSuccess();
        const latest = useRecurringExpensesStore.getState().recurringExpenses.find((expense) => expense.id === conflict.recordId);
        const latestVersion = latest?.version;
        if (!latest || typeof latestVersion !== "number" || !Number.isSafeInteger(latestVersion) || latestVersion < 1) {
          throw new Error("Refresh this recurring expense before keeping your version.");
        }
        await createRecurringExpenseConflictRetry(user.id, conflict.recordId, latestVersion, enqueueRetry);
      }

      const currentConflict = (await loadRecurringExpenseConflicts(user.id)).find((item) => item.recordId === conflict.recordId);
      const retryExpectedVersion = currentConflict?.retryExpectedVersion;
      if (!currentConflict?.retryMutationId || !currentConflict.retryIntentId ||
        typeof retryExpectedVersion !== "number" || !Number.isSafeInteger(retryExpectedVersion)) {
        throw new Error("Could not retain the retry identity. Keep this conflict open.");
      }
      let result = await retryRecurringExpenseConflictMutation(
        user.id, conflict.recordId, currentConflict.retryMutationId, currentConflict.retryIntentId,
      );
      if (!result.ok && result.missing) {
        await enqueueRetry({
          mutationId: currentConflict.retryMutationId,
          intentId: currentConflict.retryIntentId,
          expectedVersion: retryExpectedVersion,
          conflictRecordId: conflict.recordId,
        });
        result = await retryRecurringExpenseConflictMutation(
          user.id, conflict.recordId, currentConflict.retryMutationId, currentConflict.retryIntentId,
        );
      }
      if (!result.ok) {
        await reloadConflicts();
        log.error("[recurring-expenses] conflict retry failed", result.error);
        showError("Could not apply that choice", "Check your connection and try again.");
        return;
      }
      if (result.ok) {
        await markRecurringExpenseConflictRetryApplied(user.id, conflict.recordId);
        await refreshAndResolveConflict();
        await reloadConflicts();
        showSuccess("Saved", "Your recurring expense update was applied.");
        return;
      }
    } catch (error) {
      log.error("[recurring-expenses] resolve version conflict", error);
      showError("Could not apply that choice", "Check your connection and try again.");
    } finally {
      setResolvingConflict(false);
    }
  }, [refresh, reloadConflicts, resolvingConflict, showError, showSuccess, user?.id]);

  // Group by bucket
  const expensesByBucket = useMemo(() => {
    const grouped: Record<BudgetBucket, RecurringExpense[]> = {
      needs: [],
      wants: [],
      savings: [],
    };

    getActiveExpenses().forEach((expense) => {
      grouped[expense.bucket].push(expense);
    });

    return grouped;
  }, [getActiveExpenses]);

  const totalMonthly = getMonthlyTotal();

  const listData = useMemo((): RecurringListItem[] => {
    const items: RecurringListItem[] = [];
    (["needs", "wants", "savings"] as BudgetBucket[]).forEach((bucket) => {
      const expenses = expensesByBucket[bucket];
      if (expenses.length === 0) return;

      const bucketTotal = expenses.reduce(
        (sum, exp) =>
          sum + toMonthlyEquivalentAmount(exp.amount, exp.frequency),
        0,
      );

      items.push({ type: "header", id: `h-${bucket}`, bucket, bucketTotal });
      expenses.forEach((expense) => {
        items.push({ type: "row", id: expense.id, expense, bucket });
      });
    });
    return items;
  }, [expensesByBucket]);

  const renderItem = useCallback(
    ({ item }: { item: RecurringListItem }) => {
      if (item.type === "header") {
        return (
          <View>
            <View style={styles.bucketHeader}>
              <View style={styles.bucketTitleRow}>
                <View
                  style={[
                    styles.bucketDot,
                    { backgroundColor: BUCKET_COLORS[item.bucket] },
                  ]}
                />
                <Text style={styles.bucketTitle}>
                  {item.bucket.charAt(0).toUpperCase() + item.bucket.slice(1)}
                </Text>
              </View>
              <Text style={styles.bucketTotal}>
                ₵
                {item.bucketTotal.toLocaleString("en-GB", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
                /mo
              </Text>
            </View>
          </View>
        );
      }
        return (
        <ExpenseItem
          expense={item.expense}
          onEdit={handleEdit}
          onDelete={handleDelete}
          onPause={handlePause}
          delay={0}
        />
      );
    },
    [handleEdit, handleDelete, handlePause],
  );

  const keyExtractor = useCallback((item: RecurringListItem) => item.id, []);

  const getItemType = useCallback((item: RecurringListItem) => item.type, []);

  const listHeader = useMemo(
    () => (
      <View className="gap-3 pt-1 pb-4">
        <Animated.View entering={FadeInDown.duration(300).delay(0)}>
          <Card style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>Planned monthly commitments</Text>
            <Text style={styles.summaryAmount}>
              ₵
              {totalMonthly.toLocaleString("en-GB", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </Text>
            <Text style={styles.summarySubtext}>
              Monthly equivalent from {getActiveExpenses().length} active item(s). These are plans, not posted expenses; log each payment separately.
            </Text>
          </Card>
        </Animated.View>

        {recurringExpenses.length === 0 && !isLoading && loadError ? (
          <Animated.View entering={FadeInDown.duration(300).delay(100)}>
            <Card style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>Could not load recurring expenses</Text>
              <Text style={styles.emptyText}>{loadError}</Text>
              <Pressable accessibilityRole="button" onPress={() => void refresh()}>
                <Text style={styles.summarySubtext}>Try again</Text>
              </Pressable>
            </Card>
          </Animated.View>
        ) : null}

        {recurringExpenses.length === 0 && !isLoading && !loadError && (
          <Animated.View entering={FadeInDown.duration(300).delay(100)}>
            <Card style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No Recurring Expenses</Text>
              <Text style={styles.emptyText}>
                Add subscriptions, memberships, or regular payments to track
                commitments. Log them under Expenses when you pay — that is what
                reduces your flexible budget.
              </Text>
            </Card>
          </Animated.View>
        )}
      </View>
    ),
    [totalMonthly, recurringExpenses.length, isLoading, getActiveExpenses],
  );

  if (!canAccessBudget) {
    return null;
  }

  return (
    <View style={styles.container}>
      <FeatureIntroSheet intro={FEATURE_INTROS["recurring"]} isOpen={recurring.isOpen} onOpenChange={recurring.onOpenChange} />
      {usesIOS26NativeHeader() ? <Stack.Screen options={{
        title: "Recurring Expenses",
        headerLargeTitle: false,
        headerBackButtonDisplayMode: "minimal",
        headerRight: () => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>{[
<FeatureIntroButton key="intro" title="Recurring Expenses" onPress={recurring.open} />
          ]}</View>
        ),
      }} /> : <StandardHeader title="Recurring Expenses" leading={<BackButton />} centered actions={[<FeatureIntroButton key="intro" title="Recurring Expenses" onPress={recurring.open} />]} />}

      <RefreshStatus refreshing={refreshing} />
      <FlashList
        data={listData}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        getItemType={getItemType}
        ItemSeparatorComponent={RecurringListSeparator}
        ListHeaderComponent={<>
          <PullRefreshRow pullY={pullY} refreshing={refreshing} />
          {listHeader}
        </>}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: getStandardHeaderBodyOffsetTop(insets.top) },
        ]}
        onScroll={onPullScroll}
        scrollEventThrottle={16}
        refreshControl={
          <PullRefreshControl
            pullY={pullY} scrollY={pullScrollY}
            refreshing={refreshing}
            onRefresh={onRefresh}
          />
        }
        ListFooterComponent={
          <View style={styles.listFooter}>
            {inactiveExpenses.length > 0 ? (
              <View style={styles.pausedSection}>
                <Text style={styles.pausedSectionTitle}>Not counted now</Text>
                {inactiveExpenses.map((exp) => {
                  const status = recurringStatus(exp);
                  return (
                    <Card key={exp.id} style={styles.pausedCard}>
                      <Text style={styles.expenseName} numberOfLines={1}>
                        {exp.name}
                      </Text>
                      <Text style={styles.pausedHint}>
                        {status === "ended"
                          ? `Ended ${exp.endDate}. Change the end date to use it again.`
                          : status === "upcoming"
                            ? `Starts ${exp.startDate}`
                            : "Paused. Not counted in your budget until resumed"}
                      </Text>
                      <View style={styles.actions}>
                        {status === "paused" ? (
                          <Pressable
                            onPress={() => handleResume(exp)}
                            accessibilityRole="button"
                            accessibilityLabel={`Resume ${exp.name}`}
                            style={({ pressed }) => [styles.resumeBtn, pressed && styles.actionPressed]}>
                            <Play size={18} color={ACTION_RESUME_FG} />
                            <Text style={styles.resumeBtnText}>Resume</Text>
                          </Pressable>
                        ) : null}
                        <Pressable
                          onPress={() => handleEdit(exp)}
                          accessibilityRole="button"
                          accessibilityLabel={`Edit ${exp.name}`}
                          style={({ pressed }) => [styles.actionButtonBase, styles.actionButtonEdit, pressed && styles.actionPressed]}>
                          <Edit2 size={18} color={ACTION_EDIT_FG} />
                          <Text style={styles.actionTextEdit}>Edit</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => handleDelete(exp)}
                          accessibilityRole="button"
                          accessibilityLabel={`Delete ${exp.name}`}
                          style={({ pressed }) => [styles.actionButtonBase, styles.actionButtonDelete, pressed && styles.actionPressed]}>
                          <Trash2 size={18} color={ACTION_DELETE_FG} />
                          <Text style={styles.actionTextDelete}>Delete</Text>
                        </Pressable>
                      </View>
                    </Card>
                  );
                })}
              </View>
            ) : null}
          </View>
        } {...headerScrollIndicator}
      />

      {/* Add Button */}
      <View style={styles.footer}>
        <Button
          onPress={() => {
            triggerHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
            setEditing(null);
            setShowAddModal(true);
          }}>
          <Plus size={20} />
          <Text className="text-base font-semibold">Add Recurring Expense</Text>
        </Button>
      </View>

      <AddRecurringExpenseModal
        visible={showAddModal}
        onClose={handleModalClose}
        onSubmit={handleAddSubmit}
        editing={editing}
        cycleCategories={cycleCategories}
        preservedCategory={budget.state?.categories.find((category) => category.id === editing?.categoryId) ?? null}
        peerRecurring={recurringExpenses}
        netIncomeMonthly={budget.totals?.monthlyNetIncome}
      />

      <AppDialog
        visible={!!activeConflict}
        onOpenChange={(open) => { if (!open) void reloadConflicts(); }}
        title="Recurring expense changed"
        description="This expense was updated on another device. Choose which version to keep."
        primaryLabel="Keep my version"
        onPrimary={() => activeConflict && resolveRecurringConflict(activeConflict, true)}
        secondaryLabel="Keep latest version"
        onSecondary={() => activeConflict && resolveRecurringConflict(activeConflict, false)}
        loading={resolvingConflict}
        onDismiss={() => {}}
      />
    </View>
  );
}

// Memoized Expense Item Component
const ExpenseItem = React.memo(function ExpenseItem({
  expense,
  onEdit,
  onDelete,
  onPause,
  delay,
}: {
  expense: RecurringExpense;
  onEdit: (expense: RecurringExpense) => void;
  onDelete: (expense: RecurringExpense) => void;
  onPause: (expense: RecurringExpense) => void;
  delay: number;
}) {
  const monthlyAmount = toMonthlyEquivalentAmount(
    expense.amount,
    expense.frequency,
  );

  return (
    <Animated.View entering={FadeInDown.duration(300).delay(delay)}>
      <Card style={styles.expenseCard}>
        <View style={styles.expenseHeader}>
          <View style={styles.expenseInfo}>
            <Text style={styles.expenseName} numberOfLines={1}>
              {expense.name}
            </Text>
            <Text style={styles.expenseFrequency}>
              {FREQUENCY_LABELS[expense.frequency]}
            </Text>
          </View>
          <View style={styles.expenseAmountContainer}>
            <Text style={styles.expenseAmount}>
              ₵
              {monthlyAmount.toLocaleString("en-GB", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </Text>
            <Text style={styles.expenseAmountLabel}>/month</Text>
          </View>
        </View>

        {/* Auto-allocate badge */}
        {expense.autoAllocate && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>Auto-allocate</Text>
          </View>
        )}

        {/* Actions */}
        <View style={styles.actions}>
          <Pressable
            onPress={() => onEdit(expense)}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${expense.name}`}
            style={({ pressed }) => [
              styles.actionButtonBase,
              styles.actionButtonEdit,
              pressed && styles.actionPressed,
            ]}>
            <Edit2 size={18} color={ACTION_EDIT_FG} />
            <Text style={styles.actionTextEdit}>Edit</Text>
          </Pressable>

          <Pressable
            onPress={() => onPause(expense)}
            accessibilityRole="button"
            accessibilityLabel={`Pause ${expense.name}`}
            style={({ pressed }) => [
              styles.actionButtonBase,
              styles.actionButtonPause,
              pressed && styles.actionPressed,
            ]}>
            <Pause size={18} color={ACTION_PAUSE_FG} />
            <Text style={styles.actionTextPause}>Pause</Text>
          </Pressable>

          <Pressable
            onPress={() => onDelete(expense)}
            accessibilityRole="button"
            accessibilityLabel={`Delete ${expense.name}`}
            style={({ pressed }) => [
              styles.actionButtonBase,
              styles.actionButtonDelete,
              pressed && styles.actionPressed,
            ]}>
            <Trash2 size={18} color={ACTION_DELETE_FG} />
            <Text style={styles.actionTextDelete}>Delete</Text>
          </Pressable>
        </View>
      </Card>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "black",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  title: {
    color: "#FFFFFF",
    fontFamily: "Figtree-Bold",
    fontSize: 20,
    letterSpacing: -0.5,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  headerPlaceholder: {
    width: 60,
  },
  listFooter: {
    paddingTop: 8,
    paddingBottom: 28,
    gap: LIST_GAP_BETWEEN_EXPENSE_CARDS,
  },
  pausedSection: {
    gap: LIST_GAP_BETWEEN_EXPENSE_CARDS,
    marginTop: LIST_GAP_BEFORE_NEXT_BUCKET,
  },
  pausedSectionTitle: {
    color: "#64748B",
    fontFamily: "Figtree-SemiBold",
    fontSize: 14,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  pausedCard: {
    paddingVertical: 16,
    paddingHorizontal: 16,
    opacity: 0.85,
  },
  pausedHint: {
    color: "#64748B",
    fontFamily: "Figtree-Regular",
    fontSize: 12,
    marginTop: 4,
    marginBottom: 12,
  },
  resumeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 11,
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: "rgba(16, 185, 129, 0.14)",
    borderColor: "rgba(52, 211, 153, 0.38)",
  },
  resumeBtnText: {
    color: ACTION_RESUME_FG,
    fontFamily: "Figtree-SemiBold",
    fontSize: 13,
  },
  summaryCard: {
    alignItems: "center",
    paddingVertical: 24,
  },
  summaryLabel: {
    color: "#94A3B8",
    fontFamily: "Figtree-Medium",
    fontSize: 14,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  summaryAmount: {
    color: "#10b981",
    fontFamily: "Figtree-Bold",
    fontSize: 36,
    marginTop: 8,
    letterSpacing: -1,
  },
  summarySubtext: {
    color: "#64748B",
    fontFamily: "Figtree-Regular",
    fontSize: 13,
    marginTop: 4,
  },
  emptyCard: {
    alignItems: "center",
    paddingVertical: 40,
  },
  emptyTitle: {
    color: "#E2E8F0",
    fontFamily: "Figtree-SemiBold",
    fontSize: 18,
    marginBottom: 8,
  },
  emptyText: {
    color: "#64748B",
    fontFamily: "Figtree-Regular",
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
    maxWidth: 280,
  },
  bucketHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 28,
  },
  bucketTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  bucketDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  bucketTitle: {
    color: "#E2E8F0",
    fontFamily: "Figtree-SemiBold",
    fontSize: 16,
  },
  bucketTotal: {
    color: "#94A3B8",
    fontFamily: "Figtree-Medium",
    fontSize: 14,
  },
  expenseCard: {
    paddingVertical: 16,
    paddingHorizontal: 16,
    gap: 14,
  },
  expenseHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  expenseInfo: {
    flex: 1,
    marginRight: 12,
  },
  expenseName: {
    color: "#FFFFFF",
    fontFamily: "Figtree-SemiBold",
    fontSize: 16,
    marginBottom: 6,
  },
  expenseFrequency: {
    color: "#64748B",
    fontFamily: "Figtree-Regular",
    fontSize: 13,
  },
  expenseAmountContainer: {
    alignItems: "flex-end",
  },
  expenseAmount: {
    color: "#10b981",
    fontFamily: "Figtree-Bold",
    fontSize: 18,
    letterSpacing: -0.5,
  },
  expenseAmountLabel: {
    color: "#64748B",
    fontFamily: "Figtree-Regular",
    fontSize: 12,
  },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: "rgba(16, 185, 129, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.3)",
  },
  badgeText: {
    color: "#10b981",
    fontFamily: "Figtree-Medium",
    fontSize: 12,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    paddingTop: 12,
    marginTop: 2,
    borderTopWidth: 1,
    borderTopColor: "rgba(148, 163, 184, 0.1)",
  },
  actionButtonBase: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 11,
    paddingHorizontal: 16,
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1,
  },
  actionButtonEdit: {
    backgroundColor: "rgba(59, 130, 246, 0.14)",
    borderColor: "rgba(96, 165, 250, 0.35)",
  },
  actionButtonPause: {
    backgroundColor: "rgba(245, 158, 11, 0.14)",
    borderColor: "rgba(251, 191, 36, 0.38)",
  },
  actionButtonDelete: {
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    borderColor: "rgba(248, 113, 113, 0.38)",
  },
  actionPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.98 }],
  },
  actionTextEdit: {
    color: ACTION_EDIT_FG,
    fontFamily: "Figtree-SemiBold",
    fontSize: 13,
  },
  actionTextPause: {
    color: ACTION_PAUSE_FG,
    fontFamily: "Figtree-SemiBold",
    fontSize: 13,
  },
  actionTextDelete: {
    color: ACTION_DELETE_FG,
    fontFamily: "Figtree-SemiBold",
    fontSize: 13,
  },
  footer: {
    padding: 20,
    paddingBottom: 32,
    backgroundColor: "black",
    borderTopWidth: 1,
    borderTopColor: "rgba(148, 163, 184, 0.1)",
  },
});
