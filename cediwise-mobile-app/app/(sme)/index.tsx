import { RefreshStatus } from "@/components/common/RefreshStatus";
import { SmeTaskSuggestion } from "@/components/features/sme/SmeTaskSuggestion";
import { FeatureIntroButton } from "@/components/features/guides/FeatureIntroButton";
import { FeatureIntroSheet } from "@/components/features/guides/FeatureIntroSheet";
import { FEATURE_INTROS } from "@/constants/featureIntros";
import { useFeatureIntro } from "@/hooks/useFeatureIntro";
import { PullRefreshControl, PullRefreshRow } from "@/components/common/PullRefresh";
/**
 * SME Ledger Dashboard
 * Shows revenue, expenses, profit, VAT summary, and threshold status.
 */

import { useSmeLedger } from "@/hooks/useSmeLedger";
import { ButtonText } from "@/components/ButtonText";
import { useAuth } from "@/hooks/useAuth";
import { Stack, useRouter } from "expo-router";
import {
  ArrowDownRight,
  ArrowUpRight,
  Briefcase,
  FileText,
  Plus,
  ShieldAlert,
  TrendingUp,
  ChevronRight,
  WifiOff,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
} from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PrimaryButton } from "@/components/PrimaryButton";
import {
  DEFAULT_EXPANDED_HEIGHT,
  DEFAULT_STANDARD_HEIGHT,
  ExpandedHeader,
  } from "@/components/CediWiseHeader";
import { useSMELedgerStore } from "@/stores/smeLedgerStore";
import { waitWhile } from "@/utils/waitWhile";
import Animated from "react-native-reanimated";
import { useExpandedHeaderScroll } from "@/components/header/useExpandedHeaderScroll";
import { useConnectivity } from "@/hooks/useConnectivity";
import { log } from "@/utils/logger";
import {
  getExpandedHeaderNativeScrollPaddingTop,
  getNativeExpandedHeaderSnapProps,
  getNativeHeaderScrollInsetAdjustmentBehavior,
  getStandardHeaderBodyOffsetTop,
  usesIOS26NativeHeader,
} from "@/utils/screenHeaderInsets";
import { Card } from "@/components/Card";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { VAT_EFFECTIVE_DATE_LABEL } from "@/utils/vatEngine";
import type { HeaderButtonSpec } from "@/components/header/headerTypes";
import { NativeLargeTitleSubtitle } from "@/components/header/NativeTabStack";

export default function SMEDashboardScreen({ nativeTabTitle = false }: { nativeTabTitle?: boolean } = {}) {
  const smeLedger = useFeatureIntro("sme-ledger", useAuth().user?.id);
  const headerScrollIndicator = useHeaderScrollIndicator();
  useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const sme = useSmeLedger();
  const { isConnected } = useConnectivity();
  const { width: viewportWidth, fontScale } = useWindowDimensions();
  const stackSummaryCards = viewportWidth < 380 || fontScale >= 1.3;

  const [refreshing, setRefreshing] = useState(false);
  const initialHydrationAttempted = useRef(false);

  // Self-Correction: If we have no profile but aren't loading, try to pull once.
  // This handles logout/login race conditions and interrupted bootstrap.
  useEffect(() => {
    if (!sme.profile && !sme.isLoading && isConnected && !initialHydrationAttempted.current) {
      log.info("[SME] Missing profile on dashboard. Triggering background pull...");
      initialHydrationAttempted.current = true;
      void sme.hydrate();
    }
  }, [sme, isConnected]);

  const { scrollY, pullY, scrollHandler, expandedHeight, headerInsetTop } = useExpandedHeaderScroll({ nativeTabTitle });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    const start = Date.now();
    try {
      await sme.syncNow();
      // hydrateSMEFromRemote preserves cached rows whenever queued work remains.
      await sme.hydrate({ force: true });
    } finally {
      await waitWhile(() => useSMELedgerStore.getState().isLoading, {
        timeoutMs: 6_000,
        intervalMs: 48,
      });
      const elapsed = Date.now() - start;
      if (elapsed < 300) {
        await new Promise<void>((r) => setTimeout(r, 300 - elapsed));
      }
      setRefreshing(false);
    }
  }, [sme]);

  const formatGHS = (amount: number) =>
    `GH₵${amount.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const businessHeaderSubtitle = [
    sme.profile?.businessName?.trim(),
    sme.profile?.businessCategory?.trim(),
  ]
    .filter(Boolean)
    .join(" · ") || "Business Finance & VAT Tracker";

  const connectivityIndicator = isConnected === false && (
    <View
      key="offline"
      className="mr-1 px-2 py-1 rounded-full bg-rose-500/15 border border-rose-500/30 flex-row items-center gap-1"
    >
      <WifiOff size={12} color="#FCA5A5" />
      <Text className="text-red-300 font-medium text-[10px]">Offline</Text>
    </View>
  );

  const listAction = (
    <Pressable
      key="tx-list"
      onPress={() => router.push("/sme/transactions")}
      accessibilityRole="button"
      accessibilityLabel={`View ${sme.transactions.length} business transactions`}
      accessibilityHint="Opens the business transaction list."
      hitSlop={8}
      className="w-11 h-11 items-center justify-center rounded-full bg-white/5"
    >
      <FileText color="#9CA3AF" size={20} />
    </Pressable>
  );

  // ─── Setup Screen (no business profile yet) ─────
  if (!sme.isLoading && !sme.profile) {
    return (
      <View style={styles.container}>
        {/* Without a business there is nothing to expand, so the header stays collapsed. */}
        <Stack.Screen options={{
        title: "Business Setup",
        headerLargeTitle: false,
        headerBackButtonDisplayMode: "minimal",
        headerRight: () => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>{[
connectivityIndicator
          ]}</View>
        ),
      }} />
        <RefreshStatus refreshing={refreshing} />
        <Animated.ScrollView
          contentInsetAdjustmentBehavior={getNativeHeaderScrollInsetAdjustmentBehavior()}
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          contentContainerStyle={{
            paddingTop: getStandardHeaderBodyOffsetTop(insets.top) + 16,
            paddingBottom: insets.bottom + 40,
            paddingHorizontal: 20,
          }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <PullRefreshControl
              pullY={pullY} scrollY={scrollY}
              refreshing={refreshing}
              onRefresh={onRefresh}
            />
          } {...headerScrollIndicator}
        >
          <PullRefreshRow pullY={pullY} refreshing={refreshing} />
          <View style={styles.setupContainer}>
            <Briefcase color="#10B981" size={48} />
            <Text style={styles.setupTitle}>Set Up Your Business</Text>
            <Text style={styles.setupSubtitle}>
              Start tracking your sales, expenses, and VAT.
            </Text>

            <PrimaryButton
              onPress={() => router.push("/sme/setup")}
              style={{ marginTop: 20 }}
            >
              Get Started
            </PrimaryButton>
          </View>
        </Animated.ScrollView>
      </View>
    );
  }

  // ─── Loading ────────────────────────────────────
  if (sme.isLoading) {
    return (
      <View
        collapsable={usesIOS26NativeHeader() ? false : undefined}
        style={styles.container}>
        <ExpandedHeader
          nativeTabTitle={nativeTabTitle}
          scrollY={scrollY}
          title="Business"
          collapsedTitle="Business"
          subtitle="Loading your data..."
          expandedCentered={false}
          actions={[connectivityIndicator]}
        />
        <Animated.ScrollView
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          {...getNativeExpandedHeaderSnapProps(expandedHeight)}
          contentContainerStyle={{
            flexGrow: 1,
            paddingTop: (nativeTabTitle && usesIOS26NativeHeader()) ? 12 : getExpandedHeaderNativeScrollPaddingTop(headerInsetTop, {
              expandedHeight,
              contentGap: 12,
            }),
            paddingBottom: insets.bottom + 40,
          }}
          contentInsetAdjustmentBehavior={(nativeTabTitle && usesIOS26NativeHeader()) ? "automatic" : getNativeHeaderScrollInsetAdjustmentBehavior()}
          showsVerticalScrollIndicator={false} {...headerScrollIndicator}>
          <View style={[styles.centered, { flex: 1 }]}>
            <Text style={styles.loadingText}>Loading business data...</Text>
          </View>
        </Animated.ScrollView>
      </View>
    );
  }

  // ─── Dashboard ──────────────────────────────────
  const thresholdColor =
    sme.threshold.status === "over_threshold"
      ? "#EF4444"
      : sme.threshold.status === "approaching_80"
        ? "#F59E0B"
        : "#10B981";

  const smeNativeActions: HeaderButtonSpec[] = [
    {
      id: "intro",
      accessibilityLabel: "Business ledger help",
      systemImage: "questionmark.circle",
      onPress: smeLedger.open,
    },
    {
      id: "tx-list",
      accessibilityLabel: `View ${sme.transactions.length} business transactions`,
      systemImage: "doc.text",
      onPress: () => router.push("/sme/transactions"),
    },
  ];

  return (
    <View
      collapsable={usesIOS26NativeHeader() ? false : undefined}
      style={styles.container}>
      <ExpandedHeader
        nativeTabTitle={nativeTabTitle}
        scrollY={scrollY}
        title="Business"
        collapsedTitle="Business"
        subtitle={businessHeaderSubtitle}
        expandedCentered={false}
        iosSeparateActions
        nativeActions={usesIOS26NativeHeader() ? smeNativeActions : undefined}
        actions={[<FeatureIntroButton key="intro" title="Business Ledger" onPress={smeLedger.open} />, connectivityIndicator, listAction]}
      />

      <RefreshStatus refreshing={refreshing} />
      <Animated.ScrollView
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        snapToOffsets={usesIOS26NativeHeader() ? undefined : [0, expandedHeight - DEFAULT_STANDARD_HEIGHT]}
        snapToEnd={false}
        decelerationRate="fast"
        {...getNativeExpandedHeaderSnapProps(expandedHeight)}
        contentContainerStyle={{
          paddingTop: (nativeTabTitle && usesIOS26NativeHeader()) ? 12 : getExpandedHeaderNativeScrollPaddingTop(headerInsetTop, {
            expandedHeight,
            contentGap: 12,
          }),
          // The tab bar is overlaid on tab routes; leave room for its row,
          // the safe-area wrapper and a small visual gap at the scroll endpoint.
          paddingBottom: Math.max(insets.bottom, 10) + 68 + 16,
          paddingHorizontal: 20,
        }}
        contentInsetAdjustmentBehavior={(nativeTabTitle && usesIOS26NativeHeader()) ? "automatic" : getNativeHeaderScrollInsetAdjustmentBehavior()}
        refreshControl={
          <PullRefreshControl
            pullY={pullY} scrollY={scrollY}
            refreshing={refreshing}
            onRefresh={onRefresh}
          />
        }
        showsVerticalScrollIndicator={false} {...headerScrollIndicator}
      >
        <PullRefreshRow pullY={pullY} refreshing={refreshing} />
        <NativeLargeTitleSubtitle text={businessHeaderSubtitle} />
        <View className="gap-4">
          <Pressable
      onPress={() => {
        if (sme.syncConflictTransactionId) {
          router.push({ pathname: "/sme/transaction/[id]", params: { id: sme.syncConflictTransactionId } });
        } else {
          void sme.syncNow();
        }
      }}
            accessibilityRole="button"
      accessibilityLiveRegion="polite"
      accessibilityHint={sme.syncConflictTransactionId ? "Opens the transaction correction conflict for resolution." : "Retry syncing saved ledger changes."}
            accessibilityLabel={
              !sme.syncStatusReady
                ? "Checking ledger sync status."
                : sme.syncError
                ? sme.syncConflictTransactionId
                  ? "A transaction correction needs review. Open it to resolve the conflict."
                  : `Sync error: ${sme.syncError}. Tap to retry.`
                : sme.pendingCount > 0
                  ? `${sme.pendingCount} ${sme.pendingCount === 1 ? "change" : "changes"} waiting to sync. ${isConnected === false ? "Saved on this device while offline." : "Tap to sync now."}`
                  : "All ledger changes synced."
            }
          >
            <Card padding="sm">
              <View className="flex-row items-start gap-3">
                <View
                  className={`w-9 h-9 rounded-xl items-center justify-center ${!sme.syncStatusReady ? "bg-slate-500/15" : sme.syncError ? "bg-rose-500/15" : sme.pendingCount > 0 ? "bg-amber-500/15" : "bg-emerald-500/15"}`}
                >
                  {!sme.syncStatusReady ? (
                    <RefreshCw color="#94A3B8" size={18} />
                  ) : sme.syncError ? (
                    <AlertCircle color="#FB7185" size={18} />
                  ) : sme.pendingCount > 0 ? (
                    <RefreshCw color="#FBBF24" size={18} />
                  ) : (
                    <CheckCircle2 color="#34D399" size={18} />
                  )}
                </View>
                <View className="flex-1">
                  <Text className="text-white text-sm font-semibold">
                    {!sme.syncStatusReady
                      ? "Checking sync status"
                      : sme.syncError
                      ? "Sync needs attention"
                      : sme.pendingCount > 0
                        ? "Changes waiting to sync"
                        : "All changes synced"}
                  </Text>
                  <Text className="text-slate-400 text-xs leading-5 mt-1">
                    {!sme.syncStatusReady
                      ? "Checking whether changes are waiting to sync."
                      : sme.syncError
                    ? sme.syncConflictTransactionId
                      ? "Open the affected transaction to resolve its correction conflict."
                      : "Tap to retry syncing these changes."
                      : sme.pendingCount > 0 && isConnected === false
                        ? `${sme.pendingCount} ${sme.pendingCount === 1 ? "change is" : "changes are"} saved on this device. Tap here to retry when connected.`
                        : sme.pendingCount > 0
                          ? `${sme.pendingCount} ${sme.pendingCount === 1 ? "change is" : "changes are"} waiting to sync.`
                          : "No ledger changes are waiting to sync."}
                  </Text>
                </View>
                <ChevronRight color="#64748B" size={16} />
              </View>
            </Card>
          </Pressable>

          <SmeTaskSuggestion />

          {/* Summary Cards */}
          <View className={stackSummaryCards ? "gap-3" : "flex-row gap-3"}>
            <Card padding="sm" style={stackSummaryCards ? undefined : { flex: 1 }}>
              <View className="flex-row items-center gap-2 mb-1">
                <View className="w-8 h-8 rounded-xl bg-emerald-500/10 items-center justify-center">
                  <ArrowUpRight color="#10B981" size={16} />
                </View>
                <Text className="text-slate-400 text-xs font-semibold tracking-wider">REVENUE</Text>
              </View>
              <Text
                className="text-emerald-400 text-xl font-bold"
                numberOfLines={stackSummaryCards ? undefined : 2}
                accessibilityLabel={`Total revenue ${formatGHS(sme.totals.totalRevenue)}`}
              >
                {formatGHS(sme.totals.totalRevenue)}
              </Text>
            </Card>

            <Card padding="sm" style={stackSummaryCards ? undefined : { flex: 1 }}>
              <View className="flex-row items-center gap-2 mb-1">
                <View className="w-8 h-8 rounded-xl bg-rose-500/10 items-center justify-center">
                  <ArrowDownRight color="#EF4444" size={16} />
                </View>
                <Text className="text-slate-400 text-xs font-semibold tracking-wider">EXPENSES</Text>
              </View>
              <Text
                className="text-rose-400 text-xl font-bold"
                numberOfLines={stackSummaryCards ? undefined : 2}
                accessibilityLabel={`Total expenses ${formatGHS(sme.totals.totalExpenses)}`}
              >
                {formatGHS(sme.totals.totalExpenses)}
              </Text>
            </Card>
          </View>

          {/* Profit */}
          <Card>
            <View className="absolute top-0 right-0 p-4 opacity-5">
              <TrendingUp color="#10B981" size={80} />
            </View>
            <View className="flex-row justify-between items-center">
              <View>
                <Text className="text-slate-400 text-xs font-semibold tracking-wider mb-1">NET PROFIT</Text>
                <Text
                  className={`text-3xl font-bold ${sme.totals.profit >= 0 ? "text-emerald-400" : "text-rose-400"}`}
                >
                  {formatGHS(sme.totals.profit)}
                </Text>
              </View>
              <View className={`w-12 h-12 rounded-2xl items-center justify-center ${sme.totals.profit >= 0 ? "bg-emerald-500/20" : "bg-rose-500/20"}`}>
                <TrendingUp
                  color={sme.totals.profit >= 0 ? "#10B981" : "#EF4444"}
                  size={24}
                />
              </View>
            </View>
          </Card>

          {/* VAT Summary Section Header */}
          <View className="mt-2 flex-row items-center justify-between">
            <Text className="text-slate-500 text-xs font-bold uppercase tracking-widest pl-1">Tax Management</Text>
            <View className="h-px flex-1 bg-white/5 ml-4" />
          </View>

          {/* VAT Summary */}
          <Card>
             <View className="flex-row justify-between mb-4">
               <View>
                 <Text className="text-slate-400 text-[10px] font-bold uppercase tracking-widest mb-1">COLLECTED</Text>
                 <Text className="text-amber-500 text-sm font-bold">{formatGHS(sme.totals.vatCollected)}</Text>
               </View>
               <View className="items-center">
                 <View className="h-8 w-px bg-white/10" />
               </View>
               <View>
                  <Text className="text-slate-500 text-[10px] font-bold uppercase tracking-widest mb-1">PAID (INPUT)</Text>
                  <Text className="text-slate-300 text-sm font-bold">{formatGHS(sme.totals.vatPaid)}</Text>
               </View>
               <View className="items-center">
                 <View className="h-8 w-px bg-white/10" />
               </View>
               <View className="items-end">
                  <Text className="text-slate-500 text-[10px] font-bold uppercase tracking-widest mb-1">
                    {sme.totals.vatPayable < 0 ? "NET CREDIT" : "NET PAYABLE"}
                  </Text>
                  <Text className={`text-sm font-bold ${sme.totals.vatPayable > 0 ? "text-rose-400" : "text-emerald-400"}`}>
                    {formatGHS(Math.abs(sme.totals.vatPayable))}
                  </Text>
               </View>
             </View>
             
             <View className="pt-3 border-t border-white/5">
                <Text className="text-slate-500 text-[11px] leading-4 italic">
                  Estimate reference: Act 1151, effective {VAT_EFFECTIVE_DATE_LABEL}. The 20% rate combines VAT, NHIL and GETFund. This summary uses VAT amounts saved with transactions; exemptions, refunds/credit notes and mixed-supply classification are not modeled. Not a tax filing.
                </Text>
             </View>
          </Card>

          {/* Threshold Monitoring */}
          <Pressable onPress={() => router.push("/sme/threshold")}>
            <Card padding="sm">
              <View className="flex-row items-center gap-3 mb-3">
                <View className="w-10 h-10 rounded-2xl items-center justify-center" style={{ backgroundColor: `${thresholdColor}15` }}>
                  <ShieldAlert color={thresholdColor} size={20} />
                </View>
                <View className="flex-1">
                  <View className="flex-row items-center justify-between">
                    <ButtonText className="text-white">VAT Registration Status</ButtonText>
                    <ChevronRight color="#4B5563" size={16} />
                  </View>
                  <Text className="text-slate-400 text-xs mt-0.5" numberOfLines={1}>
                    {sme.threshold.message}
                  </Text>
                </View>
              </View>
              
              {sme.profile?.businessType === "goods" && (
                <View>
                  <View className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                    <View
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, sme.threshold.percentage)}%`,
                        backgroundColor: thresholdColor,
                      }}
                    />
                  </View>
                  <View className="flex-row justify-between mt-2">
                    <Text className="text-slate-500 text-[10px] font-bold uppercase">Progress</Text>
                    <Text className="text-white text-[10px] font-bold">{sme.threshold.percentage}%</Text>
                  </View>
                </View>
              )}
            </Card>
          </Pressable>

          {/* Monthly Section Header */}
          <View className="mt-2 flex-row items-center justify-between">
             <Text className="text-slate-500 text-xs font-bold uppercase tracking-widest pl-1">This Month</Text>
             <View className="h-px flex-1 bg-white/5 ml-4" />
          </View>

          {/* Monthly Summary */}
          <Card>
            <View className="flex-row justify-between">
              {[
                { label: 'REVENUE', val: sme.monthlyTotals.totalRevenue, color: 'text-white' },
                { label: 'EXPENSES', val: sme.monthlyTotals.totalExpenses, color: 'text-white' },
                { label: 'PROFIT', val: sme.monthlyTotals.profit, color: sme.monthlyTotals.profit >= 0 ? "text-emerald-400" : "text-rose-400" }
              ].map((item, i) => (
                <View key={i} className="items-center flex-1">
                  <Text className="text-slate-500 text-[10px] font-bold uppercase tracking-wider mb-1">{item.label}</Text>
                  <Text className={`text-sm font-bold ${item.color}`}>
                    {formatGHS(item.val)}
                  </Text>
                </View>
              ))}
            </View>
          </Card>

          {/* Navigation/Action Grid */}
          <Pressable
            onPress={() => router.push("/(sme)/ai-chat")}
            accessibilityRole="button"
            accessibilityLabel="Ask AI about your business"
            className="flex-row items-center justify-between rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3.5 mt-2">
            <Text className="text-emerald-300 font-semibold">Ask AI about your business</Text>
            <Text className="text-emerald-400 text-base">›</Text>
          </Pressable>
          <View className="flex-row gap-3 mt-2">
            <SMEQuickAction
              type="income"
              onPress={() => router.push({ pathname: "/sme/add-transaction", params: { type: "income" } })}
            />
            <SMEQuickAction
              type="expense"
              onPress={() => router.push({ pathname: "/sme/batch-transaction", params: { type: "expense" } })}
            />
          </View>


        </View>

      </Animated.ScrollView>
      <FeatureIntroSheet intro={FEATURE_INTROS["sme-ledger"]} isOpen={smeLedger.isOpen} onOpenChange={smeLedger.onOpenChange} />
    </View>
  );
}

function SMEQuickAction({
  type,
  onPress,
}: {
  type: "income" | "expense";
  onPress: () => void;
}) {
  const isIncome = type === "income";
  const title = isIncome ? "New Sale" : "Expense";
  const color = isIncome ? "#10B981" : "#F43F5E";
  const surface = isIncome ? "rgba(16,185,129,0.10)" : "rgba(244,63,94,0.10)";
  const border = isIncome ? "rgba(16,185,129,0.24)" : "rgba(244,63,94,0.24)";

  return (
    <Pressable
      style={({ pressed }) => ({
        flex: 1,
        minWidth: 0,
        minHeight: 82,
        padding: 12,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        backgroundColor: surface,
        borderColor: border,
        borderWidth: 1,
        opacity: pressed ? 0.76 : 1,
      })}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={isIncome ? "Record a new sale" : "Record a business expense"}
    >
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 17,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: isIncome ? "rgba(16,185,129,0.16)" : "rgba(244,63,94,0.16)",
        }}
      >
        <Plus color={color} size={20} />
      </View>
      <ButtonText style={{ color, fontSize: 14 }}>{title}</ButtonText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
  },
  centered: {
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    color: "#9CA3AF",
    fontSize: 16,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerTitle: {
    color: "white",
    fontSize: 18,
    fontWeight: "600",
    flex: 1,
    textAlign: "center",
  },
  setupContainer: {
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
    gap: 16,
    marginTop: 40,
  },
  setupTitle: {
    color: "white",
    fontSize: 24,
    fontWeight: "700",
    textAlign: "center",
  },
  setupSubtitle: {
    color: "#9CA3AF",
    fontSize: 16,
    textAlign: "center",
    lineHeight: 22,
  },
  card: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    overflow: "hidden",
  },
});
