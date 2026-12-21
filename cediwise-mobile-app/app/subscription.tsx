/**
 * Subscription Details Screen
 * Shows current tier status, billing info, features, and upgrade CTA.
 */

import { BackButton } from "@/components/BackButton";
import { StandardHeader, DEFAULT_STANDARD_HEIGHT } from "@/components/CediWiseHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import { CancelPlanDialog } from "@/components/CancelPlanDialog";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { useTierContext } from "@/contexts/TierContext";
import { useAuth } from "@/hooks/useAuth";
import { getPostHogOptional } from "@/utils/analytics/posthogClientRef";
import { supabase } from "@/utils/supabase";
import { reportError } from "@/utils/telemetry";
import type { UserTier } from "@/utils/tierGate";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import {
  ArrowRight,
  Calendar,
  Check,
  Clock,
  CreditCard,
  Crown,
  Shield,
  Sparkles,
  X,
  Zap,
  ChevronRight,
} from "lucide-react-native";
import { ActivityIndicator, Alert, AppState, Linking, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlashList } from "@shopify/flash-list";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Card } from "@/components/Card";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { useMobilePlanCatalog } from "@/hooks/useMobilePlanCatalog";
import { bundledPlanPrice, formatMobilePlanPrice } from "@/utils/planCatalog";
import { getSubscriptionDisplayState } from "@/utils/subscriptionStatus";
import { getBillingDowngradeErrorMessage } from "@/utils/billingDowngradeErrors";
import { runSubscriptionDowngrade } from "@/utils/subscriptionDowngradeFlow";
import { toUserFacingMessage } from '@/utils/plainErrorMessage';

interface SubscriptionData {
  plan: string;
  status: string;
  billingCycle: string | null;
  paymentPreference: string | null;
  currentPeriodEnd: string | null;
  currentPeriodStart: string | null;
  gracePeriodEnd: string | null;
  hasProviderSubscription: boolean;
}

interface PaymentHistoryItem {
  id: string;
  event_type: string;
  provider_status: string | null;
  reference: string | null;
  amount_pesewas: number | null;
  currency: string | null;
  provider_created_at: string | null;
  created_at: string;
}

const PLAN_CONFIG: Record<
  UserTier,
  {
    name: string;
    price: string;
    icon: typeof Shield;
    color: string;
    bgColor: string;
    features: string[];
  }
> = {
  free: {
    name: "Free Plan",
    price: "GHS 0",
    icon: CreditCard,
    color: "#94A3B8",
    bgColor: "rgba(148,163,184,0.1)",
    features: [
      "Basic income tax calculator",
      "Paycheck breakdown",
      "Tier 1, 2, 3 GRA rates",
      "Limited offline access",
    ],
  },
  budget: {
    name: "Smart Budget",
    price: bundledPlanPrice("budget", "monthly"),
    icon: Zap,
    color: "#10B981",
    bgColor: "rgba(16,185,129,0.1)",
    features: [
      "Everything in Free",
      "Smart budgeting & progress bars",
      "Debt dashboard & payoff plans",
      "Recurring expenses & insights",
      "Interactive charts & graphs",
      "Full offline mode",
    ],
  },
  sme: {
    name: "SME Ledger",
    price: bundledPlanPrice("sme", "monthly"),
    icon: Crown,
    color: "#10B981",
    bgColor: "rgba(16,185,129,0.1)",
    features: [
      "Everything in Smart Budget",
      "Sales & expenses ledger",
      "Automatic 20% VAT calculations",
      "GHS 750k registration monitor",
      "Monthly business reports",
      "CSV export for accountants",
    ],
  },
};

export default function SubscriptionScreen() {
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { catalog: planCatalog } = useMobilePlanCatalog();
  const {
    effectiveTier,
    isOnTrial,
    trialEndsAt,
    pendingTier,
    pendingTierStartDate,
    cancelAtPeriodEnd,
    subscriptionStatus,
    isInGracePeriod,
    gracePeriodEnd,
    isUsingCachedTier,
    subscriptionRefreshUnavailable,
    refreshTier,
  } = useTierContext();

  const [subscription, setSubscription] = useState<SubscriptionData | null>(
    null
  );
  const [subscriptionLoading, setSubscriptionLoading] = useState(false);
  const [subscriptionLoadError, setSubscriptionLoadError] = useState<
    string | null
  >(null);
  const [paymentHistoryState, setPaymentHistoryState] = useState<{
    userId: string;
    items: PaymentHistoryItem[];
    unavailable: boolean;
  } | null>(null);
  const [openingProviderManageLink, setOpeningProviderManageLink] = useState(false);
  const [cancelPlanConfirmationVisible, setCancelPlanConfirmationVisible] = useState(false);
  const [billingActionProcessing, setBillingActionProcessing] = useState(false);
  const fetchAbortRef = useRef(false);
  const userId = user?.id;

  const loadSubscription = useCallback(() => {
    fetchAbortRef.current = false;
    if (!userId || !supabase) {
      setSubscription(null);
      setSubscriptionLoading(false);
      setSubscriptionLoadError(null);
      return;
    }

    setSubscriptionLoading(true);
    setSubscriptionLoadError(null);

    void (async () => {
      try {
        const { data, error } = await supabase
          .from("subscriptions")
          .select("plan, status, billing_cycle, payment_preference, current_period_end, current_period_start, grace_period_end, paystack_subscription_code")
          .eq("user_id", userId)
          .maybeSingle();

        if (fetchAbortRef.current) return;

        if (error) {
          setSubscriptionLoadError(toUserFacingMessage(error.message));
          reportError(error, {
            feature: "subscription",
            operation: "fetch_subscription",
            screen: "/subscription",
            extra: { code: error.code },
          });
          getPostHogOptional()?.capture(ANALYTICS_EVENTS.subscriptionFetchFailed, {
            error_code: error.code ?? "unknown",
          });
          return;
        }

        if (data) {
          setSubscription({
            plan: data.plan,
            status: data.status,
            billingCycle: data.billing_cycle,
            paymentPreference: data.payment_preference,
            currentPeriodEnd: data.current_period_end,
            currentPeriodStart: data.current_period_start,
            gracePeriodEnd: data.grace_period_end,
            hasProviderSubscription: !!data.paystack_subscription_code,
          });
        }
      } catch (e) {
        if (fetchAbortRef.current) return;
        const message = e instanceof Error ? e.message : "Unknown error";
        setSubscriptionLoadError(message);
        reportError(e, {
          feature: "subscription",
          operation: "fetch_subscription",
          screen: "/subscription",
        });
        getPostHogOptional()?.capture(ANALYTICS_EVENTS.subscriptionFetchFailed, {
          error_code: "exception",
        });
      } finally {
        if (!fetchAbortRef.current) {
          setSubscriptionLoading(false);
        }
      }
    })();
  }, [userId]);

  useEffect(() => {
    const frameId = requestAnimationFrame(loadSubscription);
    return () => {
      cancelAnimationFrame(frameId);
      fetchAbortRef.current = true;
    };
  }, [loadSubscription]);

  useEffect(() => {
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      loadSubscription();
      void refreshTier();
    });
    return () => appStateSubscription.remove();
  }, [loadSubscription, refreshTier]);

  useEffect(() => {
    let cancelled = false;
    if (userId && supabase) {
      void (async () => {
        try {
          const { data, error } = await supabase
            .from("subscription_payment_events")
            .select("id,event_type,provider_status,reference,amount_pesewas,currency,provider_created_at,created_at")
            .eq("user_id", userId)
            .order("provider_created_at", { ascending: false, nullsFirst: false })
            .order("created_at", { ascending: false })
            .limit(20);
          if (cancelled) return;
          if (error) {
            setPaymentHistoryState({ userId, items: [], unavailable: true });
            return;
          }
          setPaymentHistoryState({ userId, items: (data ?? []) as PaymentHistoryItem[], unavailable: false });
        } catch {
          if (!cancelled) setPaymentHistoryState({ userId, items: [], unavailable: true });
        }
      })();
    }
    return () => { cancelled = true; };
  }, [userId]);

  const getTrialDaysLeft = useCallback((endsAt: string | null) => {
    if (!endsAt) return 0;
    const end = new Date(endsAt);
    const now = new Date();
    const diff = end.getTime() - now.getTime();
    return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  }, []);

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "—";
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  const config = PLAN_CONFIG[effectiveTier];
  const currentPaymentHistoryState = userId && paymentHistoryState?.userId === userId
    ? paymentHistoryState
    : null;
  const paymentHistory = currentPaymentHistoryState?.items ?? [];
  const paymentHistoryLoading = !!userId && !currentPaymentHistoryState;
  const paymentHistoryUnavailable = currentPaymentHistoryState?.unavailable ?? false;
  const billingCycle = subscription?.billingCycle === "yearly" ? "yearly" : subscription?.billingCycle === "quarterly" ? "quarterly" : "monthly";
  const catalogPlan = planCatalog?.plans.find((entry) => entry.tier === effectiveTier);
  const displayedPlanPrice = effectiveTier !== "free" && !isOnTrial
    ? "See payment history"
    : catalogPlan
    ? formatMobilePlanPrice(catalogPlan[billingCycle].amount_pesewas)
    : effectiveTier === "free"
      ? config.price
      : "Price unavailable";
  const PlanIcon = config.icon;
  const trialDaysLeft = getTrialDaysLeft(trialEndsAt);
  const subscriptionDisplayState = getSubscriptionDisplayState({
    status: subscription?.status ?? subscriptionStatus,
    cancelAtPeriodEnd,
    periodEnd: subscription?.currentPeriodEnd,
    paymentPreference: subscription?.paymentPreference,
  });

  const nextUpgrade: UserTier | null =
    effectiveTier === "free"
      ? "budget"
      : effectiveTier === "budget"
        ? "sme"
        : null;

  const handleUpgradePress = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push("/upgrade");
  }, [router]);

  const handleManageCardSubscription = useCallback(async () => {
    if (!supabase || openingProviderManageLink) return;
    setOpeningProviderManageLink(true);
    try {
      const { data, error } = await supabase.functions.invoke("billing-paystack-manage-link", { body: {} });
      if (error || typeof data?.url !== "string") {
        Alert.alert("Could not open billing settings", "Please try again in a moment.");
        return;
      }
      const url = new URL(data.url);
      if (url.protocol !== "https:" || url.hostname !== "paystack.com") {
        Alert.alert("Could not open billing settings", "The billing link could not be verified.");
        return;
      }
      await Linking.openURL(url.toString());
    } catch {
      Alert.alert("Could not open billing settings", "Please try again in a moment.");
    } finally {
      setOpeningProviderManageLink(false);
    }
  }, [openingProviderManageLink]);

  const handlePlanCancellation = useCallback(async (action: "schedule" | "keep_plan") => {
    const client = supabase;
    if (!client || billingActionProcessing) return;
    setBillingActionProcessing(true);
    try {
      const result = await runSubscriptionDowngrade({
        invoke: (name, options) => client.functions.invoke(name, options),
        openUrl: (url) => Linking.openURL(url),
        targetTier: "free",
        action,
      });
      if (result.kind === "provider_opened") {
        Alert.alert(
          "Paystack opened",
          "Your plan has not changed yet. Finish cancellation on Paystack, then return here to check whether it was confirmed.",
        );
        return;
      }
      if (result.kind === "error") {
        Alert.alert(
          action === "keep_plan" ? "Plan not restored" : "Plan has not changed",
          getBillingDowngradeErrorMessage(result.code),
        );
        return;
      }
      await Promise.all([refreshTier(), Promise.resolve(loadSubscription())]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(
        action === "keep_plan" ? "Plan kept" : "Cancellation scheduled",
        action === "keep_plan"
          ? "Your Mobile Money cancellation was removed. Your current plan and payment schedule remain active."
          : `Your plan moves to Free on ${new Date(result.effectiveAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}. Your access and saved data remain until then.`,
      );
    } catch {
      Alert.alert("Plan has not changed", "We couldn't update the cancellation. Refresh your subscription and try again.");
    } finally {
      setBillingActionProcessing(false);
    }
  }, [billingActionProcessing, loadSubscription, refreshTier]);

  const renderFeatureRow = useCallback(
    ({ item: feature }: { item: string }) => (
      <View style={styles.featureRow}>
        <Check
          color={effectiveTier === "free" ? "#6B7280" : "#10B981"}
          size={18}
        />
        <Text
          style={[
            styles.featureText,
            effectiveTier === "free" && { color: "#6B7280" },
          ]}
        >
          {feature}
        </Text>
      </View>
    ),
    [effectiveTier],
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top + (Platform.OS === "ios" ? DEFAULT_STANDARD_HEIGHT : 0) }]}>
      {Platform.OS === "ios" ? <StandardHeader title="Subscription" leading={<BackButton />} centered /> : (
        <View style={styles.headerRow}>
          <BackButton />
          <Text style={styles.headerTitle}>Subscription</Text>
          <View style={{ width: 40 }} />
        </View>
      )}

      {subscriptionLoading ? (
        <View style={styles.inlineNoticeRow}>
          <ActivityIndicator size="small" color="#94A3B8" />
          <Text style={styles.inlineNoticeMuted}>Loading subscription…</Text>
        </View>
      ) : null}
      {subscriptionLoadError ? (
        <View style={styles.inlineNotice}>
          <Text style={styles.inlineNoticeError}>
            Could not load billing details from the server.
          </Text>
          <Text style={styles.inlineNoticeMutedSmall}>{subscriptionLoadError}</Text>
          <PrimaryButton
            onPress={() => {
              loadSubscription();
            }}
            style={styles.subscriptionRetryButton}>
            <Text style={styles.subscriptionRetryLabel}>Try again</Text>
          </PrimaryButton>
        </View>
      ) : null}
      {subscriptionRefreshUnavailable ? (
        <View style={styles.inlineNotice}>
          <Text style={styles.inlineNoticeError}>
            Subscription status could not be refreshed.
          </Text>
          <Text style={styles.inlineNoticeMutedSmall}>
            {isUsingCachedTier
              ? "Showing your last confirmed plan for up to 24 hours and only through its recorded trial, billing, or grace-period end. Reconnect to confirm the current status."
              : "The displayed tier may be out of date. Reconnect and try again before changing plans."}
          </Text>
        </View>
      ) : null}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false} {...headerScrollIndicator}
      >
        {/* Current Plan Card */}
        <Animated.View entering={FadeInDown.duration(400)}>
          <View style={styles.planCard}>
            {/* Glow */}
            {effectiveTier !== "free" && (
              <View
                style={[styles.glow, { backgroundColor: `${config.color}10` }]}
              />
            )}

            {/* Plan Header */}
            <View style={styles.planHeader}>
              <View
                style={[
                  styles.planIconBg,
                  { backgroundColor: config.bgColor },
                ]}
              >
                <PlanIcon color={config.color} size={26} />
              </View>
              <View style={styles.planInfo}>
                <Text style={styles.planName}>{config.name}</Text>
                <Text style={styles.planPrice}>
                  {displayedPlanPrice}
                  {effectiveTier !== "free" && !isOnTrial ? "" : effectiveTier !== "free"
                    ? subscription?.status === "trial"
                      ? " (trial)"
                      : billingCycle === "yearly" ? "/year" : billingCycle === "quarterly" ? "/quarter" : "/month"
                    : "/forever"}
                </Text>
              </View>
              {isOnTrial && (
                <View style={styles.trialBadge}>
                  <Sparkles color="#F59E0B" size={14} />
                  <Text style={styles.trialBadgeText}>TRIAL</Text>
                </View>
              )}
            </View>

            {/* Divider */}
            <View style={styles.divider} />

            {/* Pending Tier Banner */}
            {pendingTier && pendingTierStartDate && (
              <Card tone="warning" padding="sm" style={styles.pendingBanner}>
                <Calendar color="#F59E0B" size={16} />
                <View style={styles.pendingTextWrap}>
                  <Text style={styles.pendingText}>
                    {pendingTier === "free"
                      ? cancelAtPeriodEnd
                        ? "Plan ends"
                        : "Downgrading to Free"
                      : `${pendingTier === "sme" ? "SME Ledger" : "Smart Budget"} starts`}
                  </Text>
                  <Text style={styles.pendingDate}>
                    {formatDate(pendingTierStartDate)}
                  </Text>
                </View>
              </Card>
            )}

            {/* Details */}
            {isOnTrial ? (
              <>
                <DetailRow
                  icon={Clock}
                  label="Trial ends"
                  value={formatDate(trialEndsAt)}
                />
                <DetailRow
                  icon={Calendar}
                  label="Days remaining"
                  value={`${trialDaysLeft} days`}
                  valueColor="#F59E0B"
                />
                <DetailRow
                  icon={Shield}
                  label="During trial"
                  value="Full SME access"
                />
                {pendingTier && pendingTierStartDate && (
                  <DetailRow
                    icon={ChevronRight}
                    label="Paid plan starts"
                    value={`${PLAN_CONFIG[pendingTier as UserTier]?.name} · ${formatDate(pendingTierStartDate)}`}
                    valueColor="#10B981"
                  />
                )}
              </>
            ) : effectiveTier !== "free" ? (
              <>
                <DetailRow
                  icon={Calendar}
                  label={isInGracePeriod ? "Payment due by" : cancelAtPeriodEnd ? "Access until" : "Next billing"}
                  value={formatDate(
                    (isInGracePeriod ? gracePeriodEnd : subscription?.currentPeriodEnd) || trialEndsAt
                  )}
                />
                <DetailRow
                  icon={CreditCard}
                  label="Plan"
                  value={
                    subscription?.status === "trial"
                      ? "Trial"
                      : billingCycle === "yearly" ? "Yearly" : billingCycle === "quarterly" ? "Quarterly" : "Monthly"
                  }
                />
                <DetailRow
                  icon={Shield}
                  label="Status"
                  value={subscriptionDisplayState.label}
                  valueColor={
                    subscriptionDisplayState.label === "Active" || subscriptionDisplayState.label === "Renewing soon"
                      ? "#10B981"
                      : subscriptionDisplayState.label === "In grace period" || subscriptionDisplayState.label === "Payment pending" || subscriptionDisplayState.label === "MoMo renewal due soon" || subscriptionDisplayState.label === "Renewal due soon" || cancelAtPeriodEnd
                        ? "#F59E0B"
                        : "#EF4444"
                  }
                />
                <DetailRow
                  icon={Shield}
                  label="What to do"
                  value={subscriptionDisplayState.recoveryAction}
                />
                {pendingTier && pendingTierStartDate && (
                  <DetailRow
                    icon={ChevronRight}
                    label="Next plan"
                    value={`${PLAN_CONFIG[pendingTier as UserTier]?.name ?? pendingTier} · ${formatDate(pendingTierStartDate)}`}
                    valueColor={pendingTier === "free" ? "#EF4444" : "#F59E0B"}
                  />
                )}
              </>
            ) : (
              <>
                <DetailRow
                  icon={Shield}
                  label="Status"
                  value={subscription?.status || subscriptionStatus
                    ? subscriptionDisplayState.label
                    : "Free tier"}
                  valueColor={subscription?.status === "expired" || subscriptionStatus === "expired" ? "#EF4444" : "#94A3B8"}
                />
                {(subscription?.status || subscriptionStatus) && subscriptionDisplayState.label !== "Active" && (
                  <DetailRow
                    icon={Shield}
                    label="What to do"
                    value={subscriptionDisplayState.recoveryAction}
                  />
                )}
                <DetailRow
                  icon={X}
                  label="Budgeting tools"
                  value="Not included"
                  valueColor="#6B7280"
                />
                <DetailRow
                  icon={X}
                  label="SME Ledger"
                  value="Not included"
                  valueColor="#6B7280"
                />
              </>
            )}

            {/* Action */}
            <View style={styles.planActions}>
              {effectiveTier !== "free" && !isOnTrial && subscription?.paymentPreference === "card" && subscription.hasProviderSubscription ? (
                <Pressable style={styles.actionButton} onPress={handleManageCardSubscription} disabled={openingProviderManageLink}>
                  <Text style={styles.actionButtonText}>{openingProviderManageLink ? "Opening billing settings…" : "Manage card subscription"}</Text>
                </Pressable>
              ) : null}
              {effectiveTier !== "free" && !isOnTrial ? (
                <Pressable
                  style={styles.actionButton}
                  onPress={handleUpgradePress}
                >
                  <Text style={styles.actionButtonText}>
                    {cancelAtPeriodEnd ? "Review Plan" : "Change Plan"}
                  </Text>
                </Pressable>
              ) : isOnTrial ? (
                (
                  <PrimaryButton onPress={handleUpgradePress}>
                  <Text style={styles.primaryButtonText}>{trialDaysLeft <= 5 ? "Choose a Plan" : "Check out our plans"}</Text>
                    <ArrowRight color="#020617" size={18} />
                  </PrimaryButton>
                )
              ) : (
                <PrimaryButton onPress={handleUpgradePress}>
                  <Text style={styles.primaryButtonText}>Upgrade Now</Text>
                  <ArrowRight color="#020617" size={18} />
                </PrimaryButton>
              )}
              {effectiveTier !== "free" && !isOnTrial && cancelAtPeriodEnd && pendingTier === "free" ? (
                <Pressable
                  style={styles.actionButton}
                  onPress={() => void handlePlanCancellation("keep_plan")}
                  disabled={billingActionProcessing}
                >
                  <Text style={styles.actionButtonText}>
                    {billingActionProcessing ? "Updating plan…" : "Keep my plan"}
                  </Text>
                </Pressable>
              ) : null}
              {effectiveTier !== "free" && !isOnTrial && !cancelAtPeriodEnd && subscription?.status !== "trial" ? (
                <Pressable
                  style={styles.actionButton}
                  onPress={() => setCancelPlanConfirmationVisible(true)}
                  disabled={billingActionProcessing || subscriptionLoading}
                >
                  <Text style={styles.actionButtonText}>
                    {isInGracePeriod ? "Stop my plan" : "Cancel plan"}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(150).duration(400)}>
          <Text style={styles.sectionTitle}>Payment history</Text>
          <Card style={styles.featuresCard}>
            {paymentHistoryLoading ? (
              <View style={styles.inlineNoticeRow}>
                <ActivityIndicator size="small" color="#94A3B8" />
                <Text style={styles.inlineNoticeMuted}>Loading payments…</Text>
              </View>
            ) : paymentHistoryUnavailable ? (
              <Text style={styles.inlineNoticeMuted}>Payment history is temporarily unavailable.</Text>
            ) : paymentHistory.length === 0 ? (
              <Text style={styles.inlineNoticeMuted}>No payment records yet.</Text>
            ) : paymentHistory.map((item) => (
              <View key={item.id} style={styles.paymentHistoryRow}>
                <View style={styles.paymentHistoryIcon}>
                  <CreditCard color="#10B981" size={16} />
                </View>
                <View style={styles.paymentHistoryDetails}>
                  <Text style={styles.paymentHistoryTitle}>{paymentHistoryLabel(item.event_type)}</Text>
                  <Text style={styles.paymentHistoryMeta}>
                    {formatDate(item.provider_created_at ?? item.created_at)}
                    {item.reference ? ` · Ref ${item.reference.slice(-8)}` : ""}
                  </Text>
                </View>
                <Text style={styles.paymentHistoryAmount}>
                  {item.amount_pesewas == null ? paymentStatusLabel(item.provider_status) :
                    new Intl.NumberFormat("en-GH", { style: "currency", currency: item.currency === "GHS" ? "GHS" : "GHS", maximumFractionDigits: 2 }).format(item.amount_pesewas / 100)}
                </Text>
              </View>
            ))}
          </Card>
        </Animated.View>

        {/* Your Features */}
        <Animated.View entering={FadeInDown.delay(100).duration(400)}>
          <Text style={styles.sectionTitle}>Your Features</Text>
          <Card style={styles.featuresCard}>
            <FlashList
              data={config.features}
              scrollEnabled={false}
              nestedScrollEnabled
              keyExtractor={(item, index) => `${effectiveTier}-${index}-${item}`}
              extraData={effectiveTier}
              renderItem={renderFeatureRow}
            />
          </Card>
        </Animated.View>

        {/* Upgrade Nudge (if not on highest tier) */}
        {nextUpgrade && (
          <Animated.View entering={FadeInDown.delay(200).duration(400)}>
            <PrimaryButton
              onPress={handleUpgradePress}
            >
              <View style={styles.nudgeContent}>
                <Sparkles color="#F59E0B" size={22} />
                <View style={styles.nudgeText}>
                  <Text style={styles.nudgeTitle}>
                    {nextUpgrade === "budget"
                      ? "Unlock budgeting tools"
                      : "Upgrade to SME Ledger"}
                  </Text>
                  <Text style={styles.nudgeSubtitle}>
                    {nextUpgrade === "budget"
                      ? "Track spending, manage debt, get insights"
                      : "Business finance suite with VAT tracking"}
                  </Text>
                </View>
              </View>
              <ArrowRight color="#F59E0B" size={20} />
            </PrimaryButton>
          </Animated.View>
        )}
      </ScrollView>
      <CancelPlanDialog
        visible={cancelPlanConfirmationVisible}
        paymentPreference={subscription?.paymentPreference ?? null}
        effectiveDate={isInGracePeriod
          ? subscription?.gracePeriodEnd ?? gracePeriodEnd
          : subscription?.currentPeriodEnd ?? null}
        isInGracePeriod={isInGracePeriod}
        loading={billingActionProcessing}
        onClose={() => setCancelPlanConfirmationVisible(false)}
        onConfirm={() => {
          setCancelPlanConfirmationVisible(false);
          void handlePlanCancellation("schedule");
        }}
      />
    </View>
  );
}

// ─── Helper Components ─────────────────────────────────────────────────

function DetailRow({
  icon: Icon,
  label,
  value,
  valueColor,
}: {
  icon: typeof Shield;
  label: string;
  value: string;
  valueColor?: string;
}) {
  return (
    <View
      style={styles.detailRow}
      accessible
      accessibilityLabel={`${label}: ${value}`}
    >
      <Icon color="#6B7280" size={16} />
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={[styles.detailValue, valueColor && { color: valueColor }]}>
        {value}
      </Text>
    </View>
  );
}

function paymentHistoryLabel(eventType: string): string {
  if (eventType === "charge.success") return "Payment received";
  if (eventType === "invoice.payment_failed") return "Recurring payment failed";
  if (eventType.startsWith("refund.")) return "Refund update";
  if (eventType.startsWith("charge.dispute.")) return "Dispute update";
  return "Payment update";
}

function paymentStatusLabel(status: string | null): string {
  switch (status) {
    case "success":
    case "processed":
    case "resolved": return "Complete";
    case "pending": return "Pending";
    case "processing": return "Processing";
    case "failed": return "Failed";
    case "open": return "Under review";
    default: return "Updated";
  }
}

// ─── Styles ─────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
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
  },
  inlineNotice: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  inlineNoticeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  subscriptionRetryButton: {
    marginTop: 12,
    alignSelf: "flex-start",
    minHeight: 44,
    paddingHorizontal: 20,
  },
  subscriptionRetryLabel: {
    color: "#020617",
    fontFamily: "Figtree-SemiBold",
    fontSize: 15,
  },
  inlineNoticeMuted: {
    color: "#94a3b8",
    fontSize: 14,
  },
  inlineNoticeMutedSmall: {
    color: "#64748b",
    fontSize: 12,
    marginTop: 4,
  },
  inlineNoticeError: {
    color: "#f87171",
    fontSize: 14,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 60,
  },

  // Plan Card
  planCard: {
    backgroundColor: "rgba(18,22,33,0.9)",
    borderRadius: 32,
    padding: 24,
    borderWidth: 1.5,
    borderColor: "rgba(16,185,129,0.25)",
    overflow: "hidden",
    marginTop: 8,
  },
  glow: {
    position: "absolute",
    top: -40,
    right: -40,
    width: 160,
    height: 160,
    borderRadius: 80,
    opacity: 0.6,
  },
  planHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  planIconBg: {
    width: 52,
    height: 52,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
  },
  planInfo: {
    flex: 1,
  },
  planName: {
    color: "white",
    fontSize: 20,
    fontWeight: "700",
  },
  planPrice: {
    color: "#94A3B8",
    fontSize: 14,
    marginTop: 2,
  },
  trialBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(245,158,11,0.15)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  trialBadgeText: {
    color: "#F59E0B",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  divider: {
    height: 1,
    backgroundColor: "rgba(255,255,255,0.06)",
    marginVertical: 16,
  },

  // Details
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },
  detailLabel: {
    color: "#94A3B8",
    fontSize: 14,
    flex: 1,
  },
  detailValue: {
    color: "white",
    fontSize: 14,
    fontWeight: "600",
  },

  // Actions
  planActions: {
    marginTop: 8,
  },
  actionButton: {
    backgroundColor: "rgba(16,185,129,0.15)",
    borderRadius: 18,
    paddingVertical: 14,
    alignItems: "center",
  },
  actionButtonText: {
    color: "#10B981",
    fontSize: 15,
    fontWeight: "600",
  },
  primaryButtonText: {
    color: "#020617",
    fontSize: 15,
    fontWeight: "600",
  },

  // Section
  sectionTitle: {
    color: "#94A3B8",
    fontSize: 13,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginTop: 24,
    marginBottom: 12,
  },

  // Features Card
  featuresCard: { gap: 14 },
  featureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  featureText: {
    color: "#D1D5DB",
    fontSize: 14,
  },
  paymentHistoryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  paymentHistoryIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(16,185,129,0.1)",
  },
  paymentHistoryDetails: { flex: 1 },
  paymentHistoryTitle: { color: "#E5E7EB", fontSize: 13, fontWeight: "600" },
  paymentHistoryMeta: { color: "#6B7280", fontSize: 11, marginTop: 3 },
  paymentHistoryAmount: { color: "#D1D5DB", fontSize: 12, fontWeight: "600" },

  // Nudge Card
  nudgeCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(245,158,11,0.08)",
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: "rgba(245,158,11,0.2)",
    marginTop: 16,
  },
  nudgeContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    flex: 1,
  },
  nudgeText: {
    flex: 1,
  },
  nudgeTitle: {
    color: "#020617",
    fontSize: 15,
    fontWeight: "600",
  },
  nudgeSubtitle: {
    color: "#022C22",
    fontSize: 13,
    marginTop: 2,
  },

  // Pending Tier Banner
  pendingBanner: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12 },
  pendingTextWrap: {
    flex: 1,
  },
  pendingText: {
    color: "#F59E0B",
    fontSize: 14,
    fontWeight: "600",
  },
  pendingDate: {
    color: "#D97706",
    fontSize: 13,
    marginTop: 2,
  },

  // Choose Later (trial > 10 days)
  chooseLaterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.03)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
  },
  chooseLaterText: {
    color: "#6B7280",
    fontSize: 13,
    flex: 1,
    lineHeight: 18,
  },
});
