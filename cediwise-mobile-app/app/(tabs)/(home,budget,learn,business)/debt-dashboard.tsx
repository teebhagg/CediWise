import { RefreshStatus } from "@/components/common/RefreshStatus";
import { useAutoSyncOnFocus } from "@/hooks/useAutoSyncOnFocus";
import { FeatureIntroButton } from "@/components/features/guides/FeatureIntroButton";
import { FinanceHeaderStrip, FINANCE_STRIP_HEIGHT } from "@/components/features/finance/FinanceHeaderStrip";
import { useFinanceSuggestion } from "@/hooks/useFinanceSuggestion";
import { PullRefreshControl, PullRefreshRow, usePullRefreshScroll } from "@/components/common/PullRefresh";
import { Button } from '@/components/PlatformButton';
import { FlashList } from "@shopify/flash-list";
import * as Haptics from "expo-haptics";
import { Stack, useRouter } from "expo-router";
import {
  Banknote,
  Calendar,
  DollarSign,
  Edit2,
  MessageCircle,
  Plus,
  Trash2,
  TrendingDown,
} from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AddDebtModal } from "@/components/AddDebtModal";
import { StrategyCompareCard } from "@/components/features/debt/StrategyCompareCard";
import { AppDialog } from "@/components/AppDialog";
import { AppTextField } from "@/components/AppTextField";
import { BackButton } from "@/components/BackButton";
import { Card } from "@/components/Card";
import { StandardHeader } from "@/components/CediWiseHeader";
import { getStandardHeaderWithBottomBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { useAppToast } from "@/hooks/useAppToast";
import { useAuth } from "@/hooks/useAuth";
import { FeatureIntroSheet } from "@/components/features/guides/FeatureIntroSheet";
import { FEATURE_INTROS } from "@/constants/featureIntros";
import { useFeatureIntro } from "@/hooks/useFeatureIntro";
import { useBudget } from "@/hooks/useBudget";
import { useTierContext } from "@/contexts/TierContext";
import { useDebts } from "@/hooks/useDebts";
import { useDebtStore } from "@/stores/debtStore";
import type { Debt, DebtPayment } from "@/types/budget";
import { formatDebtInterestRate } from "@/utils/debtPresentation";
import { toPesewas } from "@/utils/debtPayoff";
import { SYNC_WAIT_TIMEOUT_ERROR } from "@/utils/budgetSync";
import { shouldRedirectToBudgetForRestrictedUser } from "@/utils/tierGate";
import { waitWhile } from "@/utils/waitWhile";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";


export default function DebtDashboardScreen() {
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { pullY, scrollY: pullScrollY, onScroll: onPullScroll } = usePullRefreshScroll();
  const { user, isLoading: authLoading } = useAuth();
  const debtIntro = useFeatureIntro("debt", user?.id);
  const { canAccessBudget, isLoading: tierLoading } = useTierContext();
  const tierGateLoading = authLoading || tierLoading;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const finance = useFinanceSuggestion("debt");
  useAutoSyncOnFocus(() => refresh());

  const { showSuccess, showError, showInfo } = useAppToast();
  const budget = useBudget(user?.id);
  const monthlyIncome = budget.totals?.monthlyNetIncome || 0;

  const {
    debts,
    isLoading,
    error: debtsError,
    insights,
    addDebt,
    updateDebt,
    deleteDebt,
    recordPayment,
    voidPayment,
    payments,
    paymentHistoryError,
    calculatePayoffDate,
    getActiveDebts,
    refresh,
  } = useDebts(monthlyIncome);

  useEffect(() => {
    if (
      shouldRedirectToBudgetForRestrictedUser({
        hasUser: !!user?.id,
        isLoading: tierGateLoading,
        canAccessBudget,
      })
    ) {
      router.dismissTo("/(tabs)/(budget)");
    }
  }, [canAccessBudget, router, tierGateLoading, user?.id]);

  const [refreshing, setRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingDebt, setEditingDebt] = useState<Debt | null>(null);
  const [paymentDebt, setPaymentDebt] = useState<Debt | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [isPaymentSaving, setIsPaymentSaving] = useState(false);
  const paymentSaveLock = useRef(false);

  useEffect(() => {
    setEditingDebt(null);
    setPaymentDebt(null);
    setPaymentAmount("");
    setPaymentError(null);
  }, [user?.id]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    const start = Date.now();
    try {
      await refresh();
    } finally {
      await waitWhile(() => useDebtStore.getState().isLoading, {
        timeoutMs: 6_000,
        intervalMs: 48,
      });
      const elapsed = Date.now() - start;
      if (elapsed < 300) {
        await new Promise<void>((r) => setTimeout(r, 300 - elapsed));
      }
      setRefreshing(false);
    }
  }, [refresh]);

  const handleDelete = useCallback(
    (debt: Debt) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      Alert.alert(
        "Delete Debt",
        `Are you sure you want to delete "${debt.name}"?`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: async () => {
              try {
                await deleteDebt(debt.id);
                Haptics.notificationAsync(
                  Haptics.NotificationFeedbackType.Success,
                );
                showSuccess("Deleted", "Debt removed successfully");
              } catch (error) {
                showError(
                  "Could not delete debt",
                  error instanceof Error ? error.message : "Try again later.",
                );
              }
            },
          },
        ],
      );
    },
    [deleteDebt, showError, showSuccess],
  );

  const handleEdit = useCallback(
    (debt: Debt) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setEditingDebt(debt);
    },
    [],
  );

  const handleAddSubmit = useCallback(
    async (payload: Parameters<typeof addDebt>[0] & { sourceCycleId?: string | null }) => {
      const terms = {
        name: payload.name,
        totalAmount: payload.totalAmount,
        monthlyPayment: payload.monthlyPayment,
        interestRate: payload.interestRate,
        loanType: payload.loanType,
        interestRatePeriod: payload.interestRatePeriod,
        quotedTotalRepayable: payload.quotedTotalRepayable,
        termCount: payload.termCount,
        termUnit: payload.termUnit,
        repaymentFrequency: payload.repaymentFrequency,
        scheduledPaymentAmount: payload.scheduledPaymentAmount,
        nextPaymentDate: payload.nextPaymentDate,
        prepaymentTreatment: payload.prepaymentTreatment,
      };
      try {
        if (editingDebt) {
          await updateDebt(editingDebt.id, terms);
          setEditingDebt(null);
          showSuccess("Debt updated", "Loan terms were updated. Record or void a payment to change the balance.");
        } else {
          await addDebt({ ...terms, remainingAmount: payload.remainingAmount, sourceCycleId: payload.sourceCycleId });
          setShowAddModal(false);
          showSuccess("Debt added", "Your debt has been added successfully");
        }
      } catch (error) {
        showError(
          editingDebt ? "Could not update debt" : "Could not add debt",
          error instanceof Error ? error.message : "Try again later.",
        );
        throw error;
      }
    },
    [addDebt, editingDebt, showError, showSuccess, updateDebt],
  );

  const handleRecordPayment = useCallback(
    (debt: Debt) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setPaymentDebt(debt);
      setPaymentAmount("");
      setPaymentError(null);
    },
    [],
  );

  const handleVoidPayment = useCallback((payment: DebtPayment) => {
    Alert.alert(
      "Void payment?",
      "This restores the debt balance and removes this payment from budget spending. The history entry will remain marked as voided.",
      [
        { text: "Keep payment", style: "cancel" },
        {
          text: "Void payment",
          style: "destructive",
          onPress: async () => {
            try {
              const result = await voidPayment(payment.id);
              if (result.isVoidPending) {
                showInfo("Void saved", "It will sync when you’re back online.");
              } else {
                showSuccess("Payment voided", "The debt and budget were updated.");
              }
            } catch (error) {
              showError(
                "Could not void payment",
                error instanceof Error ? error.message : "Try again later.",
              );
            }
          },
        },
      ],
    );
  }, [showError, showInfo, showSuccess, voidPayment]);

  const openDebtAssistant = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.navigate("/debt/ai-chat" as any);
  }, [router]);

  const activeDebts = getActiveDebts();
  const hasDebts = activeDebts.length > 0;
  const closedDebts = debts.filter((debt) => !debt.isActive);

  const cycles = useMemo(
    () => budget.state?.cycles ?? [],
    [budget.state?.cycles],
  );

  const renderItem = useCallback(
    ({ item }: { item: Debt }) => (
      <DebtItem
        debt={item}
        payments={payments.filter((payment) => payment.debtId === item.id)}
        cycles={cycles}
        onEdit={handleEdit}
        onDelete={handleDelete}
        onRecordPayment={handleRecordPayment}
        onVoidPayment={handleVoidPayment}
        calculatePayoffDate={calculatePayoffDate}
        delay={0}
      />
    ),
    [
      cycles,
      payments,
      handleEdit,
      handleDelete,
      handleRecordPayment,
      handleVoidPayment,
      calculatePayoffDate,
    ],
  );

  const keyExtractor = useCallback((item: Debt) => item.id, []);

  const listHeader = useMemo(
    () => (
      <>
        {debtsError ? (
          <Animated.View entering={FadeInDown.duration(300).delay(0)}>
            <Card style={styles.errorCard}>
              <Text style={styles.errorTitle}>Could not load debts</Text>
              <Text style={styles.errorDetail}>{debtsError}</Text>
              <Pressable
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  void refresh();
                }}
                style={({ pressed }: { pressed: boolean }) => [
                  styles.retryButton,
                  pressed && styles.retryButtonPressed,
                ]}>
                <Text style={styles.retryButtonText}>Try again</Text>
              </Pressable>
            </Card>
          </Animated.View>
        ) : null}

        {!debtsError && isLoading && !hasDebts ? (
          <Animated.View entering={FadeInDown.duration(300).delay(0)}>
            <Card style={styles.loadingCard}>
              <ActivityIndicator size="large" color="#94A3B8" />
              <Text style={styles.loadingLabel}>Loading debts…</Text>
            </Card>
          </Animated.View>
        ) : null}

        {paymentHistoryError ? (
          <Card style={styles.historyErrorCard}>
            <Text style={styles.paymentHistoryErrorText}>
              Updating payment history. It will refresh on its own.
            </Text>
          </Card>
        ) : null}

        {hasDebts && (
          <View className="mt-5 gap-3">
            <Animated.View entering={FadeInDown.duration(300).delay(0)}>
              <Card style={styles.summaryCard}>
                <View style={styles.summaryHeader}>
                  <DollarSign size={24} color="#ef4444" />
                  <Text style={styles.summaryLabel}>Total Debt</Text>
                </View>
                <Text style={styles.summaryAmount}>
                  ₵
                  {insights.totalDebt.toLocaleString("en-GB", {
                    minimumFractionDigits: 2,
                  })}
                </Text>
              </Card>
            </Animated.View>

            <View style={styles.insightsRow}>
              <Animated.View
                entering={FadeInDown.duration(300).delay(50)}
                style={styles.insightCardContainer}>
                <Card style={styles.insightCard}>
                  <TrendingDown size={20} color="#f59e0b" />
                  <Text style={styles.insightLabel}>Monthly installments only</Text>
                  <Text style={styles.insightValue}>
                    ₵{insights.totalMonthlyPayment.toLocaleString("en-GB")}
                  </Text>
                </Card>
              </Animated.View>

              <Animated.View
                entering={FadeInDown.duration(300).delay(100)}
                style={styles.insightCardContainer}>
                <Card style={styles.insightCard}>
                  <Calendar size={20} color="#10b981" />
                  <Text style={styles.insightLabel}>Longest estimate</Text>
                  <Text style={styles.insightValue}>
                    {insights.projectedPayoffMonths == null
                      ? "Unavailable for non-monthly or incomplete schedules"
                      : `${insights.projectedPayoffMonths} months`}
                  </Text>
                  <Text style={styles.insightAssumption}>
                    Principal only. Each monthly payment stays with its current debt; no interest or fees.
                  </Text>
                </Card>
              </Animated.View>
            </View>

            {insights.debtToIncomeRatio !== null && (
              <Animated.View entering={FadeInDown.duration(300).delay(150)}>
                <Card style={styles.ratioCard}>
                  <Text style={styles.ratioLabel}>Debt-to-Income Ratio</Text>
                  <View style={styles.ratioContent}>
                    <Text
                      style={[
                        styles.ratioValue,
                        insights.debtToIncomeRatio > 0.36 &&
                        styles.ratioWarning,
                      ]}>
                      {(insights.debtToIncomeRatio * 100).toFixed(1)}%
                    </Text>
                    {insights.debtToIncomeRatio > 0.36 && (
                      <Text style={styles.ratioWarningText}>
                        ⚠️ Above recommended 36%
                      </Text>
                    )}
                  </View>
                </Card>
              </Animated.View>
            )}
          </View>
        )}

        {hasDebts ? (
          <View className="mt-3">
            <StrategyCompareCard debts={debts} />
          </View>
        ) : null}

        {hasDebts && user && canAccessBudget ? (
          <Button
            variant="secondary"
            onPress={openDebtAssistant}
            style={styles.assistantButton}
            accessibilityLabel="Ask the debt assistant about your payoff plan">
            <MessageCircle size={18} color="#E2E8F0" />
            <Text style={styles.assistantButtonLabel}>Ask about debt payoff</Text>
          </Button>
        ) : null}

        {!hasDebts && !isLoading && !debtsError && (
          <Animated.View entering={FadeInDown.duration(300).delay(0)}>
            <Card style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No Active Debts</Text>
              <Text style={styles.emptyText}>
                {closedDebts.length > 0
                  ? "Your closed debts and payment history are listed below."
                  : "Track your loans, credit cards, and other debts to stay on top of your payments."}
              </Text>
            </Card>
          </Animated.View>
        )}
      </>
    ),
    [
      canAccessBudget,
      debtsError,
      hasDebts,
      closedDebts.length,
      insights,
      isLoading,
      openDebtAssistant,
      paymentHistoryError,
      refresh,
      user,
    ],
  );

  if (tierGateLoading) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{
        title: "Debt Dashboard",
        headerLargeTitle: false,
        headerBackButtonDisplayMode: "minimal",
        headerRight: () => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>{[
<FeatureIntroButton key="intro" title="Debt Dashboard" onPress={debtIntro.open} />
          ]}</View>
        ),
      }} />
        <View style={styles.gateLoadingContent}>
          <ActivityIndicator
            size="large"
            color="#10b981"
            accessibilityLabel="Checking account access"
          />
          <Text style={styles.gateLoadingLabel}>Checking your account…</Text>
        </View>
      </View>
    );
  }

  if (!user || !canAccessBudget) {
    return null;
  }

  const handlePaymentSave = async () => {
    if (!paymentDebt || paymentSaveLock.current) return;
    const normalizedInput = paymentAmount.trim();
    if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(normalizedInput)) {
      setPaymentError("Enter an amount with no more than two decimal places.");
      return;
    }
    const amount = Number(normalizedInput);
    const amountPesewas = toPesewas(amount);
    const remainingPesewas = toPesewas(paymentDebt.remainingAmount);
    if (
      amountPesewas == null ||
      remainingPesewas == null ||
      amountPesewas <= 0 ||
      amountPesewas > remainingPesewas
    ) {
      setPaymentError(
        `Enter an amount between 0 and ₵${paymentDebt.remainingAmount.toLocaleString(
          "en-GB",
        )}`,
      );
      return;
    }
    paymentSaveLock.current = true;
    setIsPaymentSaving(true);
    try {
      const categories = budget.state?.categories ?? [];
      const activeCycleId = budget.activeCycle?.id ?? budget.state?.cycles[0]?.id;
      if (!activeCycleId) {
        throw new Error("Set up a budget cycle before recording a debt payment.");
      }
      const debtPaymentsCategory = categories.find(
        (c) =>
          c.name === "Debt Payments" &&
          c.cycleId === activeCycleId,
      );
      const payment = await recordPayment(paymentDebt.id, amount, {
        cycleId: activeCycleId,
        categoryId: debtPaymentsCategory?.id ?? null,
        occurredAt: new Date().toISOString(),
        interestRateAtPayment: paymentDebt.interestRate ?? null,
      });
      if (payment.isPending) {
        showInfo(
          "Payment saved",
          !payment.syncError || payment.syncError === SYNC_WAIT_TIMEOUT_ERROR
            ? "It will sync when you’re back online."
            : `Saved on this device; sync will retry. ${payment.syncError}`,
        );
      } else {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        showSuccess("Payment recorded", "Debt and budget were updated together.");
      }
      setPaymentDebt(null);
      setPaymentAmount("");
      setPaymentError(null);
    } catch (err) {
      showError(
        "Error",
        err instanceof Error ? err.message : "Failed to record payment",
      );
    } finally {
      paymentSaveLock.current = false;
      setIsPaymentSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <StandardHeader
        title="Debt Dashboard"
        leading={<BackButton />}
        centered
        actions={[<FeatureIntroButton key="intro" title="Debt Dashboard" onPress={debtIntro.open} />]}
        bottom={finance.suggestion ? <FinanceHeaderStrip finance={finance} /> : undefined}
        bottomHeight={finance.suggestion ? FINANCE_STRIP_HEIGHT : undefined}
      />
      <FeatureIntroSheet intro={FEATURE_INTROS.debt} isOpen={debtIntro.isOpen} onOpenChange={debtIntro.onOpenChange} />

      <RefreshStatus refreshing={refreshing} />
      <FlashList
        data={activeDebts}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        ListHeaderComponent={<>
          <PullRefreshRow pullY={pullY} refreshing={refreshing} />
          {listHeader}
        </>}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: getStandardHeaderWithBottomBodyOffsetTop(insets.top, { bottomHeight: finance.suggestion ? FINANCE_STRIP_HEIGHT : 0 }) },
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
            {closedDebts.length > 0 ? (
              <View style={styles.closedDebtsSection}>
                <Text style={styles.closedDebtsTitle}>Closed debts and payment history</Text>
                {closedDebts.map((debt) => (
                  <View key={debt.id}>{renderItem({ item: debt })}</View>
                ))}
              </View>
            ) : null}
          </View>
        } {...headerScrollIndicator}
      />

      {/* Add Button */}
      <View style={styles.footer}>
        <Button
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            setEditingDebt(null);
            setShowAddModal(true);
          }}>
          <Plus size={20} />
          <Text className="text-base font-semibold">Add Debt</Text>
        </Button>
      </View>

      <AddDebtModal
        visible={showAddModal || editingDebt !== null}
        editing={editingDebt !== null}
        initialValues={editingDebt}
        onClose={() => {
          setShowAddModal(false);
          setEditingDebt(null);
        }}
        onSubmit={handleAddSubmit}
      />

      {/* Record Payment Modal */}
      <AppDialog
        visible={!!paymentDebt}
        onOpenChange={(open) => {
          if (!open) {
            setPaymentDebt(null);
            setPaymentAmount("");
            setPaymentError(null);
          }
        }}
        icon={
          <View style={styles.paymentModalIconWrap}>
            <Banknote size={22} color="#10b981" />
          </View>
        }
        title="Record Payment"
        description={
          paymentDebt
            ? `Enter payment amount for ${paymentDebt.name}`
            : "Enter payment amount."
        }
        primaryLabel="Save payment"
        onPrimary={handlePaymentSave}
        loading={isPaymentSaving}
        secondaryLabel="Cancel"
        onSecondary={() => {
          setPaymentDebt(null);
          setPaymentAmount("");
          setPaymentError(null);
        }}
      >
        <View style={{ gap: 6, marginBottom: 4 }}>
          <AppTextField
            label="Amount (GHS)"
            value={paymentAmount}
            onChangeText={(v) => {
              setPaymentAmount(v);
              if (paymentError) setPaymentError(null);
            }}
            keyboardType="decimal-pad"
            placeholder="0.00"
            onSubmitEditing={handlePaymentSave}
          />
        </View>
        {paymentError ? (
          <Text style={styles.paymentErrorText}>{paymentError}</Text>
        ) : null}
      </AppDialog>

    </View>
  );
}

// Memoized Debt Item Component
const DebtItem = React.memo(function DebtItem({
  debt,
  payments,
  cycles,
  onEdit,
  onDelete,
  onRecordPayment,
  onVoidPayment,
  calculatePayoffDate,
  delay,
}: {
  debt: Debt;
  payments: DebtPayment[];
  cycles: { id: string; startDate: string; endDate: string }[];
  onEdit: (debt: Debt) => void;
  onDelete: (debt: Debt) => void;
  onRecordPayment: (debt: Debt) => void;
  onVoidPayment: (payment: DebtPayment) => void;
  calculatePayoffDate: (debt: Debt) => string | null;
  delay: number;
}) {
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const progress =
    debt.totalAmount > 0
      ? ((debt.totalAmount - debt.remainingAmount) / debt.totalAmount) * 100
      : 0;

  const payoffDate = calculatePayoffDate(debt);
  const interestRateLabel = formatDebtInterestRate(debt.interestRate);
  const repaymentFrequency = debt.repaymentFrequency ?? "monthly";
  const scheduledPayment =
    debt.scheduledPaymentAmount ?? debt.monthlyPayment;
  const loanTypeLabel = (debt.loanType ?? "unspecified").replaceAll("_", " ");

  return (
    <Animated.View entering={FadeInDown.duration(300).delay(delay)} className="mb-4">
      <Card style={styles.debtCard}>
        {/* Header */}
        <View style={styles.debtHeader}>
          <View style={styles.debtInfo}>
            <Text style={styles.debtName} numberOfLines={1}>
              {debt.name}
            </Text>
            {interestRateLabel !== null ? (
              <Text style={styles.debtInterest}>
                {interestRateLabel}
                {debt.interestRatePeriod && debt.interestRatePeriod !== "unknown"
                  ? ` · quoted ${debt.interestRatePeriod}`
                  : " · period unknown"}
              </Text>
            ) : null}
            <Text style={styles.debtSource}>Loan type: {loanTypeLabel}</Text>
            {debt.quotedTotalRepayable != null ? (
              <Text style={styles.debtSource}>
                Original quoted total: ₵{debt.quotedTotalRepayable.toLocaleString("en-GB")}
              </Text>
            ) : null}
            {debt.termCount != null && debt.termUnit ? (
              <Text style={styles.debtSource}>
                Original term: {debt.termCount} {debt.termUnit}
              </Text>
            ) : null}
            {debt.nextPaymentDate ? (
              <Text style={styles.debtSource}>
                Next due: {new Date(`${debt.nextPaymentDate}T00:00:00`).toLocaleDateString("en-GB")}
              </Text>
            ) : null}
            <Text style={styles.debtSource}>
              Early payment: {(debt.prepaymentTreatment ?? "unknown").replaceAll("_", " ")}
            </Text>
            {debt.sourceCycleId && (() => {
              const cycle = cycles.find((c) => c.id === debt.sourceCycleId);
              return cycle ? (
                <Text style={styles.debtSource} numberOfLines={1}>
                  Source: Cycle {cycle.startDate} – {cycle.endDate}
                </Text>
              ) : (
                <Text style={styles.debtSource} numberOfLines={1}>
                  Source: Cycle overspend
                </Text>
              );
            })()}
          </View>
          <View style={styles.debtAmountContainer}>
            <Text style={styles.debtRemaining}>
              ₵{debt.remainingAmount.toLocaleString("en-GB")}
            </Text>
            <Text style={styles.debtTotal}>
              of ₵{debt.totalAmount.toLocaleString("en-GB")}
            </Text>
          </View>
        </View>

        {/* Progress Bar */}
        <View style={styles.progressContainer}>
          <View style={styles.progressBarBg}>
            <View style={[styles.progressBarFill, { width: `${progress}%` }]} />
          </View>
          <Text style={styles.progressText}>{progress.toFixed(0)}% paid</Text>
        </View>

        {/* Payment Info */}
        <View style={styles.paymentInfo}>
          <View style={styles.paymentRow}>
            <Text style={styles.paymentLabel}>
              {repaymentFrequency === "monthly"
                ? "Monthly Payment"
                : repaymentFrequency === "unknown"
                  ? "Payment schedule unknown"
                  : `Installment · ${repaymentFrequency.replaceAll("_", " ")}`}
            </Text>
            <Text style={styles.paymentValue}>
              {scheduledPayment > 0
                ? `₵${scheduledPayment.toLocaleString("en-GB")}`
                : "Not entered"}
            </Text>
          </View>
          {payoffDate && (
            <View style={styles.paymentRow}>
              <Text style={styles.paymentLabel}>Estimate (principal only)</Text>
              <Text style={styles.paymentValue}>
                {new Date(payoffDate).toLocaleDateString("en-GB", {
                  month: "short",
                  year: "numeric",
                })}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.historySection}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: historyExpanded }}
            onPress={() => setHistoryExpanded((expanded) => !expanded)}
            style={styles.historyToggle}>
            <Text style={styles.historyToggleText}>
              Payment history ({payments.length})
            </Text>
            <Text style={styles.historyToggleText}>
              {historyExpanded ? "Hide" : "Show"}
            </Text>
          </Pressable>
          {historyExpanded ? (
            payments.length === 0 ? (
              <Text style={styles.historyEmptyText}>No payments recorded yet.</Text>
            ) : (
              <View style={styles.historyItems}>
                {payments.map((payment) => (
                  <View key={payment.id} style={styles.historyItem}>
                    <View style={styles.historyItemText}>
                      <Text style={styles.historyDate}>
                        {new Date(payment.occurredAt).toLocaleDateString("en-GB", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                        {payment.source === "legacy" ? " · Previous payment" : ""}
                      </Text>
                      {payment.remainingBefore != null && payment.remainingAfter != null ? (
                        <Text style={styles.historyBalance}>
                          ₵{payment.remainingBefore.toLocaleString("en-GB")} → ₵{payment.remainingAfter.toLocaleString("en-GB")}
                        </Text>
                      ) : payment.source === "legacy" ? (
                        <Text style={styles.historyUnknown}>Original balance details unavailable</Text>
                      ) : null}
                      {payment.interestRateAtPayment != null ? (
                        <Text style={styles.historyUnknown}>
                          {payment.interestRateAtPayment.toFixed(1)}% rate entered
                        </Text>
                      ) : null}
                      {payment.isPending ? (
                        <Text style={styles.historyPending}>
                          {payment.syncError ? "Sync needs attention" : "Pending sync"}
                        </Text>
                      ) : null}
                      {payment.isVoidPending ? (
                        <Text style={styles.historyPending}>
                          {payment.voidSyncError ? "Void sync needs attention" : "Void pending sync"}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.historyAmount}>
                      {payment.voidedAt
                        ? "Voided"
                        : `−₵${payment.amount.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                    </Text>
                    {payment.source === "app" && !payment.voidedAt && !payment.isVoidPending ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Void payment of ${payment.amount} cedis`}
                        onPress={() => onVoidPayment(payment)}
                        style={styles.voidPaymentButton}>
                        <Text style={styles.voidPaymentLabel}>Void</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ))}
              </View>
            )
          ) : null}
        </View>

        {/* Closed debts keep their payment history reachable for review and void. */}
        {debt.isActive ? (
          <View style={styles.actions}>
            <Button
              onPress={() => onRecordPayment(debt)}
              style={({ pressed }: { pressed: boolean }) => [
                styles.actionButtonPrimary,
                pressed && styles.actionPressed,
              ]}>
              <DollarSign size={18} color="#FFFFFF" />
              <Text style={styles.actionTextPrimary}>Record Payment</Text>
            </Button>

            <View style={styles.secondaryActions}>
              <Button
                variant="secondary"
                onPress={() => onEdit(debt)}
                style={({ pressed }: { pressed: boolean }) => [
                  styles.actionButton,
                  pressed && styles.actionPressed,
                ]}>
                <Edit2 size={18} color="#64748B" />
              </Button>

              <Button
                variant="danger-soft"
                onPress={() => onDelete(debt)}
                style={({ pressed }: { pressed: boolean }) => [
                  styles.actionButton,
                  pressed && styles.actionPressed,
                ]}>
                <Trash2 size={18} color="#ef4444" />
              </Button>
            </View>
          </View>
        ) : (
          <Text style={styles.closedDebtNote}>Closed debt · recorded payments remain available above.</Text>
        )}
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
    padding: 20,
    gap: 16,
  },
  headerPlaceholder: {
    width: 60,
  },
  listFooter: {
    minHeight: 36,
    paddingBottom: 64,
    gap: 8,
  },
  closedDebtsSection: {
    gap: 8,
    marginTop: 12,
  },
  closedDebtsTitle: {
    color: "#94A3B8",
    fontFamily: "Figtree-SemiBold",
    fontSize: 14,
    marginBottom: 4,
  },
  gateLoadingContent: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  gateLoadingLabel: {
    color: "#94A3B8",
    fontFamily: "Figtree-Medium",
    fontSize: 15,
  },
  summaryCard: {
    paddingVertical: 24,
  },
  summaryHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 12,
  },
  summaryLabel: {
    color: "#94A3B8",
    fontFamily: "Figtree-Medium",
    fontSize: 14,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  summaryAmount: {
    color: "#ef4444",
    fontFamily: "Figtree-Bold",
    fontSize: 36,
    letterSpacing: -1,
  },
  insightsRow: {
    flexDirection: "row",
    gap: 12,
  },
  insightCardContainer: {
    flex: 1,
    alignSelf: "stretch",
  },
  assistantButton: {
    width: "100%",
    minHeight: 52,
    marginTop: 12,
  },
  assistantButtonLabel: {
    color: "#E2E8F0",
    fontFamily: "Figtree-SemiBold",
    fontSize: 15,
  },
  insightCard: {
    flex: 1,
    padding: 16,
    gap: 8,
  },
  insightLabel: {
    color: "#94A3B8",
    fontFamily: "Figtree-Medium",
    fontSize: 12,
  },
  insightValue: {
    color: "#FFFFFF",
    fontFamily: "Figtree-Bold",
    fontSize: 20,
    letterSpacing: -0.5,
  },
  insightAssumption: {
    color: "#64748B",
    fontFamily: "Figtree-Regular",
    fontSize: 10,
    lineHeight: 14,
  },
  ratioCard: {
    padding: 20,
  },
  ratioLabel: {
    color: "#94A3B8",
    fontFamily: "Figtree-Medium",
    fontSize: 14,
    marginBottom: 12,
  },
  ratioContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  ratioValue: {
    color: "#10b981",
    fontFamily: "Figtree-Bold",
    fontSize: 32,
    letterSpacing: -1,
  },
  ratioWarning: {
    color: "#f59e0b",
  },
  ratioWarningText: {
    color: "#f59e0b",
    fontFamily: "Figtree-Medium",
    fontSize: 13,
  },
  errorCard: {
    paddingVertical: 20,
    paddingHorizontal: 16,
    gap: 10,
  },
  errorTitle: {
    color: "#fecaca",
    fontFamily: "Figtree-SemiBold",
    fontSize: 16,
  },
  errorDetail: {
    color: "#94A3B8",
    fontFamily: "Figtree-Regular",
    fontSize: 13,
    lineHeight: 18,
  },
  retryButton: {
    marginTop: 4,
    alignSelf: "flex-start",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: "rgba(34,197,94,0.15)",
    borderWidth: 1,
    borderColor: "rgba(34,197,94,0.4)",
  },
  retryButtonPressed: {
    opacity: 0.85,
  },
  retryButtonText: {
    color: "#86efac",
    fontFamily: "Figtree-SemiBold",
    fontSize: 14,
  },
  loadingCard: {
    alignItems: "center",
    paddingVertical: 32,
    gap: 12,
  },
  loadingLabel: {
    color: "#94A3B8",
    fontFamily: "Figtree-Medium",
    fontSize: 14,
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
  debtCard: {
    padding: 20,
    gap: 16,
  },
  debtHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  debtInfo: {
    flex: 1,
    marginRight: 12,
  },
  debtName: {
    color: "#FFFFFF",
    fontFamily: "Figtree-Bold",
    fontSize: 18,
    marginBottom: 4,
    letterSpacing: -0.3,
  },
  debtInterest: {
    color: "#f59e0b",
    fontFamily: "Figtree-Medium",
    fontSize: 13,
  },
  debtSource: {
    color: "#64748B",
    fontFamily: "Figtree-Regular",
    fontSize: 12,
    marginTop: 2,
  },
  closedDebtNote: {
    color: "#94A3B8",
    fontFamily: "Figtree-Medium",
    fontSize: 12,
    paddingTop: 8,
  },
  debtAmountContainer: {
    alignItems: "flex-end",
  },
  debtRemaining: {
    color: "#ef4444",
    fontFamily: "Figtree-Bold",
    fontSize: 20,
    letterSpacing: -0.5,
  },
  debtTotal: {
    color: "#64748B",
    fontFamily: "Figtree-Regular",
    fontSize: 12,
  },
  progressContainer: {
    gap: 8,
  },
  progressBarBg: {
    height: 8,
    backgroundColor: "rgba(148, 163, 184, 0.1)",
    borderRadius: 4,
    overflow: "hidden",
  },
  progressBarFill: {
    height: "100%",
    backgroundColor: "#10b981",
    borderRadius: 4,
  },
  progressText: {
    color: "#94A3B8",
    fontFamily: "Figtree-Medium",
    fontSize: 12,
    textAlign: "right",
  },
  paymentInfo: {
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(148, 163, 184, 0.1)",
  },
  historySection: {
    marginTop: 14,
    borderTopWidth: 1,
    borderTopColor: "rgba(148, 163, 184, 0.18)",
    paddingTop: 10,
  },
  historyToggle: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  historyToggleText: {
    color: "#CBD5E1",
    fontFamily: "Figtree-SemiBold",
    fontSize: 13,
  },
  historyItems: {
    gap: 10,
    paddingTop: 8,
  },
  historyItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  historyItemText: {
    flex: 1,
    gap: 2,
  },
  historyDate: {
    color: "#94A3B8",
    fontFamily: "Figtree-Medium",
    fontSize: 12,
  },
  historyBalance: {
    color: "#CBD5E1",
    fontFamily: "Figtree-Medium",
    fontSize: 12,
  },
  historyUnknown: {
    color: "#64748B",
    fontFamily: "Figtree-Regular",
    fontSize: 11,
  },
  historyPending: {
    color: "#FBBF24",
    fontFamily: "Figtree-Medium",
    fontSize: 11,
  },
  historyAmount: {
    color: "#E2E8F0",
    fontFamily: "Figtree-SemiBold",
    fontSize: 13,
  },
  voidPaymentButton: {
    minHeight: 36,
    minWidth: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  voidPaymentLabel: {
    color: "#FCA5A5",
    fontFamily: "Figtree-SemiBold",
    fontSize: 12,
  },
  historyEmptyText: {
    color: "#94A3B8",
    fontFamily: "Figtree-Regular",
    fontSize: 12,
    paddingVertical: 8,
  },
  historyErrorCard: {
    marginTop: 12,
    padding: 12,
  },
  paymentHistoryErrorText: {
    color: "#FBBF24",
    fontFamily: "Figtree-Medium",
    fontSize: 13,
  },
  paymentRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  paymentLabel: {
    color: "#94A3B8",
    fontFamily: "Figtree-Regular",
    fontSize: 13,
  },
  paymentValue: {
    color: "#E2E8F0",
    fontFamily: "Figtree-SemiBold",
    fontSize: 14,
  },
  actions: {
    flexDirection: "row",
    gap: 12,
    paddingTop: 8,
  },
  actionButtonPrimary: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: "#10b981",
  },
  actionTextPrimary: {
    fontFamily: "Figtree-SemiBold",
    fontSize: 14,
  },
  secondaryActions: {
    flexDirection: "row",
    gap: 8,
  },
  actionButton: {
    minWidth: 48,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: "rgba(148, 163, 184, 0.05)",
  },
  actionPressed: {
    opacity: 0.6,
  },
  footer: {
    padding: 20,
    paddingBottom: 32,
    backgroundColor: "black",
    borderTopWidth: 1,
    borderTopColor: "rgba(148, 163, 184, 0.1)",
  },
  paymentModalIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(16, 185, 129, 0.15)",
  },
  paymentErrorText: {
    color: "#FCA5A5",
    fontSize: 12,
    marginTop: 2,
    textAlign: "center",
  },
});
