import AsyncStorage from "@react-native-async-storage/async-storage";
import { ButtonText } from "@/components/ButtonText";
import { useAuth } from "@/hooks/useAuth";
import * as Haptics from "expo-haptics";
import { usePostHog } from "posthog-react-native";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { ChevronRight, Lock, Pencil, RefreshCw, Wallet } from "lucide-react-native";

import { Card } from "@/components/Card";
import { useCashFlowStore } from "@/stores/cashFlowStore";
import { useRecurringExpensesStore } from "@/stores/recurringExpensesStore";
import { useCashFlowDayKey } from "@/hooks/useCashFlowDayKey";
import type { BudgetTransaction } from "@/types/budget";
import { computeCashRunwayForecast, formatCashRunwayDate, isDataStale } from "@/utils/cashFlow";
import { formatCurrency } from "@/utils/formatCurrency";
import { CashFlowSetupModal } from "./CashFlowSetupModal";
import { SalaryResetModal } from "./SalaryResetModal";

const EMERALD = "#10B981";
const WIDGET_SUBTITLE = "A cash-flow range based on your balance, recorded spending, payday and scheduled bills.";

type Props = {
  visible: boolean;
  canAccessBudget: boolean;
  paydayDay?: number | null;
  cycleTransactions: BudgetTransaction[];
  cycleStartDate?: string | null;
  historyComplete: boolean;
  /** Spending looks likely to run out before payday: the only reason to offer setup. */
  atRisk: boolean;
  onUpgradePress?: () => void;
};

function displayDate(date: string | null): string {
  if (!date) return "No runout in this window";
  return formatCashRunwayDate(date);
}

export function CashFlowWidget({
  visible,
  canAccessBudget,
  paydayDay,
  cycleTransactions,
  cycleStartDate,
  historyComplete,
  atRisk,
  onUpgradePress,
}: Props) {
  const userId = useAuth().user?.id;
  const dismissedKey = `@cediwise_cash_flow_prompt_dismissed:${userId}`;
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  useEffect(() => {
    void AsyncStorage.getItem(dismissedKey).then((value) => setDismissed(value === "true"));
  }, [dismissedKey]);
  const router = useRouter();
  const posthog = usePostHog();
  const forecastDayKey = useCashFlowDayKey();
  const openCashFlowDetail = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch((error) => {
      if (__DEV__) console.debug("Haptics failed:", error);
    });
    router.push("/budget/cash-flow");
  };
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
  const dataStale = isDataStale(lastReset);

  const forecast = useMemo(() => {
    if (isLoading || recurringLoading || recurringError || !isSetup || balance == null || !cycleStartDate || !historyComplete) return null;
    return computeCashRunwayForecast({
      currentBalance: balance,
      monthlyIncome: monthlyIncomeConfirmedNet ? monthlyIncome : null,
      paydayDay: paydayDay ?? null,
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
  }, [balance, cycleStartDate, cycleTransactions, forecastDayKey, historyComplete, isLoading, isSetup, lastReset, monthlyIncome, monthlyIncomeConfirmedNet, paydayDay, recurringError, recurringExpenses, recurringLoading]);

  useEffect(() => {
    if (!visible || !forecast || analyticsLoggedRef.current) return;
    analyticsLoggedRef.current = true;
    posthog?.capture("cash_flow_viewed", { observed_days: forecast.observedDays });
  }, [forecast, posthog, visible]);

  // Not set up: stay out of the way unless it can help. Anyone set up keeps their estimate.
  if (!visible || (!isSetup && (!atRisk || dismissed !== false))) return null;

  if (!canAccessBudget) {
    return (
      <Card>
        <View className="flex-row items-center gap-3">
          <View className="w-10 h-10 rounded-xl bg-emerald-500/15 items-center justify-center"><Wallet size={20} color={EMERALD} /></View>
          <View className="flex-1">
            <Text className="text-white font-semibold text-base">Survive the Month</Text>
            <Text className="text-slate-400 text-xs mt-1 leading-[18px]">{WIDGET_SUBTITLE}</Text>
          </View>
          <Lock size={14} color="#6B7280" />
        </View>
        {onUpgradePress && (
          <Pressable onPress={onUpgradePress} accessibilityRole="button" accessibilityLabel="Upgrade to Smart Budget" className="mt-3 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 items-center">
            <Text className="text-emerald-400 font-semibold text-sm">Upgrade to Smart Budget</Text>
          </Pressable>
        )}
      </Card>
    );
  }

  if (isLoading || recurringLoading) {
    return <Card><View className="py-8 items-center gap-2"><ActivityIndicator size="small" color={EMERALD} /><Text className="text-slate-500 text-xs">Loading cash flow…</Text></View></Card>;
  }

  if (dataStale && isSetup) {
    return (
      <>
        <Card className="border border-amber-500/30">
          <View className="flex-row items-center gap-3">
            <RefreshCw size={18} color="#F59E0B" />
            <View className="flex-1"><Text className="text-white font-semibold">Cash flow data is stale</Text><Text className="text-slate-400 text-xs mt-0.5">Update your balance and reset date before using this estimate.</Text></View>
          </View>
          <Pressable onPress={() => setShowResetModal(true)} className="mt-3 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 items-center"><Text className="text-amber-400 font-semibold text-sm">Update balance</Text></Pressable>
        </Card>
        {showResetModal && <SalaryResetModal visible onClose={() => setShowResetModal(false)} currentMonthlyIncome={monthlyIncomeConfirmedNet ? monthlyIncome : null} />}
      </>
    );
  }

  if (!isSetup) {
    return (
      <>
        <Card className="border border-emerald-500/20">
          <View className="flex-row items-center gap-3 mb-3">
            <View className="w-10 h-10 rounded-xl bg-emerald-500/15 items-center justify-center"><Wallet size={20} color={EMERALD} /></View>
            <View className="flex-1"><Text className="text-white font-semibold text-base">Survive the Month</Text><Text className="text-slate-400 text-xs mt-1 leading-[18px]">At this pace your money may run out before payday.</Text></View>
          </View>
          <Text className="text-slate-400 text-sm leading-5 mb-3">Add the money you have now to check whether it will last until payday.</Text>
          <Pressable onPress={() => setShowSetupModal(true)} accessibilityRole="button" accessibilityLabel="Check if my money will last" className="py-3 rounded-xl bg-emerald-500 items-center"><ButtonText className="text-black text-sm">Check if it will last</ButtonText></Pressable>
          <Pressable onPress={() => { setDismissed(true); void AsyncStorage.setItem(dismissedKey, "true"); }} accessibilityRole="button" className="mt-1 py-3 items-center"><Text className="text-slate-400 text-sm">Not now</Text></Pressable>
        </Card>
        {showSetupModal && <CashFlowSetupModal visible onClose={() => setShowSetupModal(false)} />}
      </>
    );
  }

  if (recurringError) {
    return (
      <Card className="border border-amber-500/30">
        <Text className="text-white font-semibold">Recurring bills unavailable</Text>
        <Text className="text-slate-400 text-sm mt-2 leading-5">The scheduled expense list could not be loaded, so this estimate is paused.</Text>
        <Pressable onPress={() => void loadRecurringExpenses()} accessibilityRole="button" className="mt-3 py-3 rounded-xl bg-amber-500/10 items-center"><Text className="text-amber-400 font-semibold">Retry recurring expenses</Text></Pressable>
      </Card>
    );
  }

  const isReady = forecast?.sufficiency === "ready";
  const forecastLine = forecast?.sufficiency === "balance-date-missing" || forecast?.sufficiency === "balance-outside-history"
    ? "Confirm a current balance within the available transaction history."
    : isReady
    ? "High-spend case: " + displayDate(forecast.highSpendRunOutDate) + " · Typical: " + displayDate(forecast.averageSpendRunOutDate)
    : !historyComplete
      ? "Complete transaction history is needed before estimating."
      : "Log a full week of spending before this range is shown.";

  return (
    <>
      <Card className="border border-emerald-500/20">
        <View className="flex-row items-start justify-between gap-3">
          <View className="w-10 h-10 rounded-xl bg-emerald-500/15 items-center justify-center"><Wallet size={20} color={EMERALD} /></View>
          <View className="flex-1">
            <Text className="text-white font-semibold text-base">Cash runway range</Text>
            <Text className="text-slate-400 text-xs mt-1 leading-[18px]">{forecastLine}</Text>
          </View>
          <Pressable onPress={() => setShowResetModal(true)} accessibilityRole="button" accessibilityLabel="Update cash balance" className="w-11 h-11 items-center justify-center rounded-lg bg-slate-700/50"><Pencil size={18} color={EMERALD} /></Pressable>
        </View>
        <View className="mt-3 rounded-xl bg-slate-800/50 p-3 gap-1">
          <Text className="text-slate-300 text-xs">{isReady ? "Estimated current balance" : "Saved balance"} · GHS {formatCurrency(isReady ? forecast.startingBalance : balance ?? 0)}</Text>
          {isReady && !monthlyIncomeConfirmedNet && (
            <Text className="text-amber-300 text-xs">Net income is unconfirmed and excluded from the forecast.</Text>
          )}
          {isReady && forecast.nextPaydayDate && (
            <Text className="text-slate-300 text-xs">Next payday · {displayDate(forecast.nextPaydayDate)}{forecast.expectedIncome != null ? " · GHS " + formatCurrency(forecast.expectedIncome) : " · income excluded"}</Text>
          )}
          <Text className="text-slate-500 text-[11px] leading-4">Today&apos;s scheduled bills are excluded because payment status is unknown. The forecast assumes next payday income is not already in this balance. Future one-off costs and unrecorded spending are excluded.</Text>
        </View>
        <Pressable onPress={openCashFlowDetail} accessibilityRole="button" accessibilityLabel="Open cash flow details" className="mt-2 flex-row items-center justify-center gap-1 py-2">
          <Text className="text-emerald-400 text-xs font-semibold">See assumptions and details</Text><ChevronRight size={14} color="#34D399" />
        </Pressable>
      </Card>
      {isSetup && (
        <Pressable onPress={() => setShowSetupModal(true)} accessibilityRole="button" className="mt-2 mb-1 py-2 items-center"><Text className="text-emerald-400 text-xs font-semibold">Review balance and net monthly income</Text></Pressable>
      )}
      {showResetModal && <SalaryResetModal visible onClose={() => setShowResetModal(false)} currentMonthlyIncome={monthlyIncomeConfirmedNet ? monthlyIncome : null} currentBalance={isReady ? forecast.startingBalance : null} />}
      {showSetupModal && <CashFlowSetupModal visible onClose={() => setShowSetupModal(false)} prefillBalance={isReady ? forecast.startingBalance : null} prefillMonthlyIncome={monthlyIncomeConfirmedNet ? monthlyIncome : null} />}
    </>
  );
}
