import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { BackButton } from "@/components/BackButton";
import { Card } from "@/components/Card";
import { StandardHeader } from "@/components/CediWiseHeader";
import { useBudgetScreenState } from "@/components/features/budget/useBudgetScreenState";
import { CashFlowSetupModal } from "@/components/features/budget/CashFlowSetupModal";
import { SalaryResetModal } from "@/components/features/budget/SalaryResetModal";
import { useTierContext } from "@/contexts/TierContext";
import { useMobileFeatureFlag } from "@/hooks/useMobileFeatureFlag";
import { useAuth } from "@/hooks/useAuth";
import { useCashFlowStore } from "@/stores/cashFlowStore";
import { useCashFlowDayKey } from "@/hooks/useCashFlowDayKey";
import { useRecurringExpensesStore } from "@/stores/recurringExpensesStore";
import { computeCashRunwayForecast, formatCashRunwayDate, isDataStale, needsSalaryReset } from "@/utils/cashFlow";
import { formatCurrency } from "@/utils/formatCurrency";
import { hasCompleteBudgetCycleHistory } from "@/utils/budgetAggregateUi";
import { usePostHog } from "posthog-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { useIsFocused } from "expo-router";
import { canShowCashFlowDetail, shouldRedirectCashFlowDetail, shouldTrackCashFlowDetailView } from "@/utils/cashFlowAccess";
import { ActivityIndicator, Text, View } from "react-native";
import { FinanceHeaderStrip, FINANCE_STRIP_HEIGHT } from "@/components/features/finance/FinanceHeaderStrip";
import { useFinanceSuggestion } from "@/hooks/useFinanceSuggestion";
import { Pressable } from "@/components/PlatformPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { PartyPopper, Pencil, RefreshCw, Wallet } from "lucide-react-native";

function displayDate(value: string | null): string {
  return value ? formatCashRunwayDate(value) : "No runout within this estimate window";
}

export default function BudgetCashFlowScreen() {
  const posthog = usePostHog();
  const forecastDayKey = useCashFlowDayKey();
  const insets = useSafeAreaInsets();
  const finance = useFinanceSuggestion("budget");
  const { user } = useAuth();
  const { enabled: cashFlowEnabled, resolved: cashFlowFlagResolved } = useMobileFeatureFlag("survive_the_month_cash_flow_v1", user?.id);
  const isFocused = useIsFocused();
  const { canAccessBudget } = useTierContext();
  const { derived, budget, router } = useBudgetScreenState();
  const { balance, monthlyIncome, monthlyIncomeConfirmedNet, lastReset, isSetup, isLoading } = useCashFlowStore();
  const {
    recurringExpenses,
    isLoading: recurringLoading,
    error: recurringError,
    loadRecurringExpenses,
  } = useRecurringExpensesStore();
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const analyticsLoggedRef = useRef(false);
  const scrollY = useSharedValue(0);
  const scrollHandler = useAnimatedScrollHandler((event) => { scrollY.value = event.contentOffset.y; });

  const paydayDay = budget.state?.prefs?.paydayDay ?? null;
  const cycleStartDate = derived.activeCycle?.startDate ?? null;
  const cashFlowHistoryComplete = hasCompleteBudgetCycleHistory(
    budget.historyCoverage,
    derived.activeCycleId,
    cycleStartDate,
    budget.pendingCount,
    budget.state?.transactions ?? [],
    budget.state?.historyConfirmedIds ?? [],
  );
  const cycleTransactions = useMemo(
    () => derived.activeCycleId
      ? (budget.state?.transactions ?? []).filter((transaction) => transaction.cycleId === derived.activeCycleId)
      : [],
    [budget.state?.transactions, derived.activeCycleId],
  );
  const dataStale = isDataStale(lastReset);
  const showPaydayReset = needsSalaryReset(paydayDay, lastReset);
  const cashFlowAccess = { isFocused, flagResolved: cashFlowFlagResolved, flagEnabled: cashFlowEnabled, canAccessBudget };
  const cashFlowDetailVisible = canShowCashFlowDetail(cashFlowAccess);
  const redirectCashFlowDetail = shouldRedirectCashFlowDetail(cashFlowAccess);

  const forecast = useMemo(() => {
    if (isLoading || recurringLoading || recurringError || !isSetup || balance == null || !cycleStartDate || !cashFlowHistoryComplete) return null;
    return computeCashRunwayForecast({
      currentBalance: balance,
      monthlyIncome: monthlyIncomeConfirmedNet ? monthlyIncome : null,
      paydayDay,
      cycleStartDate,
      balanceAsOf: lastReset,
      todayKey: forecastDayKey,
      transactions: cycleTransactions.map((transaction) => ({
        amount: transaction.amount,
        occurredAt: transaction.occurredAt,
        categoryId: transaction.categoryId,
        bucket: transaction.bucket,
      })),
      recurringExpenses: recurringExpenses.map((expense) => ({
        amount: expense.amount,
        frequency: expense.frequency,
        isActive: expense.isActive,
        startDate: expense.startDate,
        endDate: expense.endDate,
        categoryId: expense.categoryId,
      })),
    });
  }, [balance, cashFlowHistoryComplete, cycleStartDate, cycleTransactions, forecastDayKey, isLoading, isSetup, lastReset, monthlyIncome, monthlyIncomeConfirmedNet, paydayDay, recurringError, recurringExpenses, recurringLoading]);
  const trackCashFlowDetailView = shouldTrackCashFlowDetailView({
    ...cashFlowAccess,
    hasForecast: !!forecast,
    hasAnalyticsClient: !!posthog,
  });

  useEffect(() => {
    if (redirectCashFlowDetail) router.replace("/(tabs)/(budget)");
  }, [redirectCashFlowDetail, router]);

  useEffect(() => {
    if (!forecast || analyticsLoggedRef.current || !trackCashFlowDetailView) return;
    posthog?.capture("cash_flow_detail_viewed", { observed_days: forecast.observedDays });
    analyticsLoggedRef.current = true;
  }, [forecast, posthog, trackCashFlowDetailView]);

  if (!cashFlowDetailVisible) return null;
  const headerPad = getStandardHeaderBodyOffsetTop(insets.top);

  return (
    <View style={{ flex: 1, backgroundColor: "black" }}>
      <StandardHeader centered
        title="Survive the Month"
        leading={<BackButton />}
        bottom={finance.suggestion ? <View style={{ paddingHorizontal: 20 }}><FinanceHeaderStrip finance={finance} inset={false} /></View> : undefined}
        bottomHeight={finance.suggestion ? FINANCE_STRIP_HEIGHT : undefined}
      />
      <Animated.ScrollView showsVerticalScrollIndicator={false} onScroll={scrollHandler} scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: 120, paddingHorizontal: 20, paddingTop: headerPad }}>
        <View style={{ height: finance.suggestion ? FINANCE_STRIP_HEIGHT : 0 }} />
        {!user?.id ? (
          <Text className="text-slate-400 text-center mt-8">Sign in to view cash flow.</Text>
        ) : isLoading || recurringLoading ? (
          <View className="items-center justify-center mt-16 py-12"><ActivityIndicator size="large" color="#10B981" /><Text className="text-slate-400 text-sm mt-4">Loading cash flow…</Text></View>
        ) : dataStale && isSetup ? (
          <Card className="border border-amber-500/30">
            <View className="flex-row items-center gap-3"><RefreshCw size={18} color="#F59E0B" /><View className="flex-1"><Text className="text-white font-semibold">Cash flow data is stale</Text><Text className="text-slate-400 text-xs mt-1">Update your balance and reset date before using this estimate.</Text></View></View>
            <Pressable onPress={() => setShowResetModal(true)} className="mt-3 py-3 rounded-xl bg-amber-500/10 border border-amber-500/20 items-center"><Text className="text-amber-400 font-semibold">Update balance</Text></Pressable>
          </Card>
        ) : recurringError && isSetup ? (
          <Card className="border border-amber-500/30">
            <Text className="text-white font-semibold">Recurring bills unavailable</Text>
            <Text className="text-slate-400 text-sm mt-2 leading-5">The scheduled expense list could not be loaded, so this estimate is paused.</Text>
            <Pressable onPress={() => void loadRecurringExpenses()} className="mt-3 py-3 rounded-xl bg-amber-500/10 items-center"><Text className="text-amber-400 font-semibold">Retry recurring expenses</Text></Pressable>
          </Card>
        ) : !isSetup ? (
          <Card className="border border-emerald-500/20">
            <View className="flex-row items-center gap-3 mb-3"><Wallet size={20} color="#10B981" /><View className="flex-1"><Text className="text-white font-semibold text-base">Set up Survive the Month</Text><Text className="text-slate-400 text-xs mt-1">Add a current balance and net monthly income.</Text></View></View>
            <Pressable onPress={() => setShowSetupModal(true)} className="py-3 rounded-xl bg-emerald-500 items-center"><Text className="text-black font-bold">Set up cash flow</Text></Pressable>
          </Card>
        ) : !cashFlowHistoryComplete ? (
          <Card className="border border-amber-500/30"><Text className="text-white font-semibold">Estimate unavailable</Text><Text className="text-slate-400 text-sm mt-2 leading-5">Complete transaction history for this cycle is not available yet. Refresh budget history before using a cash-flow estimate.</Text></Card>
        ) : forecast?.sufficiency === "insufficient" ? (
          <Card className="border border-slate-700/50"><Text className="text-white font-semibold">A full week of history is needed</Text><Text className="text-slate-400 text-sm mt-2 leading-5">This estimate uses complete budget history from the current cycle. Keep recording expenses; the range appears after seven full days.</Text><Text className="text-slate-500 text-xs mt-3">Observed cycle days: {forecast.observedDays}</Text></Card>
        ) : forecast?.sufficiency === "balance-date-missing" || forecast?.sufficiency === "balance-outside-history" ? (
          <Card className="border border-amber-500/30"><Text className="text-white font-semibold">Balance needs confirmation</Text><Text className="text-slate-400 text-sm mt-2 leading-5">The saved balance date is missing or older than the complete transaction window. Update your current balance before using the estimate.</Text><Pressable onPress={() => setShowResetModal(true)} className="mt-3 py-3 rounded-xl bg-amber-500/10 items-center"><Text className="text-amber-400 font-semibold">Confirm current balance</Text></Pressable></Card>
        ) : forecast ? (
          <>
            {showPaydayReset && <Pressable onPress={() => setShowResetModal(true)} className="flex-row items-center gap-2 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-2.5 mb-4"><PartyPopper size={16} color="#34D399" /><Text className="text-emerald-400 font-medium text-sm">Payday — update your current balance if income has arrived</Text></Pressable>}
            <View className="flex-row items-center justify-between mb-3"><Text className="text-slate-500 text-xs uppercase tracking-wide">Current position</Text><Pressable onPress={() => setShowResetModal(true)} accessibilityRole="button" accessibilityLabel="Update cash balance" className="w-11 h-11 items-center justify-center rounded-xl bg-slate-800 border border-slate-700"><Pencil size={20} color="#10B981" /></Pressable></View>
            <Card className="border border-slate-700/50 mb-4">
              <Text className="text-slate-500 text-xs font-medium uppercase">Estimated balance after recorded spending</Text>
              <Text className="text-white text-3xl font-bold mt-1">GHS {formatCurrency(forecast.startingBalance)}</Text>
              <Text className="text-slate-400 text-sm mt-2">Recorded spending window: {forecast.observedDays} full days</Text>
              {forecast.nextPaydayDate && <Text className="text-slate-400 text-sm mt-1">Next payday: {displayDate(forecast.nextPaydayDate)}{forecast.expectedIncome != null ? " · net income GHS " + formatCurrency(forecast.expectedIncome) : " · income excluded"}</Text>}
            </Card>
            <Card className="border border-emerald-500/20 mb-4">
              <Text className="text-slate-500 text-xs font-medium uppercase tracking-wide mb-3">Estimated runway range</Text>
              <View className="gap-4">
                <View><Text className="text-slate-400 text-sm">High-spend case</Text><Text className="text-white text-xl font-bold mt-1">{displayDate(forecast.highSpendRunOutDate)}</Text><Text className="text-slate-500 text-xs mt-1">Repeats the highest single observed daily spending total.</Text></View>
                <View className="h-px bg-slate-700/70" />
                <View><Text className="text-slate-400 text-sm">Typical observed-spend case</Text><Text className="text-white text-xl font-bold mt-1">{displayDate(forecast.averageSpendRunOutDate)}</Text><Text className="text-slate-500 text-xs mt-1">Repeats average daily spending over the observed cycle days.</Text></View>
              </View>
            </Card>
            <Card className="border border-slate-700/50 mb-4">
              <Text className="text-white font-semibold mb-2">What this estimate includes</Text>
              <Text className="text-slate-400 text-sm leading-5">Current balance, recorded variable spending, scheduled recurring expenses ({forecast.recurringExpenseCount}), and expected net monthly income when both payday and income are set.</Text>
              <Text className="text-white font-semibold mt-4 mb-2">Assumptions and exclusions</Text>
              <Text className="text-slate-400 text-sm leading-5">Recurring expense start dates act as due-date anchors; monthly dates are clipped to month end. On a payday, scheduled expenses are counted before income. The estimate starts tomorrow because recurring payment status for today is unavailable. It assumes the next configured payday income is not already in the starting balance; early or advance deposits can otherwise be counted twice. Variable or bonus income, future one-off costs, unrecorded spending, and schedule changes are excluded. This is a scenario range, not a guarantee.</Text>
              {!monthlyIncomeConfirmedNet && <Text className="text-amber-300 text-sm mt-3 leading-5">Monthly income is excluded until you confirm a net take-home amount. Existing saved income may come from legacy gross or combined income data.</Text>}
              <Pressable onPress={() => setShowSetupModal(true)} className="mt-3 py-3 rounded-xl bg-emerald-500/10 items-center"><Text className="text-emerald-400 font-semibold">Review balance and net monthly income</Text></Pressable>
            </Card>
          </>
        ) : null}
      </Animated.ScrollView>
      {showResetModal && <SalaryResetModal visible onClose={() => setShowResetModal(false)} currentMonthlyIncome={monthlyIncomeConfirmedNet ? monthlyIncome : null} currentBalance={forecast?.sufficiency === "ready" ? forecast.startingBalance : null} />}
      {showSetupModal && <CashFlowSetupModal visible onClose={() => setShowSetupModal(false)} prefillBalance={forecast?.sufficiency === "ready" ? forecast.startingBalance : null} prefillMonthlyIncome={monthlyIncomeConfirmedNet ? monthlyIncome : null} />}
    </View>
  );
}
