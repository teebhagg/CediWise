import { RefreshStatus } from "@/components/common/RefreshStatus";
import { FeatureIntroButton } from "@/components/features/guides/FeatureIntroButton";
import { FeatureIntroSheet } from "@/components/features/guides/FeatureIntroSheet";
import { FEATURE_INTROS } from "@/constants/featureIntros";
import { useFeatureIntro } from "@/hooks/useFeatureIntro";
import { PullRefreshControl, PullRefreshRow } from "@/components/common/PullRefresh";
/**
 * SME Ledger - VAT Threshold Monitor
 * Shows a recorded-sales estimate against the combined goods/services threshold.
 */

import { BackButton } from "@/components/BackButton";
import { useSmeLedger } from "@/hooks/useSmeLedger";
import { useAuth } from "@/hooks/useAuth";
import {
  calculateModifiedTaxEstimate,
  MODIFIED_TAX_EFFECTIVE_DATE_LABEL,
  MODIFIED_TAX_MAX_TURNOVER_GHS,
  MODIFIED_TAX_MIN_TURNOVER_GHS,
  VAT_EFFECTIVE_DATE_LABEL,
  VAT_THRESHOLD_GHS,
} from "@/utils/vatEngine";
import {
  DEFAULT_STANDARD_HEIGHT,
  ExpandedHeader,
} from "@/components/CediWiseHeader";
import { useExpandedHeaderScroll } from "@/components/header/useExpandedHeaderScroll";
import { useSMELedgerStore } from "@/stores/smeLedgerStore";
import { waitWhile } from "@/utils/waitWhile";
import Animated from "react-native-reanimated";
import {
  AlertTriangle,
  CheckCircle,
  ShieldAlert,
} from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  getExpandedHeaderNativeScrollPaddingTop,
  getNativeExpandedHeaderSnapProps,
  getNativeHeaderScrollInsetAdjustmentBehavior,
  usesIOS26NativeHeader,
} from "@/utils/screenHeaderInsets";
import { Card } from "@/components/Card";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { isFeatureEnabled } from "@/utils/featureFlags";

export default function ThresholdScreen() {
  const smeThreshold = useFeatureIntro("sme-threshold", useAuth().user?.id);
  const headerScrollIndicator = useHeaderScrollIndicator();
  // Subscribes to auth/session (see `(sme)/index.tsx`); keeps tier and user context warm for ledger screens.
  useAuth();
  const insets = useSafeAreaInsets();
  const sme = useSmeLedger();

  const { scrollY, pullY, scrollHandler, expandedHeight, headerInsetTop } = useExpandedHeaderScroll();

  const [refreshing, setRefreshing] = useState(false);
  const [mtsEligibilityConfirmedUserId, setMtsEligibilityConfirmedUserId] = useState<string | null>(null);
  const [mtsFlagState, setMtsFlagState] = useState<{ userId: string | null; enabled: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    void isFeatureEnabled("sme_mts_estimate_v1", sme.userId).then((enabled) => {
      if (active) setMtsFlagState({ userId: sme.userId, enabled });
    });
    return () => {
      active = false;
    };
  }, [sme.userId]);

  const mtsEligibilityConfirmed =
    Boolean(sme.userId) && mtsEligibilityConfirmedUserId === sme.userId;
  const mtsEstimateEnabled =
    Boolean(sme.userId) &&
    mtsFlagState?.userId === sme.userId &&
    mtsFlagState.enabled;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    const start = Date.now();
    try {
      await sme.hydrate();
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

  const businessType = sme.profile?.businessType ?? "goods";
  const modifiedTaxEstimate = calculateModifiedTaxEstimate(
    sme.businessSalesLast12Months,
    mtsEligibilityConfirmed,
  );

  useEffect(() => {
    if (Platform.OS === "ios" && mtsEstimateEnabled && mtsEligibilityConfirmed) {
      AccessibilityInfo.announceForAccessibility(
        modifiedTaxEstimate === null
          ? "Modified Taxation estimate unavailable for the recorded turnover or eligibility conditions."
          : `Estimated presumptive tax at 3 percent: ${formatGHS(modifiedTaxEstimate)}`,
      );
    }
  }, [mtsEstimateEnabled, mtsEligibilityConfirmed, modifiedTaxEstimate]);

  const thresholdColor =
    sme.threshold.status === "over_threshold"
      ? "#EF4444"
      : sme.threshold.status === "approaching_80" || sme.threshold.status === "at_threshold"
        ? "#F59E0B"
        : "#10B981";

  const StatusIcon =
    sme.threshold.status === "over_threshold"
      ? AlertTriangle
      : sme.threshold.status === "approaching_80" || sme.threshold.status === "warning_60" || sme.threshold.status === "at_threshold"
        ? ShieldAlert
        : CheckCircle;

  const thresholdTitle = (() => {
    switch (sme.threshold.status) {
      case "over_threshold": return "Over Threshold";
      case "at_threshold": return "At Threshold";
      case "approaching_80": return "Approaching Threshold";
      case "warning_60": return "Warning Zone";
      case "ok": return "Below Threshold";
      default: return "Threshold Estimate";
    }
  })();

  return (
    <View
      collapsable={usesIOS26NativeHeader() ? false : undefined}
      style={styles.container}>
      <FeatureIntroSheet intro={FEATURE_INTROS["sme-threshold"]} isOpen={smeThreshold.isOpen} onOpenChange={smeThreshold.onOpenChange} />
      <ExpandedHeader
        scrollY={scrollY}
        title="VAT Threshold"
        subtitle="Ghana Revenue Authority Monitor"
        leading={<BackButton />}
        actions={[<FeatureIntroButton key="intro" title="Turnover Threshold" onPress={smeThreshold.open} />]}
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
          paddingTop: getExpandedHeaderNativeScrollPaddingTop(headerInsetTop, {
            expandedHeight,
            contentGap: 12,
          }),
          paddingBottom: insets.bottom + 40,
          paddingHorizontal: 20,
        }}
        contentInsetAdjustmentBehavior={getNativeHeaderScrollInsetAdjustmentBehavior()}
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
        <View className="gap-4">
          {/* Status Card */}
          <Card style={[styles.card, { borderColor: `${thresholdColor}66` }]}>
            <View className="flex-row items-center gap-4 mb-4">
              <View
                className="w-14 h-14 rounded-2xl items-center justify-center"
                style={{ backgroundColor: `${thresholdColor}15` }}
              >
                <StatusIcon color={thresholdColor} size={28} />
              </View>
              <View className="flex-1">
                <Text className="text-white text-lg font-bold">
                  {thresholdTitle}
                </Text>
                <Text className="text-slate-400 text-xs font-semibold uppercase tracking-wider mt-0.5">
                  {businessType} Business
                </Text>
              </View>
            </View>

            <Text className="text-slate-300 text-sm leading-5">{sme.threshold.message}</Text>
          </Card>

          {/* Combined taxable-supply threshold progress estimate */}
            <Card style={styles.card}>
              <Text className="text-slate-500 text-[10px] font-bold uppercase tracking-widest mb-4">Recorded Sales · Rolling 12 Months</Text>

              <View className="flex-row items-baseline gap-2 mb-4">
                <Text className="text-white text-3xl font-bold">
                  {formatGHS(sme.turnoverLast12Months)}
                </Text>
                <Text className="text-slate-500 text-sm">
                  / {formatGHS(VAT_THRESHOLD_GHS)}
                </Text>
              </View>

              <View className="h-2 w-full bg-slate-800 rounded-full overflow-hidden mb-3">
                <View
                  className="h-full rounded-full"
                  style={[
                    {
                      width: `${Math.min(100, sme.threshold.percentage)}%`,
                      backgroundColor: thresholdColor,
                    },
                  ]}
                />
              </View>

              <View className="flex-row justify-between">
                <Text className="text-slate-500 text-xs font-medium">Usage Level</Text>
                <Text className="text-white text-xs font-bold">{sme.threshold.percentage}% reached</Text>
              </View>

              {/* Milestones */}
              <View className="mt-6 gap-3">
                {[
                  { pct: 60, label: "Warning", reached: sme.threshold.percentage >= 60 },
                  { pct: 80, label: "Prepare", reached: sme.threshold.percentage >= 80 },
                  {
                    pct: 100,
                    label: sme.threshold.status === "at_threshold" ? "At limit — confirm with GRA" : "Register",
                    reached: sme.threshold.status === "over_threshold",
                  },
                ].map((m) => (
                  <View key={m.pct} accessible accessibilityRole="text" accessibilityLabel={`${m.pct}% ${m.label}, ${m.reached ? "reached" : "not reached"}`} className="flex-row items-center gap-3">
                    <View
                      className="w-2.5 h-2.5 rounded-full"
                      style={{
                        backgroundColor: m.reached ? thresholdColor : "rgba(255,255,255,0.05)",
                        borderWidth: m.reached ? 0 : 1,
                        borderColor: 'rgba(255,255,255,0.1)'
                      }}
                    />
                    <Text
                      className="text-xs font-semibold"
                      style={{ color: m.reached ? thresholdColor : "#64748b" }}
                    >
                      {m.pct}% — {m.label}
                    </Text>
                  </View>
                ))}
              </View>
            </Card>

          {/* Legal Info Section Header */}
          <View className="mt-2 flex-row items-center justify-between">
            <Text className="text-slate-500 text-xs font-bold uppercase tracking-widest pl-1">Registration Rules</Text>
            <View className="h-px flex-1 bg-white/5 ml-4" />
          </View>

          {/* Rules Card */}
          <Card style={styles.card}>
            <View className="gap-4">
              <View className="flex-row gap-3">
                <View className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-2" />
                <Text className="text-slate-300 text-sm leading-5 flex-1">
                  Act 1177 applies the <Text className="text-white font-bold">GH₵750,000</Text> rolling threshold to taxable supplies of goods and services. The rule took effect on 26 August 2026; earlier registration may apply when there are reasonable grounds to expect the threshold will be exceeded.
                </Text>
              </View>
              <View className="flex-row gap-3">
                <View className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-2" />
                <Text className="text-slate-300 text-sm leading-5 flex-1">
                  This estimate uses recorded ledger sales because supply tax treatment is not recorded. It does not exclude exempt or zero-rated supplies, model refunds or credit notes, or decide whether your supplies are taxable. Confirm your position with GRA or a tax professional.
                </Text>
              </View>
              <View className="flex-row gap-3">
                <View className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-2" />
                <Text className="text-slate-300 text-sm leading-5 flex-1">
                  Act 1151 rate: <Text className="text-white font-bold">20%</Text> combined (15% VAT + 2.5% NHIL + 2.5% GETFund), effective {VAT_EFFECTIVE_DATE_LABEL}. The separate VAT estimate excludes exemptions, special supplies and eligible input-credit rules.
                </Text>
              </View>
            </View>

            <View className="mt-6 pt-4 border-t border-white/5">
              <Text className="text-slate-500 text-[11px] leading-4 italic text-center">
                General estimate based on Acts 1151 and 1177. Confirm your facts with GRA or a tax professional; this is not a tax filing.
              </Text>
            </View>
          </Card>

          {mtsEstimateEnabled && (
            <Card style={styles.card}>
              <Text className="text-white text-base font-bold mb-2">
                Modified Taxation estimate
              </Text>
              <Text className="text-slate-400 text-xs leading-5 mb-4">
                GRA&apos;s Act 1178 notice sets Presumptive Tax Based on Turnover at 3% for eligible individuals with annual business turnover above GH₵20,000 and up to GH₵750,000 from {MODIFIED_TAX_EFFECTIVE_DATE_LABEL}. This estimate uses business income recorded in the trailing 12 months.
              </Text>
              <Text className="text-slate-300 text-xs leading-5 mb-4">
                Eligibility requires Ghana residency, income only from Ghana-source business (not employment), no VAT registration, and no disqualifying professional qualification, multiple businesses/outlets, registered partnership or voluntary opt-out. Check your status with GRA.
              </Text>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: mtsEligibilityConfirmed }}
                accessibilityLabel="I confirm that I meet GRA Modified Taxation Scheme conditions"
              onPress={() =>
                setMtsEligibilityConfirmedUserId(
                  mtsEligibilityConfirmed ? null : sme.userId,
                )
              }
                className="flex-row items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-4"
              >
                <View className={`w-5 h-5 rounded-md items-center justify-center border ${mtsEligibilityConfirmed ? "border-emerald-400 bg-emerald-400" : "border-slate-500"}`}>
                  {mtsEligibilityConfirmed ? <CheckCircle color="#052E16" size={16} /> : null}
                </View>
                <Text className="text-white text-sm leading-5 flex-1">
                  I confirm that I meet these eligibility conditions.
                </Text>
              </Pressable>
              <View className="mt-4 rounded-2xl bg-slate-900/70 p-4">
                <Text className="text-slate-400 text-xs mb-1">
                  Recorded sales · last 12 months
                </Text>
                <Text className="text-white text-lg font-bold">
                  {formatGHS(sme.businessSalesLast12Months)}
                </Text>
                {modifiedTaxEstimate !== null ? (
                  <Text accessibilityLiveRegion="polite" accessibilityLabel={`Estimated presumptive tax at 3 percent: ${formatGHS(modifiedTaxEstimate)}`} className="text-emerald-300 text-sm font-semibold mt-3">
                    Estimated presumptive tax (3%): {formatGHS(modifiedTaxEstimate)}
                  </Text>
                ) : (
                  <Text className="text-slate-400 text-xs leading-5 mt-3">
                    {mtsEligibilityConfirmed
                      ? sme.businessSalesLast12Months <= MODIFIED_TAX_MIN_TURNOVER_GHS
                        ? `Recorded turnover must be above ${formatGHS(MODIFIED_TAX_MIN_TURNOVER_GHS)} and no more than ${formatGHS(MODIFIED_TAX_MAX_TURNOVER_GHS)} for this estimate. The lower-turnover category uses a separate multi-year rule.`
                        : `Recorded turnover is above ${formatGHS(MODIFIED_TAX_MAX_TURNOVER_GHS)}; this estimate does not apply.`
                      : "Confirm the eligibility conditions to see an estimate. This does not verify your eligibility with GRA."}
                  </Text>
                )}
                <Text className="text-slate-500 text-[11px] leading-4 mt-3">
                  Estimate only; based on transactions recorded here. It does not replace GRA assessment, your actual annual return or professional tax advice.
                </Text>
              </View>
            </Card>
          )}
        </View>
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
  },
  card: { overflow: "hidden" },
});
