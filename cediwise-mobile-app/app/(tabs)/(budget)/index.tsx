import { RefreshStatus } from "@/components/common/RefreshStatus";
import { useAutoSyncOnFocus } from "@/hooks/useAutoSyncOnFocus";
import { AddDebtModal } from "@/components/AddDebtModal";
import {
  BudgetLoadingSkeleton,
} from "@/components/BudgetLoading";
import { Card } from "@/components/Card";
import { DeficitResolutionModal } from "@/components/DeficitResolutionModal";
import { RolloverAllocationModal } from "@/components/RolloverAllocationModal";
import { AIChatFAB } from "@/components/features/ai/AIChatFAB";
import { BudgetExpensesCard } from "@/components/features/budget/BudgetExpensesCard";
import { PullRefreshControl } from "@/components/common/PullRefresh";
import { BudgetPullSyncHint } from "@/components/features/budget/BudgetPullSyncHint";
import { BudgetModals } from "@/components/features/budget/BudgetModals";
import { BudgetOverviewCard } from "@/components/features/budget/BudgetOverviewCard";
import { BudgetPersonalizationCard } from "@/components/features/budget/BudgetPersonalizationCard";
import { BudgetQuickActions } from "@/components/features/budget/BudgetQuickActions";
import type { StackItem } from "@/components/CardStack";
import { BudgetStack } from "@/components/features/budget/BudgetStack";
import { getReconcileBannerMessage } from "@/utils/budgetReconcileBanner";
import { formatAllocation } from "@/utils/reallocationEngine";
import { BudgetUnassignedNudge } from "@/components/features/budget/BudgetUnassignedNudge";
import { BudgetNwsAdjustSheet } from "@/components/features/budget/BudgetNwsAdjustSheet";
import { BudgetSurvivalSheet } from "@/components/features/budget/BudgetSurvivalSheet";
import { AssignRemainingSavingsPrompt } from "@/components/features/budget/AssignRemainingSavingsPrompt";
import { BudgetSetupCycleCard } from "@/components/features/budget/BudgetSetupCycleCard";
import { MoMoImportStatusCard } from "@/components/features/momo/MoMoImportStatusCard";

import { BudgetToolsCard } from "@/components/features/budget/BudgetToolsCard";
import { KeptMoneyCard } from "@/components/features/budget/KeptMoneyCard";
import { usePaymentEditor } from "@/components/features/budget/usePaymentEditor";
import { VariableIncomeCard } from "@/components/features/budget/VariableIncomeCard";
import { useVariableIncome } from "@/hooks/useVariableIncome";
import { useFinanceSuggestion } from "@/hooks/useFinanceSuggestion";
import { CashFlowWidget } from "@/components/features/budget/CashFlowWidget";
import { hasCompleteBudgetCycleHistory } from "@/utils/budgetAggregateUi";
import { StartNewCycleCard } from "@/components/features/budget/StartNewCycleCard";
import { useBudgetScreenState } from "@/components/features/budget/useBudgetScreenState";
import { useExpandedHeaderScroll } from "@/components/header/useExpandedHeaderScroll";
import { useMobileFeatureFlag } from "@/hooks/useMobileFeatureFlag";
import { isAutoApplySafeRules } from "@/utils/budgetEngine";
import { freeBudgetSummary } from "@/utils/budgetSummaryLine";
import { useTierContext } from "@/contexts/TierContext";
import { useTourContext } from "@/contexts/TourContext";
import { useAppToast } from "@/hooks/useAppToast";
import { useConnectivity } from "@/hooks/useConnectivity";
import { useRecurringExpenses } from "@/hooks/useRecurringExpenses";
import { useUnreadableData } from "@/hooks/useUnreadableData";
import { useAIChatFabTransitionStore } from "@/stores/aiChatFabTransitionStore";
import { useAIChatShellStore } from "@/stores/aiChatShellStore";
import { analytics } from "@/utils/analytics";
import type { OnboardingStatus } from "@/utils/onboardingState";
import { isPostVitalsAwaitingHomeTour } from "@/utils/tourSessionGuard";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { RefreshCw, Plus, Settings, WifiOff } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { TourZone } from "react-native-lumen";
import { useTourScrollRef } from "@/hooks/useTourScrollRef";
import { spendingMayRunOut } from "@/utils/cashFlowPrompt";
import Animated, {
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  DEFAULT_STANDARD_HEIGHT,
  ExpandedHeader,
} from "@/components/CediWiseHeader";
import { PULL_REFRESH_EMERALD } from "@/constants/pullToRefresh";
import { BUDGET_TOUR_READY_TIMEOUT_MS } from "@/constants/tourTokens";
import {
  getExpandedHeaderNativeScrollPaddingTop,
  getNativeExpandedHeaderSnapProps,
  getNativeHeaderScrollInsetAdjustmentBehavior,
  usesIOS26NativeHeader,
} from "@/utils/screenHeaderInsets";
import { computeNextCycleFromPrevious } from "@/utils/nextCycle";
import {
  filterEffectiveRecurringExpenses,
  toMonthlyEquivalentAmount,
} from "@/utils/recurringHelpers";
import type { HeaderButtonSpec } from "@/components/header/headerTypes";
import { NativeLargeTitleSubtitle } from "@/components/header/NativeTabStack";

function isOnboardingTourBlockingPullHint(params: {
  onboardingLoaded: boolean;
  setupCompleted: boolean;
  state1Status: OnboardingStatus | null;
  state2Status: OnboardingStatus | null;
  isTourActive: boolean;
}): boolean {
  if (!params.onboardingLoaded) return true;
  if (params.isTourActive) return true;
  const status = params.setupCompleted
    ? params.state2Status
    : params.state1Status;
  return status === "never_seen" || status === "in_progress";
}

const PULL_HINT_AFTER_TOUR_SCROLL_MS = 650;
const PULL_HINT_AFTER_TOUR_DELAY_MS = 400;

/**
 * iOS 26 collapses the large title only when the ScrollView is the screen's first native
 * view, as on Home, so no wrapper there; the ScrollView adjusts for the keyboard itself.
 */
function BudgetScrollContainer({ children }: { children: React.ReactNode }) {
  if (usesIOS26NativeHeader()) return <>{children}</>;
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={{ flex: 1 }}>
      {children}
    </KeyboardAvoidingView>
  );
}

export default function BudgetScreen() {
  const router = useRouter();
  const {
    user,
    personalization,
    budget,
    refreshing,
    onRefresh,
    silentRefresh,
    form,
    derived,
    ui,
    modals,
  } = useBudgetScreenState();
  const { enabled: cashFlowEnabled } = useMobileFeatureFlag("survive_the_month_cash_flow_v1", user?.id);
  const income = useVariableIncome(user?.id ?? null, budget.state, derived.activeCycle?.id ?? null);
  const payments = usePaymentEditor(income);
  const incomeVaries = income.current !== null;
  const subtitle = incomeVaries
    ? "Needs / Wants / Savings, from money you’ve received."
    : "Needs / Wants / Savings — payday-based.";
  const { hasUnreadableData } = useUnreadableData(user?.id);
  const budgetLoading = budget.isLoading;
  const budgetSyncing = budget.isSyncing;
  const budgetPendingCount = budget.pendingCount;
  const syncBudgetNow = budget.syncNow;
  const { canAccessBudget, canAccessAIChat } = useTierContext();
  const { recurringExpenses } = useRecurringExpenses();

  const nextCycleDate = useMemo(() => {
    const previewStart = ui.pendingRollover?.nextCycleStart;
    if (previewStart) {
      const [y, m, d] = previewStart.split("-").map((n) => parseInt(n, 10));
      return new Date(y, m - 1, d, 12, 0, 0, 0);
    }
    const ac = derived.activeCycle;
    if (!ac) return new Date();
    const durationDays =
      Math.round(
        (new Date(ac.endDate).getTime() - new Date(ac.startDate).getTime()) /
        86400000,
      ) + 1;
    const useMonths = durationDays > 14;
    return computeNextCycleFromPrevious(
      ac.startDate,
      ac.endDate,
      useMonths,
    ).start;
  }, [ui.pendingRollover?.nextCycleStart, derived.activeCycle]);

  const nextCycleRecurringSummary = useMemo(() => {
    const effective = filterEffectiveRecurringExpenses(
      recurringExpenses,
      nextCycleDate,
    );
    const items = effective
      .map((e) => ({
        name: e.name,
        monthlyAmount: toMonthlyEquivalentAmount(e.amount, e.frequency),
      }))
      .filter((x) => x.monthlyAmount > 0)
      .sort((a, b) => b.monthlyAmount - a.monthlyAmount);
    const totalMonthly = items.reduce((s, x) => s + x.monthlyAmount, 0);
    return { totalMonthly, items };
  }, [recurringExpenses, nextCycleDate]);

  const chatRemaining = useAIChatShellStore((s) => s.remainingChats);

  const insets = useSafeAreaInsets();
  const finance = useFinanceSuggestion("budget");
  const { scrollY, pullY, scrollHandler, expandedHeight, headerInsetTop } =
    useExpandedHeaderScroll({ nativeTabTitle: true });
  const [pullHintActive, setPullHintActive] = useState(false);
  const pullHintPlayedRef = useRef(false);
  const { showSuccess, showError, showInfo } = useAppToast();
  const params = useLocalSearchParams<{ tour?: string; fromVitals?: string }>();
  const {
    startActiveOnboardingIfEligible,
    onboardingLoaded,
    state1Status,
    state2Status,
    isTourActive,
  } = useTourContext();
  // Each tab keeps its own scroll view and hands it to the tour while focused.
  const { scrollRef, setScrollRef } = useTourScrollRef();
  const { isConnected } = useConnectivity();
  useAutoSyncOnFocus(() => {
    if (isConnected !== false) return silentRefresh();
  });
  // Reconnect: send pending budget writes as soon as the backend is reachable again.
  const prevConnectedRef = useRef<boolean | null>(null);
  useEffect(() => {
    const wasConnected = prevConnectedRef.current;
    prevConnectedRef.current = isConnected;
    if (wasConnected !== true && isConnected === true && budget.pendingCount > 0) {
      void budget.syncNow();
    }
  }, [isConnected, budget.pendingCount, budget.syncNow]);
  const fromVitals = params.fromVitals === "1";
  const [initialSyncAttempted, setInitialSyncAttempted] = useState(false);
  const initialSyncRanRef = useRef(false);
  const firstViewLoggedCycleIdRef = useRef<string | null>(null);
  const budgetTourTriggeredRef = useRef(false);
  const priorOnboardingStatusRef = useRef<OnboardingStatus | null>(null);
  const pullHintAfterTourTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const [showAssignRemaining, setShowAssignRemaining] = useState(false);

  const showPostVitalsSkeleton =
    fromVitals &&
    (budget.isLoading ||
      (budget.pendingCount > 0 && !initialSyncAttempted));

  const onboardingTourBlockingPullHint = isOnboardingTourBlockingPullHint({
    onboardingLoaded,
    setupCompleted: personalization.setupCompleted,
    state1Status,
    state2Status,
    isTourActive,
  });

  const schedulePullSyncHint = useCallback(
    (delayMs: number) => {
      if (pullHintAfterTourTimerRef.current) {
        clearTimeout(pullHintAfterTourTimerRef.current);
      }
      pullHintAfterTourTimerRef.current = setTimeout(() => {
        pullHintAfterTourTimerRef.current = null;
        setPullHintActive(true);
      }, delayMs);
    },
    [],
  );

  useEffect(() => {
    if (
      !fromVitals ||
      budget.isLoading ||
      showPostVitalsSkeleton ||
      !derived.planValidation
    ) {
      return;
    }
    if (derived.planValidation.unassigned <= 0) return;
    const dismissed =
      budget.state?.prefs?.assignRemainingSavingsDismissedForCycleId ===
      derived.activeCycleId;
    if (!dismissed) {
      setShowAssignRemaining(true);
    }
  }, [
    budget.isLoading,
    budget.state?.prefs?.assignRemainingSavingsDismissedForCycleId,
    derived.activeCycleId,
    derived.planValidation,
    fromVitals,
    showPostVitalsSkeleton,
  ]);

  const showPullSyncHintAfterTour = useCallback(() => {
    if (budget.isLoading || showPostVitalsSkeleton) return;
    if (budget.isSyncing || refreshing) return;
    if (onboardingTourBlockingPullHint) return;
    const wantsHint =
      budget.pendingCount > 0 || !pullHintPlayedRef.current;
    if (!wantsHint) return;

    scrollRef.current?.scrollTo({ y: 0, animated: true });
    schedulePullSyncHint(
      PULL_HINT_AFTER_TOUR_SCROLL_MS + PULL_HINT_AFTER_TOUR_DELAY_MS,
    );
  }, [
    budget.isLoading,
    budget.isSyncing,
    budget.pendingCount,
    onboardingTourBlockingPullHint,
    refreshing,
    schedulePullSyncHint,
    showPostVitalsSkeleton,
    scrollRef,
  ]);

  // Offline, a sync attempt cannot succeed; show the queued state, not "Syncing…".
  const syncRunningOnline = budget.isSyncing && isConnected !== false;
  const retryCountdownOnline = budget.retryIn !== null && isConnected !== false;
  const isSyncingVisible =
    syncRunningOnline || refreshing || retryCountdownOnline;

  useEffect(() => {
    if (refreshing || isSyncingVisible) {
      setPullHintActive(false);
    }
  }, [refreshing, isSyncingVisible]);

  useFocusEffect(
    useCallback(() => {
      if (!user?.id || budget.isLoading || showPostVitalsSkeleton) return;
      if (budget.isSyncing || refreshing) return;
      if (onboardingTourBlockingPullHint) return;
      const wantsHint =
        budget.pendingCount > 0 || !pullHintPlayedRef.current;
      if (!wantsHint) return;

      const t = setTimeout(() => setPullHintActive(true), 1200);
      return () => clearTimeout(t);
    }, [
      user?.id,
      budget.isLoading,
      showPostVitalsSkeleton,
      budget.isSyncing,
      refreshing,
      budget.pendingCount,
      onboardingTourBlockingPullHint,
    ]),
  );

  useEffect(() => {
    if (!onboardingLoaded) return;

    const status = personalization.setupCompleted
      ? state2Status
      : state1Status;
    if (!status) return;

    const previous = priorOnboardingStatusRef.current;
    priorOnboardingStatusRef.current = status;

    if (
      previous === "in_progress" &&
      (status === "completed" || status === "dismissed")
    ) {
      showPullSyncHintAfterTour();
    }
  }, [
    onboardingLoaded,
    personalization.setupCompleted,
    showPullSyncHintAfterTour,
    state1Status,
    state2Status,
  ]);

  useEffect(
    () => () => {
      if (pullHintAfterTourTimerRef.current) {
        clearTimeout(pullHintAfterTourTimerRef.current);
      }
    },
    [],
  );

  const hasCategories = derived.cycleCategories.length > 0;

  /** Tour zones (budget-overview, budget-actions) exist only when content is shown. */
  const tourZonesReady =
    !!user &&
    !budget.isLoading &&
    !showPostVitalsSkeleton;

  useFocusEffect(
    useCallback(() => {
      if (!user?.id || !onboardingLoaded || budget.isLoading || budgetTourTriggeredRef.current) {
        return;
      }
      if (isPostVitalsAwaitingHomeTour(user.id)) {
        return;
      }

      const state1BudgetStepKey =
        !personalization.isLoading && !personalization.hasProfile
          ? "state1-budget-personalization"
          : "state1-budget-payday";

      if (!tourZonesReady) {
        const timeoutId = setTimeout(() => {
          budgetTourTriggeredRef.current = false;
        }, BUDGET_TOUR_READY_TIMEOUT_MS);
        return () => clearTimeout(timeoutId);
      }

      budgetTourTriggeredRef.current = true;
      void startActiveOnboardingIfEligible("budget", { state1BudgetStepKey });
    }, [
      budget.isLoading,
      onboardingLoaded,
      personalization.hasProfile,
      personalization.isLoading,
      tourZonesReady,
      user?.id,
      startActiveOnboardingIfEligible,
    ]),
  );

  useEffect(() => {
    if (!tourZonesReady) {
      budgetTourTriggeredRef.current = false;
    }
  }, [tourZonesReady]);

  useEffect(() => {
    if (!fromVitals || initialSyncRanRef.current || !user?.id) return;
    if (budget.isLoading) return;
    initialSyncRanRef.current = true;
    if (budget.pendingCount === 0) {
      setInitialSyncAttempted(true);
      return;
    }
    budget
      .syncNow()
      .catch(() => { })
      .finally(() => setInitialSyncAttempted(true));
  }, [fromVitals, user?.id, budget.isLoading, budget.pendingCount, budget.syncNow, budget]);

  // Drain pending queue when returning to the budget tab (e.g. after offline edits).
  useFocusEffect(
    useCallback(() => {
      if (!user?.id || budgetLoading || budgetSyncing) return;
      if (budgetPendingCount === 0) return;
      void syncBudgetNow();
    }, [
      user?.id,
      budgetLoading,
      budgetSyncing,
      budgetPendingCount,
      syncBudgetNow,
    ]),
  );

  // Fire BudgetFirstViewShown once per cycle when overview is actually visible
  useEffect(() => {
    if (
      !user?.id ||
      !derived.activeCycle ||
      !budget.totals ||
      budget.isLoading ||
      showPostVitalsSkeleton
    ) {
      return;
    }
    const cycleId = derived.activeCycle.id;
    if (firstViewLoggedCycleIdRef.current === cycleId) return;
    firstViewLoggedCycleIdRef.current = cycleId;
    analytics.budgetFirstViewShown({
      userId: user.id,
      cycleId,
    });
  }, [
    user?.id,
    derived.activeCycle,
    budget.totals,
    budget.isLoading,
    showPostVitalsSkeleton,
  ]);

  const budgetNativeActions: HeaderButtonSpec[] = [
    ...(user ? [{
      id: "queue",
      accessibilityLabel: hasUnreadableData
        ? "Some changes couldn't be read. Open sync queue"
        : `Sync queue, ${budget.pendingCount} pending`,
      systemImage: hasUnreadableData
        ? "exclamationmark.triangle" as const
        : "arrow.triangle.2.circlepath" as const,
      badge: budget.pendingCount > 0 ? budget.pendingCount : undefined,
      onPress: () => router.push("/queue"),
    }] : []),
    ...(user ? [{
      id: "settings",
      accessibilityLabel: "Budget settings",
      systemImage: "gearshape" as const,
      onPress: () => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
        router.push("/budget/settings");
      },
    }] : []),
  ];

  const plan = derived.planValidation;
  const reconcileCard: StackItem | null = derived.showReconcileBanner && plan ? {
    id: "reconcile", title: "Your plan doesn’t add up", body: getReconcileBannerMessage(plan),
    primary: { label: "Fix it", onPress: () => router.push("/budget/categories") },
    secondary: { label: "Not now", onPress: () => void modals.handleDismissReconcileBanner() },
  } : null;
  const split = !derived.cycleHasEnded && derived.activeCycleId && derived.hasIncomeSources ? derived.reallocationSuggestion : null;
  const reallocationCard: StackItem | null = split?.shouldReallocate && split.changes ? {
    id: "reallocation", title: "Try a different split", body: split.reason ?? "Your spending no longer matches your split.",
    note: `Needs / Wants / Savings would be ${formatAllocation(split.changes.needsPct, split.changes.wantsPct, split.changes.savingsPct)}.`,
    primary: { label: "Use this split", onPress: () => void applySplit() },
  } : null;
  const applySplit = async () => {
    if (!split?.changes || !derived.activeCycleId) return;
    const nextState = await budget.updateCycleAllocation(derived.activeCycleId, split.changes, { reallocationReason: split.reason });
    await budget.recalculateBudget(nextState ?? undefined);
    await budget.reload();
  };

  return (
    <View
      collapsable={false}
      style={{ flex: 1, backgroundColor: "black" }}
      className="flex-1 bg-background">
      <ExpandedHeader
        scrollY={scrollY}
        title="Budget"
        nativeTabTitle
        subtitle={subtitle}
        nativeActions={usesIOS26NativeHeader() ? budgetNativeActions : undefined}
        actions={[
          isConnected === false && (
            <View
              key="offline"
              className="mr-1 px-2 py-1 rounded-full bg-rose-500/15 border border-rose-500/30 flex-row items-center gap-1">
              <WifiOff size={12} color="#FCA5A5" />
              <Text className="text-red-300 font-medium text-[10px]">Offline</Text>
            </View>
          ),
          !!user && (
            <Pressable
              key="queue"
              accessibilityRole="button"
              accessibilityLabel={hasUnreadableData
                ? "Some changes couldn't be read. Open sync queue"
                : `Sync queue, ${budget.pendingCount} pending`}
              onPress={() => router.push("/queue")}
              className="w-9 h-9 rounded-full justify-center items-center bg-slate-500/10 border border-slate-400/20 active:bg-slate-500/20">
              <RefreshCw size={18} color={hasUnreadableData ? "#FCD34D" : budget.pendingCount > 0 ? "#FCA5A5" : "#94A3B8"} />
            </Pressable>
          ),
          !!user && (
            <Pressable
              key="settings"
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
                  () => { },
                );
                router.push("/budget/settings");
              }}
              className="w-9 h-9 rounded-full justify-center items-center bg-slate-500/10 border border-slate-400/20 active:bg-slate-500/20">
              <Settings size={18} color="#94A3B8" />
            </Pressable>
          ),
        ].filter(Boolean)}
      />

      <RefreshStatus refreshing={refreshing} />
      <BudgetScrollContainer>
        <Animated.ScrollView
          ref={setScrollRef}
          automaticallyAdjustKeyboardInsets={usesIOS26NativeHeader()}
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          snapToOffsets={
            usesIOS26NativeHeader()
              ? undefined
              : [0, expandedHeight - DEFAULT_STANDARD_HEIGHT]
          }
          snapToEnd={false}
          decelerationRate="fast"
          {...getNativeExpandedHeaderSnapProps(expandedHeight)}
          className="flex-1"
          contentContainerStyle={{
            paddingTop: usesIOS26NativeHeader() ? 12 : getExpandedHeaderNativeScrollPaddingTop(headerInsetTop, {
              expandedHeight,
              contentGap: 12,
            }),
            paddingBottom: insets.bottom + 100,
            paddingHorizontal: 20,
          }}
          contentInsetAdjustmentBehavior={usesIOS26NativeHeader() ? "automatic" : getNativeHeaderScrollInsetAdjustmentBehavior()}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <PullRefreshControl
              pullY={pullY}
              scrollY={scrollY}
              refreshing={refreshing}
              onRefresh={() => {
                if (isConnected === false) {
                  showInfo("Can't sync offline", "Your changes stay queued and sync when you're back online.");
                  return;
                }
                pullHintPlayedRef.current = true;
                setPullHintActive(false);
                onRefresh()
                  .then(() => {
                    showSuccess(
                      "Sync successful",
                      "Your budget has been synced successfully",
                    );
                  })
                  .catch(() => {
                    showError("Error", "Failed to sync budget");
                  });
              }}
              progressViewOffset={Platform.OS === "android" ? 60 : undefined}
            />
          }>
          <BudgetPullSyncHint
            active={
              pullHintActive &&
              !isSyncingVisible &&
              !refreshing &&
              !onboardingTourBlockingPullHint
            }
            pullY={pullY}
            onFinished={() => {
              setPullHintActive(false);
              if (budget.pendingCount === 0) {
                pullHintPlayedRef.current = true;
              }
            }}
          />
          <NativeLargeTitleSubtitle text={subtitle} />
          <View className="gap-4">
            {/* Onboarding: Personalize first (new users who haven't done vitals) */}
            {!!user &&
              !personalization.isLoading &&
              !personalization.setupCompleted &&
              !personalization.hasProfile &&
              !derived.activeCycle ? (
              <TourZone
                stepKey="state1-budget-personalization"
                name="Set up your budget foundation"
                description="Finish personalization here so CediWise can build a budget that matches your real payday and spending pattern."
                shape="rounded-rect"
                borderRadius={35}
                style={{ width: "100%" }}>
                <View collapsable={false}>
                  <BudgetPersonalizationCard
                    userId={user?.id}
                    showCta
                    showSummary={false}
                    vitalsSummary={null}
                  />
                </View>
              </TourZone>
            ) : (
              <View collapsable={false}>
                <BudgetPersonalizationCard
                  userId={user?.id}
                  showCta={false}
                  showSummary={false}
                  vitalsSummary={null}
                />
              </View>
            )}

            {/* Survive the Month: an estimate of spending room until payday. It needs an active budget cycle to mean anything, so it stays hidden without one. */}
            {cashFlowEnabled && !incomeVaries && !!user && !budget.isLoading && !!derived.activeCycleId && (
              <CashFlowWidget
                visible
                canAccessBudget={canAccessBudget}
                paydayDay={budget.state?.prefs?.paydayDay ?? null}
                atRisk={spendingMayRunOut({
                  needsLimit: budget.totals?.needsLimit ?? 0,
                  wantsLimit: budget.totals?.wantsLimit ?? 0,
                  transactions: (budget.state?.transactions ?? []).filter((t) => t.cycleId === derived.activeCycleId),
                  cycleStartDate: derived.activeCycle?.startDate,
                  cycleEndDate: derived.activeCycle?.endDate,
                })}
                cycleTransactions={
                  derived.activeCycleId
                    ? (budget.state?.transactions ?? []).filter(
                      (t) => t.cycleId === derived.activeCycleId
                    )
                    : []
                }
                cycleStartDate={derived.activeCycle?.startDate ?? null}
                historyComplete={hasCompleteBudgetCycleHistory(
                  budget.historyCoverage,
                  derived.activeCycleId,
                  derived.activeCycle?.startDate,
                  budget.pendingCount,
                  budget.state?.transactions ?? [],
                  budget.state?.historyConfirmedIds ?? [],
                )}
                onUpgradePress={() => router.push("/upgrade")}
              />
            )}

            <VariableIncomeCard income={income} onAdd={payments.add} />
            <KeptMoneyCard cycles={budget.state?.cycles ?? []} activeCycle={derived.activeCycle} months={income.months} />

            {/* Alert zone */}
            {user ? <BudgetStack paid={canAccessBudget} finance={finance} plan={[reconcileCard, reallocationCard]} /> : null}
            <StartNewCycleCard
              visible={
                !!user &&
                derived.cycleIsSet &&
                derived.cycleHasEnded &&
                derived.hasIncomeSources
              }
              startDate={derived.activeCycle?.startDate ?? ""}
              endDate={derived.activeCycle?.endDate ?? ""}
              onStartNewCycle={modals.handleStartNewCycle}
              recurringMonthlyTotal={nextCycleRecurringSummary.totalMonthly}
              recurringCount={nextCycleRecurringSummary.items.length}
            />


            {!user ? (
              <Card>
                <Text className="text-white text-lg font-semibold">
                  Sign in to use Budget
                </Text>
                <Text className="text-muted-foreground text-sm mt-2">
                  Budget data is tied to your account for syncing.
                </Text>
              </Card>
            ) : (budget.isLoading && !budget.state) || showPostVitalsSkeleton ? (
              <BudgetLoadingSkeleton />
            ) : (
              <>
                {!budget.state?.prefs?.paydayDay ? (
                  <TourZone
                    stepKey="state1-budget-payday"
                    name="Set your payday"
                    description="Set your payday here so your budget cycle lines up with the way money actually comes in."
                    shape="rounded-rect"
                    borderRadius={35}
                    style={{ width: "100%" }}>
                    <View collapsable={false}>
                      <BudgetSetupCycleCard
                        salary={form.incomeAmount}
                        onSalaryChange={form.handleSalaryChange}
                        salaryError={form.salaryError}
                        applyDeductions={form.applyDeductions}
                        onApplyDeductionsChange={form.setApplyDeductions}
                        paydayDay={form.paydayDay}
                        cycleDayError={form.cycleDayError}
                        onPaydayChange={form.handlePaydayChange}
                        onCreateBudget={async () => {
                          const day = Math.max(
                            1,
                            Math.min(31, parseInt(form.paydayDay || "25", 10)),
                          );
                          const salary = parseFloat(form.incomeAmount.replace(/,/g, ""));
                          if (isNaN(salary) || salary <= 0) return;

                          // 1. Add income source first
                          await budget.addIncomeSource({
                            name: "Primary Salary",
                            type: "primary",
                            amount: salary,
                            applyDeductions: form.applyDeductions,
                          });

                          // 2. Setup budget structure
                          await budget.setupBudget({
                            paydayDay: day,
                            seedCategories: true, // Seed default categories now since we have income!
                          });
                        }}
                      />
                    </View>
                  </TourZone>
                ) : null}

                {derived.cycleIsSet && !hasCategories ? (
                  <Card>
                    <Text className="text-white text-lg font-semibold">
                      Add categories
                    </Text>
                    <Text className="text-muted-foreground text-sm mt-1">
                      Your cycle is ready. Add categories explicitly to start tracking spending.
                    </Text>
                    <Pressable
                      onPress={() => router.push("/budget/categories")}
                      className="mt-3 flex-row items-center justify-center gap-2 py-3 rounded-xl bg-emerald-500 border border-emerald-400/50 active:bg-emerald-600">
                      <Plus size={16} color="#020617" />
                      <Text className="text-black font-semibold">Add categories</Text>
                    </Pressable>
                  </Card>
                ) : null}

                {derived.showUnassignedNudge && derived.planValidation ? (
                  <BudgetUnassignedNudge
                    unassigned={derived.planValidation.unassigned}
                    takeHome={derived.planValidation.takeHome}
                    onAssignToSavings={modals.handleAssignUnassignedToSavings}
                    onDismiss={modals.handleDismissUnassignedNudge}
                  />
                ) : null}

                <TourZone
                  stepKey="state2-budget-overview"
                  name="Your budget overview"
                  description="This overview shows how your money is allocated so you can quickly see whether your plan is on track."
                  shape="rounded-rect"
                  borderRadius={16}
                  style={{ width: "100%" }}>
                  <View collapsable={false}>
                    <BudgetOverviewCard
                      visible={
                        derived.cycleIsSet &&
                        !!budget.totals
                      }
                      cycle={derived.activeCycle}
                      totals={budget.totals}
                      healthScore={ui.budgetHealthScore?.score ?? null}
                      healthSummary={ui.budgetHealthScore?.summary}
                      canAccessBudget={canAccessBudget}
                      savesLeftover={!incomeVaries && isAutoApplySafeRules(budget.state?.prefs?.budgetEngineMode)}
                      categorySummary={canAccessBudget ? ui.budgetSummary : freeBudgetSummary(ui.budgetSummary, ui.budgetHealthScore)}
                      onOpenAIChat={(initialMessage) => {
                        analytics.aiSummaryTapped({ source: "overview" });
                        useAIChatFabTransitionStore.getState().markOpenedFromNonFab();
                        router.navigate({
                          pathname: "/budget/ai-chat",
                          params: { initialMessage },
                        });
                      }}
                    />
                  </View>
                </TourZone>

                <TourZone
                  stepKey="state2-budget-tools"
                  name="Organize your categories"
                  description="Quickly manage your categories, income sources, and insights from here to keep your budget healthy."
                  shape="rounded-rect"
                  borderRadius={12}
                  style={{ width: "100%" }}>
                  <View collapsable={false}>
                    <BudgetQuickActions
                      visible={derived.cycleIsSet}
                      onLogExpense={() => modals.setShowTxModal(true)}
                      disabledLogExpense={!derived.activeCycleId}
                    />
                  </View>
                </TourZone>

                <MoMoImportStatusCard
                  userId={user?.id}
                  variant="budget"
                  transactions={budget.state?.transactions}
                  activeCycleId={derived.activeCycleId}
                />

                <TourZone
                  stepKey="state2-budget-expenses"
                  name="Track your spending"
                  description="Record and review expenses here so your budget reflects what is really happening month to month."
                  shape="rounded-rect"
                  borderRadius={16}
                  style={{ width: "100%" }}>
                  <View collapsable={false}>
                    <BudgetExpensesCard
                      visible={derived.cycleIsSet}
                      activeCycleId={derived.activeCycleId}
                      transactions={derived.cycleTransactions}
                      categories={derived.cycleCategories.map((c) => ({
                        id: c.id,
                        name: c.name,
                      }))}
                      onLogExpense={() => {
                        if (!derived.activeCycleId || derived.cycleHasEnded) {
                          showError(
                            "Start a new cycle",
                            "Set up or start a new cycle to add expenses.",
                          );
                          return;
                        }
                        modals.setShowTxModal(true);
                      }}
                      onSeeAllPress={() => router.push("/expenses")}
                      previewCount={3}
                    />
                  </View>
                </TourZone>

                <BudgetToolsCard visible={!!user && derived.cycleIsSet} />

              </>
            )}
          </View>
        </Animated.ScrollView>

        {user && canAccessAIChat ? (
          <AIChatFAB
            remaining={chatRemaining}
            disabled={false}
          />
        ) : null}
      </BudgetScrollContainer>

      {payments.sheets}
      <BudgetModals
        showAddCustomCategoryModal={modals.showAddCustomCategoryModal}
        setShowAddCustomCategoryModal={modals.setShowAddCustomCategoryModal}
        onAddCategory={modals.handleAddCategory}
        showTxModal={modals.showTxModal}
        setShowTxModal={modals.setShowTxModal}
        cycleCategories={derived.cycleCategories}
        needsOverLimitFor={derived.needsOverLimitFor}
        onAddTransaction={async (params) => {
          await budget.addTransaction(params);
        }}
        onSubmitBatch={async () => {
          const result = await budget.submitBatchTransactions();
          if (result.success && result.count > 0) {
            showSuccess(
              "Expenses logged",
              `${result.count} expense${result.count === 1 ? "" : "s"} logged`,
            );
          } else if (!result.success && result.count > 0) {
            showError(
              "Partial save",
              `${result.count} expense${result.count === 1 ? "" : "s"} queued; fix remaining drafts or try again.`,
            );
          }
          return result;
        }}
        onReloadBudget={async () => {
          await budget.reload();
        }}
        pendingConfirm={modals.pendingConfirm}
        setPendingConfirm={modals.setPendingConfirm}
        showNeedsOverModal={modals.showNeedsOverModal}
        setShowNeedsOverModal={modals.setShowNeedsOverModal}
        showResetConfirm={modals.showResetConfirm}
        setShowResetConfirm={modals.setShowResetConfirm}
        onResetBudget={async () => {
          modals.setShowResetConfirm(false);
          await budget.resetBudget();
          await budget.reload();
        }}
        categoryToDelete={modals.categoryToDelete}
        setCategoryToDelete={modals.setCategoryToDelete}
        showDeleteCategoryConfirm={modals.showDeleteCategoryConfirm}
        setShowDeleteCategoryConfirm={modals.setShowDeleteCategoryConfirm}
        onDeleteCategory={async (id) => {
          await budget.deleteCategory(id);
          await budget.reload();
        }}
        incomeToDelete={modals.incomeToDelete}
        setIncomeToDelete={modals.setIncomeToDelete}
        showDeleteIncomeConfirm={modals.showDeleteIncomeConfirm}
        setShowDeleteIncomeConfirm={modals.setShowDeleteIncomeConfirm}
        onDeleteIncomeSource={async (id) => {
          const result = await budget.deleteIncomeSource(id);
          await budget.reload();
          if (result?.syncError) {
            showError("Sync failed", result.syncError);
          }
        }}
        incomeToEdit={modals.incomeToEdit}
        setIncomeToEdit={modals.setIncomeToEdit}
        showEditIncomeModal={modals.showEditIncomeModal}
        setShowEditIncomeModal={modals.setShowEditIncomeModal}
        onUpdateIncomeSource={async (id, next) => {
          if (!modals.incomeToEdit) return;
          const result = await budget.updateIncomeSource(id, {
            name: next.name ?? modals.incomeToEdit.name,
            type: next.type ?? modals.incomeToEdit.type,
            amount: next.amount ?? modals.incomeToEdit.amount,
            applyDeductions:
              next.applyDeductions ?? modals.incomeToEdit.applyDeductions,
          });
          await budget.reload();
          if (result?.syncError) {
            showSuccess("Income updated", "Saved locally; sync failed. It will retry.");
            showError("Sync failed", result.syncError);
          } else {
            showSuccess("Income updated", "Your income source has been updated.");
          }
        }}
        editingLimit={modals.editingLimit}
        setEditingLimit={modals.setEditingLimit}
        showEditLimitModal={modals.showEditLimitModal}
        setShowEditLimitModal={modals.setShowEditLimitModal}
        onUpdateCategoryLimit={modals.handleUpdateCategoryLimit}
        spendingInsights={ui.spendingInsights}
        allocationExceededResult={modals.allocationExceededResult}
        showAllocationExceededModal={modals.showAllocationExceededModal}
        setShowAllocationExceededModal={modals.setShowAllocationExceededModal}
        onConfirmAllocationExceeded={modals.onConfirmAllocationExceeded}
        onCloseAllocationExceeded={modals.handleCloseAllocationExceeded}
        showFlexibleOverNetAck={modals.showFlexibleOverNetAck}
        onTrimCategories={modals.handleTrimFromAllocationModal}
        onAdjustSplit={modals.handleOpenNwsAdjust}
        showEditCycleModal={modals.showEditCycleModal}
        setShowEditCycleModal={modals.setShowEditCycleModal}
        activeCyclePaydayDay={derived.activeCycle?.paydayDay ?? 1}
        incomeVaries={derived.activeCycle?.incomeMode === "variable"}
        onUpdateCycleDay={async (nextDay) => {
          await budget.updateCycleDay(nextDay);
          await budget.reload();
        }}
      />

      <DeficitResolutionModal
        visible={modals.showDeficitModal}
        deficitAmount={modals.pendingDeficit?.deficitAmount ?? 0}
        cycleLabel={modals.pendingDeficit?.cycleLabel ?? ""}
        onClose={modals.handleCloseDeficitModal}
        onResolve={modals.handleDeficitResolve}
      />

      <AddDebtModal
        visible={modals.showAddDebtFromDeficitModal}
        onClose={modals.handleCloseAddDebtFromDeficit}
        onSubmit={modals.handleAddDebtFromDeficitSubmit}
        initialValues={
          modals.pendingAddDebtFromDeficit
            ? {
              name: `Cycle overrun – ${modals.pendingAddDebtFromDeficit.cycleLabel}`,
              totalAmount: modals.pendingAddDebtFromDeficit.deficitAmount,
              remainingAmount: modals.pendingAddDebtFromDeficit.deficitAmount,
              monthlyPayment: modals.pendingAddDebtFromDeficit.deficitAmount,
            }
            : null
        }
        sourceCycleId={modals.pendingAddDebtFromDeficit?.cycleId ?? null}
      />

      <RolloverAllocationModal
        visible={!!ui.pendingRollover}
        totalAmount={
          ui.pendingRollover
            ? ui.pendingRollover.rollover.needs +
            ui.pendingRollover.rollover.wants +
            ui.pendingRollover.rollover.savings
            : 0
        }
        destinations={ui.pendingRollover?.savingsCategories ?? []}
        nextCycleStart={ui.pendingRollover?.nextCycleStart ?? ""}
        nextCycleEnd={ui.pendingRollover?.nextCycleEnd ?? ""}
        durationDays={ui.pendingRollover?.durationDays ?? 30}
        durationUnit={ui.pendingRollover?.durationUnit ?? "months"}
        durationMonths={ui.pendingRollover?.durationMonths ?? 1}
        paydayDay={ui.pendingRollover?.paydayDay ?? 1}
        nextCycleRecurring={
          nextCycleRecurringSummary.totalMonthly > 0 &&
            nextCycleRecurringSummary.items.length > 0
            ? nextCycleRecurringSummary
            : null
        }
        onClose={() => ui.setPendingRollover(null)}
        onConfirm={modals.handleRolloverConfirm}
      />

      <AssignRemainingSavingsPrompt
        visible={showAssignRemaining}
        unassigned={derived.planValidation?.unassigned ?? 0}
        onAssign={async () => {
          await modals.handleAssignUnassignedToSavings();
          await modals.handleDismissAssignRemaining();
          setShowAssignRemaining(false);
        }}
        onSkip={async () => {
          await modals.handleDismissAssignRemaining();
          setShowAssignRemaining(false);
        }}
      />

      <BudgetNwsAdjustSheet
        visible={modals.showNwsAdjustSheet}
        preview={derived.nwsAdjustPreview}
        onClose={() => modals.setShowNwsAdjustSheet(false)}
        onApply={modals.handleApplyNwsAdjust}
      />

      <BudgetSurvivalSheet
        visible={modals.showSurvivalSheet}
        validation={derived.planValidation}
        onReviewIncome={() => {
          modals.setShowSurvivalSheet(false);
          router.push("/budget/income");
        }}
        onReduceFixed={() => {
          modals.setShowSurvivalSheet(false);
          router.push("/budget/categories");
        }}
        onClose={() => {}}
      />

    </View>
  );
}
