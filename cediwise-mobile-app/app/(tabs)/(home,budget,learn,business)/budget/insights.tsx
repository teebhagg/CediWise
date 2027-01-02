import type { HeaderButtonSpec } from "@/components/header/headerTypes";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { FeatureIntroButton } from "@/components/features/guides/FeatureIntroButton";
import { FeatureIntroSheet } from "@/components/features/guides/FeatureIntroSheet";
import { FEATURE_INTROS } from "@/constants/featureIntros";
import { useFeatureIntro } from "@/hooks/useFeatureIntro";
import { AndroidNativeHeaderButton } from "@/components/header/AndroidNativeHeaderButton";
import { IOSHeaderButton } from "@/components/header/IOSHeaderButton";
import { BackButton } from '@/components/BackButton';
import {
  DEFAULT_STANDARD_HEIGHT,
  StandardHeader,
} from '@/components/CediWiseHeader';
import { BudgetModals } from '@/components/features/budget/BudgetModals';
import { useBudgetScreenState } from '@/components/features/budget/useBudgetScreenState';
import { CategoryBreakdownRow } from '@/components/features/budget/insights/CategoryBreakdownRow';
import { InsightsRangeSelector } from '@/components/features/budget/insights/InsightsRangeSelector';
import {
  buildRecurringCommitmentInsights,
  type InsightsRangeData,
  type InsightsRangeKey,
  type RecurringCommitmentInsight,
} from '@/components/features/budget/insights/insightsData';
import { BudgetAggregateRequestError, readBudgetInsights } from '@/utils/budgetAggregateApi';
import { hasCompleteBudgetCycleHistory, mapBudgetInsightsToRangeData } from '@/utils/budgetAggregateUi';
import {
  buildSpendingInsightsChartSummary,
  getSpendingInsightsStatusCopy,
  resolveSpendingInsightsPresentation,
  type InsightsAggregateSnapshot,
  type InsightsRequestStatus,
} from '@/utils/spendingInsightsPresentation';
import { SpendingInsightsChart } from '@/components/features/budget/insights/SpendingInsightsCharts';
import { useAuth } from '@/hooks/useAuth';
import { formatCurrency } from '@/utils/formatCurrency';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Receipt } from 'lucide-react-native';
import { Platform, Text, View } from 'react-native';
import { FinanceHeaderStrip, FINANCE_STRIP_HEIGHT } from "@/components/features/finance/FinanceHeaderStrip";
import { useFinanceSuggestion } from "@/hooks/useFinanceSuggestion";
import { useMobileFeatureFlag } from '@/hooks/useMobileFeatureFlag';
import { Pressable } from "@/components/PlatformPressable";
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { useExpandedHeaderScroll } from "@/components/header/useExpandedHeaderScroll";
import { useTierContext } from '@/contexts/TierContext';
import { AIInsightsCollapsible } from "@/components/features/ai/AIInsightsCollapsible";
import { useAIBudgetAnalysis } from "@/hooks/useAIBudgetAnalysis";
import { useAIChatFabTransitionStore } from "@/stores/aiChatFabTransitionStore";
import {
  getNativeExpandedHeaderSnapProps,
  getNativeHeaderScrollInsetAdjustmentBehavior,
  usesIOS26NativeHeader,
} from '@/utils/screenHeaderInsets';
import { Card } from "@/components/Card";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";

export default function BudgetInsightsScreen() {
  const budgetInsights = useFeatureIntro("budget-insights", useAuth().user?.id);
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { user } = useAuth();
  const { enabled: cashFlowEnabled } = useMobileFeatureFlag('survive_the_month_cash_flow_v1', user?.id);
  const insets = useSafeAreaInsets();
  const finance = useFinanceSuggestion("budget");
  const { canAccessBudget } = useTierContext();
  const { derived, budget, modals, ui, router } = useBudgetScreenState();
  const aiHistoryComplete = hasCompleteBudgetCycleHistory(
    budget.historyCoverage,
    derived.activeCycleId,
    derived.activeCycle?.startDate,
    budget.pendingCount,
    budget.state?.transactions ?? [],
    budget.state?.historyConfirmedIds ?? [],
  );

  // The analysis is a paid request, so it waits until the user opens it.
  const [aiOpen, setAiOpen] = useState(false);
  const aiAnalysis = useAIBudgetAnalysis({
    userId: user?.id,
    activeCycleId: derived.activeCycleId,
    budgetState: budget.state,
    enabled: aiOpen && canAccessBudget && !!user?.id && aiHistoryComplete,
  });

  const { scrollY, scrollHandler, expandedHeight, headerInsetTop } = useExpandedHeaderScroll();

  const [chartType, setChartType] = useState<'bar' | 'line' | 'donut'>('bar');
  const [range, setRange] = useState<InsightsRangeKey>('6M');
  const [serverInsights, setServerInsights] = useState<InsightsAggregateSnapshot | null>(null);
  const [insightsRequest, setInsightsRequest] = useState<{
    ownerId: string;
    range: InsightsRangeKey;
    revision: string;
    status: InsightsRequestStatus;
  } | null>(null);
  const historyRevision = budget.historyCoverage?.revision;
  const historyCoverageState = budget.historyCoverage?.state;

  const flashListRef = useRef<FlashListRef<any>>(null);

  useEffect(() => {
    flashListRef.current?.scrollToOffset({
      offset: 0,
      animated: true,
    });
  }, [range, chartType]);

  useEffect(() => {
    const revision = historyRevision;
    const ownerId = user?.id;
    if (!ownerId || budget.pendingCount > 0 || !revision || historyCoverageState === 'stale' || historyCoverageState === 'unverified') {
      return;
    }

    let cancelled = false;
    readBudgetInsights({ range, expectedRevision: revision, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })
      .then((result) => {
        if (!cancelled && user?.id === ownerId && result.revision === revision) {
          setServerInsights({ ownerId, range, revision, value: result, checkedAt: new Date().toISOString() });
          setInsightsRequest({ ownerId, range, revision, status: 'exact' });
        } else if (!cancelled) {
          setInsightsRequest({ ownerId, range, revision, status: 'stale' });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setInsightsRequest({
            ownerId,
            range,
            revision,
            status: error instanceof BudgetAggregateRequestError && error.kind === 'stale'
              ? 'stale'
              : 'unavailable',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [budget.pendingCount, historyCoverageState, historyRevision, range, user?.id]);

  const hasAcceptedCurrentInsights = Boolean(
    serverInsights && user?.id && historyRevision &&
    serverInsights.ownerId === user.id &&
    serverInsights.range === range &&
    serverInsights.revision === historyRevision,
  );
  const hasCurrentInsightsRequest = Boolean(
    insightsRequest && user?.id && historyRevision &&
    insightsRequest.ownerId === user.id &&
    insightsRequest.range === range &&
    insightsRequest.revision === historyRevision,
  );

  const presentation = resolveSpendingInsightsPresentation({
    ownerId: user?.id ?? null,
    range,
    coverage: budget.historyCoverage ?? null,
    pendingCount: budget.pendingCount,
    hasAcceptedSnapshot: hasAcceptedCurrentInsights,
    requestStatus: hasCurrentInsightsRequest ? insightsRequest!.status : 'loading',
    aggregate: serverInsights,
  });
  const hasExactInsights = presentation.status === 'exact';
  const exactInsightValue = presentation.status === 'exact' ? presentation.value : null;

  const insightsData: InsightsRangeData = (() => {
    const result = exactInsightValue;
    if (!result) return { series: { labels: [], values: [], maxValue: 0, avgValue: 0 }, totalSpent: 0, spentWindowSpanDays: 1, averageLabel: '', dateRangeLabel: '', categoryBreakdown: [] };
    return mapBudgetInsightsToRangeData(result, budget.state?.categories ?? []);
  })();

  const accessibleChartSummary = presentation.status === 'exact'
    ? buildSpendingInsightsChartSummary(presentation.value)
    : null;

  const recurringInsights = budget.totals && hasExactInsights
    ? buildRecurringCommitmentInsights({
        monthlyNetIncome: budget.totals.monthlyNetIncome,
        totalRecurringMonthly: budget.totals.totalRecurringMonthly,
        disposableIncome: budget.totals.disposableIncome,
        totalSpentInRange: insightsData.totalSpent,
        spentWindowSpanDays: insightsData.spentWindowSpanDays,
        incomeVaries: budget.totals.variableMonth !== null,
      })
    : [];

  const renderRecurringInsight = useCallback(
    ({ item: ins }: { item: RecurringCommitmentInsight }) => (
      <Card className={`${
          ins.variant === 'warning'
            ? 'border-amber-500/40 bg-amber-500/10'
            : ''
        }`}>
        <Text className="text-white font-semibold text-sm">{ins.title}</Text>
        <Text className="text-white/70 text-xs mt-2 leading-5">{ins.body}</Text>
      </Card>
    ),
    [],
  );

  const recurringInsightSeparator = useCallback(
    () => <View style={{ height: 12 }} />,
    [],
  );

  const renderCategoryBreakdownRow = useCallback(
    ({ item }: { item: (typeof insightsData.categoryBreakdown)[number] }) => (
      <View className="px-5 mt-3">
        <CategoryBreakdownRow item={item} />
      </View>
    ),
    [insightsData],
  );

  useEffect(() => {
    if (!canAccessBudget) {
      router.dismissTo("/(tabs)/(budget)");
    }
  }, [canAccessBudget, router]);

  const handleAskAI = useCallback((message: string) => {
    useAIChatFabTransitionStore.getState().markOpenedFromNonFab();
    router.navigate({
      pathname: "/budget/ai-chat",
      params: { draftMessage: message },
    } as any);
  }, [router]);

  if (!canAccessBudget) {
    return null;
  }

  if (!user?.id) {
    return (
      <View
        collapsable={usesIOS26NativeHeader() ? false : undefined}
        style={{ flex: 1, backgroundColor: 'black' }}>
        <StandardHeader centered title="Spending Insights" leading={<BackButton />} actions={[<FeatureIntroButton key="intro" title="Budget Insights" onPress={budgetInsights.open} />]} />
        <Animated.ScrollView
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          {...getNativeExpandedHeaderSnapProps(expandedHeight)}
          contentContainerStyle={{
            flexGrow: 1,
            paddingTop: getStandardHeaderBodyOffsetTop(headerInsetTop),
            paddingBottom: insets.bottom + 40,
          }}
          contentInsetAdjustmentBehavior={getNativeHeaderScrollInsetAdjustmentBehavior()}
          showsVerticalScrollIndicator={false} {...headerScrollIndicator}>
          <View className="px-5 py-4">
            <Text className="text-white text-center">Sign in to view insights.</Text>
          </View>
        </Animated.ScrollView>
      </View>
    );
  }

  if (!derived.activeCycleId || derived.cycleCategories.length === 0) {
    return (
      <View
        collapsable={usesIOS26NativeHeader() ? false : undefined}
        style={{ flex: 1, backgroundColor: 'black' }}>
        <StandardHeader centered title="Spending Insights" leading={<BackButton />} actions={[<FeatureIntroButton key="intro" title="Budget Insights" onPress={budgetInsights.open} />]} />
        <Animated.ScrollView
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          {...getNativeExpandedHeaderSnapProps(expandedHeight)}
          contentContainerStyle={{
            flexGrow: 1,
            paddingTop: getStandardHeaderBodyOffsetTop(headerInsetTop),
            paddingBottom: insets.bottom + 40,
          }}
          contentInsetAdjustmentBehavior={getNativeHeaderScrollInsetAdjustmentBehavior()}
          showsVerticalScrollIndicator={false} {...headerScrollIndicator}>
          <View className="px-5 py-4">
            <Text className="text-white text-center">
              Add categories and log expenses to see insights.
            </Text>
          </View>
        </Animated.ScrollView>
      </View>
    );
  }

  // iOS keeps one chart menu so the header title stays centred like every other screen.
  const chartButtons: HeaderButtonSpec[] = [
          {
            id: 'insights-chart-line',
            systemImage: 'chart.xyaxis.line',
            accessibilityLabel: 'Show line chart',
            variant: chartType === 'line' ? 'primary' : 'secondary',
            onPress: () => setChartType('line'),
          },
          {
            id: 'insights-chart-bar',
            systemImage: chartType === 'bar' ? 'chart.bar.fill' : 'chart.bar',
            accessibilityLabel: 'Show bar chart',
            variant: chartType === 'bar' ? 'primary' : 'secondary',
            onPress: () => setChartType('bar'),
          },
          {
            id: 'insights-chart-donut',
            systemImage: chartType === 'donut' ? 'chart.pie.fill' : 'chart.pie',
            accessibilityLabel: 'Show donut chart',
            variant: chartType === 'donut' ? 'primary' : 'secondary',
            onPress: () => setChartType('donut'),
          },
        ];
  const insightsChartActions: HeaderButtonSpec[] = Platform.OS === 'ios'
    ? [{
        id: 'insights-chart',
        systemImage: chartButtons.find((b) => b.variant === 'primary')?.systemImage,
        accessibilityLabel: 'Chart type',
        onPress: () => {},
        menuItems: chartButtons.map((b) => ({ label: b.accessibilityLabel.slice(5).replace(/^./, (c) => c.toUpperCase()), systemImage: b.systemImage, onPress: b.onPress })),
      }]
    : chartButtons;

  return (
    <View
      collapsable={usesIOS26NativeHeader() ? false : undefined}
      style={{ flex: 1, backgroundColor: 'black' }}>
      <FeatureIntroSheet intro={FEATURE_INTROS["budget-insights"]} isOpen={budgetInsights.isOpen} onOpenChange={budgetInsights.onOpenChange} />
      <StandardHeader centered
        title="Spending Insights"
        leading={<BackButton />}
        bottom={finance.suggestion ? <View style={{ paddingHorizontal: 20 }}><FinanceHeaderStrip finance={finance} inset={false} /></View> : undefined}
        bottomHeight={finance.suggestion ? FINANCE_STRIP_HEIGHT : undefined}
        // Android has no room for three chart buttons beside a centred title; they sit above the chart.
        nativeActions={Platform.OS === 'ios' ? insightsChartActions : undefined}
        actions={[<FeatureIntroButton key="intro" title="Budget Insights" onPress={budgetInsights.open} />]}
      />

      <AnimatedFlashList
        ref={flashListRef}
        data={insightsData.categoryBreakdown}
        keyExtractor={(item) => item.categoryId}
        showsVerticalScrollIndicator={false}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        snapToEnd={false}
        decelerationRate="fast"
        {...getNativeExpandedHeaderSnapProps(expandedHeight)}
        contentContainerStyle={{
          paddingBottom: 120,
          paddingTop: getStandardHeaderBodyOffsetTop(headerInsetTop),
        }}
        contentInsetAdjustmentBehavior={getNativeHeaderScrollInsetAdjustmentBehavior()}
        ListHeaderComponent={
          <View className="px-5">
            <View style={{ height: finance.suggestion ? FINANCE_STRIP_HEIGHT : 0 }} />
            {presentation.status !== 'exact' ? (
              <Text className="text-amber-300 text-sm mt-3">
                {getSpendingInsightsStatusCopy(presentation.status, range)}
              </Text>
            ) : null}
            {presentation.status === 'exact' ? <View className="mt-2">
              <Text className="text-white text-sm">Total spent</Text>
              <Text className="text-white text-4xl font-semibold mt-1">
                ₵{formatCurrency(insightsData.totalSpent)}
              </Text>
              <Text className="text-emerald-500 text-sm mt-2">
                ₵{formatCurrency(insightsData.series.avgValue)} {insightsData.averageLabel}
              </Text>
              <Text className="text-white/60 text-xs mt-2">
                {insightsData.dateRangeLabel} · {presentation.transactionCount} {presentation.transactionCount === 1 ? 'transaction' : 'transactions'}
              </Text>
              <Text className="text-white/45 text-xs mt-1">
                Insights checked {new Date(presentation.checkedAt).toLocaleString()}
              </Text>
            </View> : null}

            {cashFlowEnabled && !budget.totals?.variableMonth ? (
              <Pressable onPress={() => router.push('/budget/cash-flow')} accessibilityRole="button" className="mt-4 py-3">
                <Text className="text-emerald-400 text-sm font-semibold">Will your money last until payday? Check cash flow</Text>
              </Pressable>
            ) : null}

            <View className="mt-6">
              {Platform.OS === 'android' && presentation.status === 'exact' ? (
                <View className="mb-3 flex-row justify-end gap-2">
                  {chartButtons.map((button) => <AndroidNativeHeaderButton key={button.id} button={button} />)}
                </View>
              ) : null}
              {presentation.status === 'exact' ? (
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <SpendingInsightsChart
                    type={chartType}
                    series={insightsData.series}
                    categories={insightsData.categoryBreakdown}
                    totalSpent={insightsData.totalSpent}
                    dateRangeLabel={insightsData.dateRangeLabel}
                  />
                </View>
              ) : null}
              {accessibleChartSummary ? (
                <Text className="text-white/60 text-xs mt-3 leading-5" accessibilityRole="text">
                  {accessibleChartSummary}
                </Text>
              ) : null}
              {hasExactInsights && chartType === 'bar' ? (
                <Text className="text-white/40 text-xs mt-2">
                  Green dashed line = average per period
                </Text>
              ) : hasExactInsights && chartType === 'line' ? (
                <Text className="text-white/40 text-xs mt-2">
                  Area under line = total spend over time
                </Text>
              ) : hasExactInsights ? (
                <Text className="text-white/40 text-xs mt-2">
                  Segments show share by category
                </Text>
              ) : null}
            </View>

            <View className="mt-6">
              <InsightsRangeSelector
                value={range}
                onChange={setRange}
                onMorePress={() => {}}
              />
            </View>

            {recurringInsights.length > 0 ? (
              <View className="mt-6">
                <FlashList
                  data={recurringInsights}
                  scrollEnabled={false}
                  nestedScrollEnabled
                  keyExtractor={(ins) => ins.id}
                  ItemSeparatorComponent={recurringInsightSeparator}
                  renderItem={renderRecurringInsight}
                />
              </View>
            ) : null}

            {aiHistoryComplete ? <AIInsightsCollapsible
              analysis={aiAnalysis.analysis}
              isLoading={aiAnalysis.isLoading}
              error={aiAnalysis.error}
              open={aiOpen}
              onToggle={() => setAiOpen((value) => !value)}
              onRetry={() => void aiAnalysis.refresh(true)}
              onAskAI={handleAskAI}
            /> : null}

            <View className="mt-8 flex-row items-center justify-between">
              <Text className="text-white text-base font-semibold">Categories</Text>
              {Platform.OS === "ios" ? (
                <IOSHeaderButton
                  standalone
                  button={{
                    id: "insights-manage-categories",
                    label: "Manage",
                    accessibilityLabel: "Manage categories",
                    onPress: () => router.push("/budget/categories"),
                  }}
                />
              ) : (
                <Pressable onPress={() => router.push('/budget/categories')}>
                  <Text className="text-white text-sm font-medium">Manage</Text>
                </Pressable>
              )}
            </View>

            {insightsData.categoryBreakdown.length === 0 ? (
              <Card className="mt-6 items-center">
                <Receipt size={40} color="rgba(255,255,255,0.4)" strokeWidth={1.5} />
                <Text className="text-white/70 text-sm mt-4 text-center">
                  {hasExactInsights ? 'No recorded expenses in this period' : 'Category totals unavailable'}
                </Text>
                <Text className="text-white/50 text-xs mt-2 text-center">
                  {hasExactInsights ? 'Log transactions in this period to see a breakdown by category' : 'Refresh history to load a verified breakdown by category'}
                </Text>
              </Card>
            ) : null}
          </View>
        }
        renderItem={renderCategoryBreakdownRow} {...headerScrollIndicator}
      />

      <BudgetModals
        showAddCustomCategoryModal={false}
        setShowAddCustomCategoryModal={() => {}}
        onAddCategory={async () => {}}
        showTxModal={false}
        setShowTxModal={() => {}}
        cycleCategories={derived.cycleCategories}
        needsOverLimitFor={derived.needsOverLimitFor}
        onAddTransaction={async () => {}}
        onSubmitBatch={async () => ({ count: 0, success: true })}
        onReloadBudget={async () => {}}
        pendingConfirm={null}
        setPendingConfirm={() => {}}
        showNeedsOverModal={false}
        setShowNeedsOverModal={() => {}}
        showResetConfirm={false}
        setShowResetConfirm={() => {}}
        onResetBudget={async () => {}}
        categoryToDelete={null}
        setCategoryToDelete={() => {}}
        showDeleteCategoryConfirm={false}
        setShowDeleteCategoryConfirm={() => {}}
        onDeleteCategory={async () => {}}
        incomeToDelete={null}
        setIncomeToDelete={() => {}}
        showDeleteIncomeConfirm={false}
        setShowDeleteIncomeConfirm={() => {}}
        onDeleteIncomeSource={async () => {}}
        incomeToEdit={null}
        setIncomeToEdit={() => {}}
        showEditIncomeModal={false}
        setShowEditIncomeModal={() => {}}
        onUpdateIncomeSource={async () => {}}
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
        showEditCycleModal={false}
        setShowEditCycleModal={() => {}}
        activeCyclePaydayDay={derived.activeCycle?.paydayDay ?? 1}
        onUpdateCycleDay={async () => {}}
      />
    </View>
  );
}

const AnimatedFlashList = Animated.createAnimatedComponent(FlashList) as typeof FlashList;
