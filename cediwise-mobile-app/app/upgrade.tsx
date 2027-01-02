/**
 * Upgrade Screen
 * Paystack in-app WebView (PaystackPop) for subscription payment.
 * Card and Mobile Money use this route's provider so the checkout modal stays route-scoped.
 */

import { BackButton } from "@/components/BackButton";
import { StandardHeader } from "@/components/CediWiseHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import { CancelPlanDialog } from "@/components/CancelPlanDialog";
import { useTierContext } from "@/contexts/TierContext";
import { useAuth } from "@/hooks/useAuth";
import { useAppToast } from "@/hooks/useAppToast";
import { supabase } from "@/utils/supabase";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  parsePendingPaystackCheckout,
  paystackCheckoutRecoveryKey,
  startPaystackCheckoutRecoveryAttempt,
} from "@/utils/paystackCheckoutRecovery";
import { getPaystackPublicKey, paystackPayerEmail } from "@/utils/paystack";
import {
  getBillingDowngradeErrorMessage,
} from "@/utils/billingDowngradeErrors";
import { runSubscriptionDowngrade } from "@/utils/subscriptionDowngradeFlow";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  Check,
  Clock,
  Crown,
  Shield,
  Zap,
} from "lucide-react-native";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { getPostHogOptional } from "@/utils/analytics/posthogClientRef";
import { log } from "@/utils/logger";
import { reportError } from "@/utils/telemetry";
import { waitForSubscriptionAfterPayment } from "@/utils/subscriptionSync";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, Linking, Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PaystackProvider, usePaystack } from "react-native-paystack-webview";
import { FlashList } from "@shopify/flash-list";
import { Card } from "@/components/Card";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { useMobilePlanCatalog } from "@/hooks/useMobilePlanCatalog";
import { useConnectivity } from "@/hooks/useConnectivity";
import { bundledPlanPrice, formatMobilePlanPrice, isChargeQuoteCompatible } from "@/utils/planCatalog";
import { canStartPaidCheckout } from "@/utils/planCatalogFreshness";
import {
  canClearPriceConfirmationAfterCheckout,
  getConfirmationPlanRowKey,
  getPriceQuotePaymentMethod,
  getSecondaryConfirmationAction,
  isPaystackManagedCardChangeError,
  isRestorablePriceConfirmation,
  priceQuoteMatchesPaymentMethod,
  shouldRestorePendingConfirmation,
  shouldShowRestoredConfirmation,
} from "@/utils/billingConfirmation";

type PlanKey = "free_tier" | "budget_monthly" | "budget_quarterly" | "budget_yearly" | "sme_monthly" | "sme_quarterly" | "sme_yearly";
type BillingCycle = "monthly" | "quarterly" | "yearly";
type PayMethod = "momo" | "card";
const PLAN_KEY_SET = new Set<PlanKey>([
  "free_tier", "budget_monthly", "budget_quarterly", "budget_yearly", "sme_monthly", "sme_quarterly", "sme_yearly",
]);

/** Search tag for device logs when debugging Paystack + cadence issues */
const CHECKOUT_DEBUG = "[upgrade-paystack]";

type LastCheckoutDebug = {
  attemptId: number;
  billingCycle: BillingCycle;
  serverCadence: BillingCycle;
  planKey: PlanKey;
  metaPlanKey: string;
  amountGhs: number;
  quoteKind?: string;
  /** From quote `pending_billing_cycle_after` when proration schedules a cadence switch */
  expectedPendingBillingCycleAfter?: BillingCycle;
  payMethod: PayMethod;
  openedAt: number;
  /** Unique per checkout — required because react-native-paystack-webview reuses one fallback ref for life of provider */
  paystackReference?: string;
};

type UpgradeCheckoutQuote = {
  ok?: boolean; error?: string; kind?: string; amount_ghs?: number; amount_pesewas?: number;
  plan_key?: string; checkout_reference?: string; expires_at?: string; period_end?: string; message?: string;
  pending_billing_cycle_after?: string; paystack_plan_code?: string; confirmation_reference?: string;
  next_amount_ghs?: number; next_amount_pesewas?: number; pending_billing_cycle?: string; reason?: string;
};

type UpgradeScreenContentProps = {
  payMethod: PayMethod;
  setPayMethod: (m: PayMethod) => void;
};

interface PlanOption {
  key: PlanKey;
  name: string;
  price: string;
  period: string;
  description: string;
  features: string[];
  icon: typeof Zap;
  recommended?: boolean;
}

const PLANS: PlanOption[] = [
  {
    key: "free_tier",
    name: "Free",
    price: "GHS 0",
    period: "/forever",
    description: "Personal tax tools",
    features: [
      "Basic income tax calculator",
      "Paycheck breakdown",
      "Tier 1, 2, 3 GRA rates",
      "Limited offline access",
    ],
    icon: Shield,
  },
  {
    key: "budget_monthly",
    name: "Smart Budget",
    price: bundledPlanPrice("budget", "monthly"),
    period: "/month",
    description: "Budgeting, debt & insights",
    features: [
      "Everything in Free",
      "Autopilot that logs your regular bills",
      "Smart budgeting & progress bars",
      "Debt dashboard & payoff plans",
      "Recurring expenses & insights",
      "Interactive charts & graphs",
    ],
    icon: Zap,
    recommended: true, // Most Popular
  },
  {
    key: "sme_monthly",
    name: "SME Ledger",
    price: bundledPlanPrice("sme", "monthly"),
    period: "/month",
    description: "Business finance suite",
    features: [
      "Everything in Smart Budget",
      "Sales & expenses ledger",
      "Automatic 20% VAT calculations",
      "GHS 750k registration monitor",
      "Monthly business reports",
      "CSV export for accountants",
    ],
    icon: Crown,
  },
];

function UpgradeScreenContent({
  payMethod,
  setPayMethod,
}: UpgradeScreenContentProps) {
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { user } = useAuth();
  const userId = user?.id;
  const userEmail = user?.email;
  const router = useRouter();
  const params = useLocalSearchParams<{ planKey?: string | string[] }>();
  const requestedPlanKey = Array.isArray(params.planKey) ? params.planKey[0] : params.planKey;
  const insets = useSafeAreaInsets();
  const {
    tier: currentTier,
    isOnTrial,
    trialEndsAt,
    pendingTier,
    pendingTierStartDate,
    refreshTier,
    isInGracePeriod,
    gracePeriodEnd,
    billingCycle: serverBillingCycle,
    pendingBillingCycle,
  } = useTierContext();
  const { showSuccess, showError, showInfo } = useAppToast();

  /** Actual invoice cadence from the server (toggle must match for “Current plan”). */
  const serverCadence: BillingCycle =
    serverBillingCycle === "yearly" || serverBillingCycle === "quarterly" || serverBillingCycle === "monthly"
      ? serverBillingCycle
      : "monthly";

  const [billingCycle, setBillingCycle] = useState<BillingCycle>(() =>
    requestedPlanKey && PLAN_KEY_SET.has(requestedPlanKey as PlanKey)
      ? (requestedPlanKey.endsWith("_yearly") ? "yearly" : requestedPlanKey.endsWith("_quarterly") ? "quarterly" : "monthly")
      : serverBillingCycle === "yearly" || serverBillingCycle === "quarterly" || serverBillingCycle === "monthly"
        ? serverBillingCycle
        : "monthly"
  );
  const [isProcessing, setIsProcessing] = useState(false);
  const [isWaitingForBillingSync, setIsWaitingForBillingSync] = useState(false);
  const [cancelPlanConfirmationVisible, setCancelPlanConfirmationVisible] = useState(false);
  const [billingConfirmation, setBillingConfirmation] = useState<
    | { kind: "cadence"; userId: string; planKey: string; amountPesewas: number; cadence: BillingCycle; amountGhs: number }
    | { kind: "price"; userId: string; planKey: string; quote: UpgradeCheckoutQuote }
    | { kind: "credit"; userId: string; reference: string; cadence: string; amountGhs: number }
    | null
  >(null);
  const [billingConfirmationVisible, setBillingConfirmationVisible] = useState(false);
  const dismissBillingConfirmation = useCallback((confirmation: NonNullable<typeof billingConfirmation>) => {
    setBillingConfirmationVisible(false);
    if (confirmation.kind === "cadence") {
      setBillingConfirmation(null);
      return;
    }
    const reference = confirmation.kind === "price" ? confirmation.quote.checkout_reference : confirmation.reference;
    if (typeof reference === "string") {
      void AsyncStorage.setItem(`cediwise:billing-confirmation-dismissed:${confirmation.userId}`, reference)
        .catch((error) => log.warn("Could not persist billing confirmation dismissal", error));
    }
  }, []);
  const [cancelPlanDetails, setCancelPlanDetails] = useState<{
    paymentPreference: string | null;
    currentPeriodEnd: string | null;
    gracePeriodEnd: string | null;
  }>({ paymentPreference: null, currentPeriodEnd: null, gracePeriodEnd: null });
  const {
    catalog: planCatalog,
    isFresh: isPlanCatalogFresh,
    isRefreshing: isPlanCatalogRefreshing,
    lastRefreshFailed: didPlanCatalogRefreshFail,
    refresh: refreshPlanCatalog,
    markStale: markPlanCatalogStale,
  } = useMobilePlanCatalog();
  const { isConnected } = useConnectivity();
  const paystack = usePaystack();
  const lastCheckoutPlanKeyRef = useRef<PlanKey | null>(null);
  const checkoutAttemptRef = useRef(0);
  const lastCheckoutDebugRef = useRef<LastCheckoutDebug | null>(null);
  /** After user taps Monthly/Quarterly, stop mirroring server (avoids refreshTier resetting the pill). */
  const billingCycleTouchedRef = useRef(!!requestedPlanKey && PLAN_KEY_SET.has(requestedPlanKey as PlanKey));

  useEffect(() => {
    if (isConnected === false) {
      markPlanCatalogStale();
    } else if (isConnected === true) {
      void refreshPlanCatalog();
    }
  }, [isConnected, markPlanCatalogStale, refreshPlanCatalog]);

  useEffect(() => {
    const client = supabase;
    if (!userId || !client) {
      setCancelPlanDetails({ paymentPreference: null, currentPeriodEnd: null, gracePeriodEnd: null });
      return;
    }

    let active = true;
    void client.from("subscriptions")
      .select("payment_preference, current_period_end, grace_period_end")
      .eq("user_id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setCancelPlanDetails({ paymentPreference: null, currentPeriodEnd: null, gracePeriodEnd: null });
          reportError(new Error("Could not load cancellation details"), {
            feature: "billing",
            operation: "load_cancellation_details",
            extra: { code: error.code },
          });
          return;
        }
        setCancelPlanDetails({
          paymentPreference: data?.payment_preference ?? null,
          currentPeriodEnd: data?.current_period_end ?? null,
          gracePeriodEnd: data?.grace_period_end ?? null,
        });
      });

    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    if (!userId || !shouldRestorePendingConfirmation(userId, billingConfirmation?.userId ?? null)) return;
    let active = true;
    const creditKey = `cediwise:billing-credit-upgrade:${userId}`;
    const priceKey = `cediwise:billing-price-reconfirmation:${userId}`;
    const dismissedKey = `cediwise:billing-confirmation-dismissed:${userId}`;
    void Promise.all([
      AsyncStorage.getItem(creditKey), AsyncStorage.getItem(priceKey), AsyncStorage.getItem(dismissedKey),
    ]).then(async ([creditRaw, priceRaw, dismissedReference]) => {
      if (!active) return;
      if (!creditRaw && !priceRaw) return;
      let dismissed = dismissedReference;
      if (priceRaw) {
        let savedPrice: unknown;
        try {
          savedPrice = JSON.parse(priceRaw);
        } catch (error) {
          log.warn("Could not parse pending price confirmation", error);
        }
        if (isRestorablePriceConfirmation(savedPrice, Date.now())) {
          setBillingConfirmation({ kind: "price", userId, planKey: savedPrice.planKey, quote: savedPrice.quote as UpgradeCheckoutQuote });
          setBillingConfirmationVisible(shouldShowRestoredConfirmation(savedPrice.quote.checkout_reference, dismissed));
          return;
        }
        await AsyncStorage.removeItem(priceKey);
        if (savedPrice && typeof savedPrice === "object") {
          const savedQuote = (savedPrice as { quote?: { checkout_reference?: unknown } }).quote;
          if (typeof savedQuote?.checkout_reference === "string" && savedQuote.checkout_reference === dismissed) {
            await AsyncStorage.removeItem(dismissedKey);
            dismissed = null;
          }
        }
      }
      if (!active) return;
      if (creditRaw) {
        try {
          const saved = JSON.parse(creditRaw) as { reference?: unknown; cadence?: unknown; amountGhs?: unknown };
          if (typeof saved.reference === "string" && typeof saved.cadence === "string" &&
            typeof saved.amountGhs === "number" && Number.isFinite(saved.amountGhs) && saved.amountGhs > 0) {
            setBillingConfirmation({ kind: "credit", userId, reference: saved.reference, cadence: saved.cadence, amountGhs: saved.amountGhs });
            setBillingConfirmationVisible(shouldShowRestoredConfirmation(saved.reference, dismissed));
          }
        } catch (error) {
          log.warn("Could not recover pending credit confirmation", error);
        }
      }
    }).catch((error) => log.warn("Could not read pending billing confirmation", error));
    return () => { active = false; };
  }, [billingConfirmation?.userId, userId]);

  useEffect(() => {
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void refreshTier();
        markPlanCatalogStale();
        if (isConnected === true) void refreshPlanCatalog();
      }
    });
    return () => appStateSubscription.remove();
  }, [isConnected, markPlanCatalogStale, refreshPlanCatalog, refreshTier]);

  const displayPlans = useMemo(() => PLANS.map((plan) => {
    if (plan.key === "free_tier" || !planCatalog) return plan;
    const tier = plan.key.startsWith("sme_") ? "sme" : "budget";
    const remote = planCatalog.plans.find((entry) => entry.tier === tier);
    if (!remote) return plan;
    const billing = remote[billingCycle];
    return {
      ...plan,
      name: remote.name,
      description: remote.description,
      features: remote.features,
      price: formatMobilePlanPrice(billing.amount_pesewas),
    };
  }), [billingCycle, planCatalog]);

  useEffect(() => {
    if (billingCycleTouchedRef.current) return;
    if (serverBillingCycle === "monthly" || serverBillingCycle === "quarterly" || serverBillingCycle === "yearly") {
      const updateFrame = requestAnimationFrame(() => setBillingCycle(serverBillingCycle));
      return () => cancelAnimationFrame(updateFrame);
    }
    return undefined;
  }, [serverBillingCycle]);

  const toggleBilling = (cycle: BillingCycle) => {
    if (billingCycle !== cycle) {
      billingCycleTouchedRef.current = true;
      log.info(`${CHECKOUT_DEBUG} billing toggle`, {
        from: billingCycle,
        to: cycle,
        serverCadence,
      });
      setBillingCycle(cycle);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  };

  const getPrice = (plan: PlanOption) => {
    if (plan.key === "free_tier") return "GHS 0";
    const tier = plan.key.startsWith("sme_") ? "sme" : "budget";
    const remote = planCatalog?.plans.find((entry) => entry.tier === tier);
    if (remote) {
      const billing = remote[billingCycle];
      return formatMobilePlanPrice(billing.amount_pesewas);
    }
    return "Price unavailable";
  };

  const getPeriod = (plan: PlanOption) => {
    if (plan.key === "free_tier") return "/forever";
    return billingCycle === "yearly" ? "/year" : billingCycle === "monthly" ? "/month" : "/quarter";
  };

  const [trialDaysLeft, setTrialDaysLeft] = useState(0);
  useEffect(() => {
    const updateTrialDaysLeft = () => {
      const normalized = trialEndsAt?.includes(" ") ? trialEndsAt.replace(" ", "T") : trialEndsAt;
      const endMs = normalized ? Date.parse(normalized) : Number.NaN;
      const remaining = isOnTrial && Number.isFinite(endMs)
        ? Math.max(0, Math.ceil((endMs - Date.now()) / (1000 * 60 * 60 * 24)))
        : 0;
      setTrialDaysLeft(remaining);
    };
    const frameId = requestAnimationFrame(updateTrialDaysLeft);
    const intervalId = setInterval(updateTrialDaysLeft, 60_000);
    return () => {
      cancelAnimationFrame(frameId);
      clearInterval(intervalId);
    };
  }, [isOnTrial, trialEndsAt]);
  const showTrialButtons = !isOnTrial || trialDaysLeft <= 5;

  const onPaymentSuccess = useCallback(
    async (_res: unknown, planKey: PlanKey) => {
      const meta = lastCheckoutDebugRef.current;
      log.info(`${CHECKOUT_DEBUG} onPaymentSuccess`, {
        planKey,
        lastAttempt: meta?.attemptId ?? null,
        elapsedSinceOpenMs: meta ? Date.now() - meta.openedAt : null,
      });
      if (planKey === "free_tier") return;
      if (!supabase || !userId) {
        showError("Session", "Sign in again to continue.");
        return;
      }
      const billingClient = supabase;

      const targetTier = planKey.includes("sme") ? "sme" : "budget";
      setIsProcessing(true);
      setIsWaitingForBillingSync(true);
      let recoveryConfirmed = false;
      let reconciliationRequired = false;

      try {
        let lastRecoveryAttemptAt = 0;
        let recoveryPromise: Promise<void> | null = null;
        const recoverCheckout = async () => {
          if (reconciliationRequired) return;
          const checkoutReference = meta?.paystackReference;
          if (!checkoutReference?.startsWith("cedi_")) return;
          const checkoutAttemptId = meta?.attemptId;
          const checkoutOpenedAt = meta?.openedAt ?? Date.now();
          if (recoveryPromise) return recoveryPromise;
          lastRecoveryAttemptAt = Date.now();
          try {
            const recoveryKey = paystackCheckoutRecoveryKey(userId, checkoutReference);
            const previous = parsePendingPaystackCheckout(await AsyncStorage.getItem(recoveryKey));
            const pending = previous ?? {
              reference: checkoutReference,
              createdAt: new Date(checkoutOpenedAt).toISOString(),
            };
            await AsyncStorage.setItem(recoveryKey, JSON.stringify(startPaystackCheckoutRecoveryAttempt(pending)));
          } catch {
            log.warn(`${CHECKOUT_DEBUG} could not persist the checkout recovery attempt`, {
              attemptId: checkoutAttemptId,
            });
          }
          recoveryPromise = (async () => {
            try {
              const { data, error: recoveryError } = await billingClient.functions.invoke("paystack-momo-status", {
                body: { reference: checkoutReference },
              });
              if (recoveryError) {
                log.warn(`${CHECKOUT_DEBUG} server-side payment recovery request failed`, {
                  attemptId: checkoutAttemptId,
                });
              } else if (data?.outcome === "success" && data.reference === checkoutReference) {
                recoveryConfirmed = true;
                await AsyncStorage.removeItem(paystackCheckoutRecoveryKey(userId, checkoutReference));
              } else if (data?.outcome === "failed" && data.reference === checkoutReference) {
                await AsyncStorage.removeItem(paystackCheckoutRecoveryKey(userId, checkoutReference));
              } else if (data?.outcome === "reconciliation_required" && data.reference === checkoutReference) {
                reconciliationRequired = true;
                await AsyncStorage.removeItem(paystackCheckoutRecoveryKey(userId, checkoutReference));
              }
            } catch {
              log.warn(`${CHECKOUT_DEBUG} server-side payment recovery request failed`, {
                attemptId: checkoutAttemptId,
              });
            }
          })();
          try { await recoveryPromise; } finally { recoveryPromise = null; }
        };
        await recoverCheckout();

        if (!reconciliationRequired) {
          await waitForSubscriptionAfterPayment(
            billingClient,
            userId,
            targetTier,
            {
              timeoutMs: 120_000,
              onTick: () => {
                if (Date.now() - lastRecoveryAttemptAt >= 15_000) void recoverCheckout();
                void refreshTier();
              },
              expectedPendingBillingCycleAfter: meta?.expectedPendingBillingCycleAfter,
            }
          );
        }
        if (!recoveryConfirmed) await recoverCheckout();
        await refreshTier();
        if (recoveryConfirmed) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          showSuccess(
            "Success!",
            isOnTrial
              ? "Your paid plan starts after your trial ends."
              : "Plan upgraded!"
          );
          router.back();
        } else {
          showInfo(
            reconciliationRequired ? "Payment received; review pending" : "Still updating",
            reconciliationRequired
              ? "Your payment was verified and sent for review because its checkout had been released. The payment reference is saved for our billing support team."
              : "If your plan does not change shortly, pull to refresh or reopen the app."
          );
        }
      } catch (err) {
        reportError(err, {
          feature: "billing",
          operation: "paystack_checkout_subscription_sync",
          extra: { planKey },
        });
        log.warn("Subscription sync after Paystack checkout:", err);
        if (recoveryConfirmed) {
          try { await refreshTier(); } catch { /* Exact server-side charge confirmation remains authoritative. */ }
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          showSuccess(
            "Success!",
            isOnTrial
              ? "Your paid plan starts after your trial ends."
              : "Plan upgraded!"
          );
          router.back();
        } else {
          showInfo(
            reconciliationRequired ? "Payment received; review pending" : "Couldn’t verify subscription",
            reconciliationRequired
              ? "Your payment was verified and sent for review because its checkout had been released. The payment reference is saved for our billing support team."
              : "We couldn’t reach our servers to confirm your plan. If you were charged, reopen the app to retry verification.",
          );
        }
      } finally {
        setIsWaitingForBillingSync(false);
        setIsProcessing(false);
      }
    },
    [
      userId,
      isOnTrial,
      refreshTier,
      showSuccess,
      showInfo,
      showError,
      router,
    ]
  );

  const onPaymentCancel = useCallback(() => {
    const meta = lastCheckoutDebugRef.current;
    const elapsedMs = meta ? Date.now() - meta.openedAt : null;
    log.warn(`${CHECKOUT_DEBUG} onPaymentCancel — Paystack UI dismissed without success`, {
      elapsedMs,
      ...meta,
    });
    setIsProcessing(false);
    getPostHogOptional()?.capture(ANALYTICS_EVENTS.paystackCheckoutCancelled, {
      stage: "user_cancelled",
      elapsedMs,
      attemptId: meta?.attemptId ?? null,
    });
  }, []);

  const resolvePaidPlanKey = useCallback(
    (plan: PlanOption, cadence: BillingCycle = billingCycle): PlanKey | null => {
      if (plan.key === "free_tier") return null;
      return plan.key.replace("monthly", cadence) as PlanKey;
    },
    [billingCycle]
  );

  const handleCheckoutPlan = useCallback(
    async (plan: PlanOption, acceptedQuote?: UpgradeCheckoutQuote, checkoutCadence: BillingCycle = billingCycle): Promise<boolean> => {
      if (plan.key === "free_tier") {
        router.back();
        return false;
      }
      if (!canStartPaidCheckout({
        hasCatalog: !!planCatalog,
        isFresh: isPlanCatalogFresh,
        isConnected,
      })) {
        showError("Connection required", "Connect to the internet and wait for current pricing before continuing.");
        return false;
      }
      if (!userId || !supabase) return false;

      const planKey = resolvePaidPlanKey(plan, checkoutCadence);
      if (!planKey) return false;

      checkoutAttemptRef.current += 1;
      const attemptId = checkoutAttemptRef.current;
      log.info(`${CHECKOUT_DEBUG} handleCheckoutPlan start`, {
        attemptId,
        planRowKey: plan.key,
        resolvedPlanKey: planKey,
        billingCycle: checkoutCadence,
        serverCadence,
        payMethod,
        billingCycleTouched: billingCycleTouchedRef.current,
      });

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setIsProcessing(true);

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        if (!token) {
          log.warn(`${CHECKOUT_DEBUG} abort: no session token`, { attemptId, planKey });
          showError("Session expired", "Sign in again to pay.");
          return false;
        }

        const { data: quote, error: quoteErr } = acceptedQuote
          ? { data: acceptedQuote, error: null }
          : await supabase.functions.invoke(
            "billing-upgrade-quote",
            {
              body: { target_plan_key: planKey, checkout_protocol: "server_reference_v1", payment_method: payMethod },
              headers: { Authorization: `Bearer ${token}` },
            }
          );

        // Refusals arrive as non-2xx; their code is in the response body.
        const refusal = quoteErr
          ? await (quoteErr as { context?: Response }).context?.json().catch(() => null)
          : null;
        if (quoteErr && !refusal?.error) {
          log.warn(`${CHECKOUT_DEBUG} quote invoke error`, {
            attemptId,
            planKey,
            message: quoteErr.message,
          });
          reportError(quoteErr, {
            feature: "billing",
            operation: "billing_upgrade_quote",
            extra: { planKey },
          });
          showError("Couldn't load the price", quoteErr.message || "Could not load price.");
          return false;
        }

        const q = (refusal ? { ...refusal, ok: false } : quote) as UpgradeCheckoutQuote;

        log.info(`${CHECKOUT_DEBUG} quote response`, {
          attemptId,
          planKey,
          ok: q?.ok,
          error: q?.error,
          kind: q?.kind,
          amount_ghs: q?.amount_ghs,
          plan_key: q?.plan_key,
          has_period_end: !!q?.period_end,
        });

        if (!q?.ok) {
          log.warn(`${CHECKOUT_DEBUG} abort: quote not ok`, {
            attemptId,
            planKey,
            error: q?.error,
          });
          if (q.error === "already_on_plan") {
            showInfo("Current plan", "You’re already on this plan and billing cadence.");
          } else if (q.error === "app_update_required") {
            showError("Update required", "Update CediWise before starting a payment.");
          } else if (q.error === "checkout_already_pending" || q.error === "trial_payment_already_scheduled") {
            showInfo("Payment already in progress", "Wait for your current payment or trial plan to be confirmed before starting another checkout.");
          } else if (q.error === "no_charge_upgrade_requires_momo") {
            showInfo("Choose Mobile Money", "This upgrade has no amount due today and can be confirmed through your current Mobile Money plan.");
          } else if (q.error === "card_subscription_active") {
            showError(
              "Card subscription still active",
              "Cancel your card subscription before making a new payment, so you are not charged twice.",
            );
          } else if (q.error === "card_subscription_unverified") {
            showError("Could not check your card plan", "Try again in a moment. You have not been charged.");
          } else if (q.error === "card_renewal_price_mismatch") {
            showError("Card renewal unavailable", "This renewal price does not match Paystack’s recurring card plan. Choose Mobile Money to keep this price, or contact support.");
          } else if (isPaystackManagedCardChangeError(q.error)) {
            try {
              const { data: manage, error: manageError } = await supabase.functions.invoke("billing-paystack-manage-link", { body: {} });
              const manageUrl = typeof manage?.url === "string" ? new URL(manage.url) : null;
              if (manageError || !manageUrl || manageUrl.protocol !== "https:" || manageUrl.hostname !== "paystack.com") {
                showError("Could not open Paystack", "Your card renewal remains unchanged. Try again from My subscription.");
              } else {
                await Linking.openURL(manageUrl.toString());
                showInfo("Review billing in Paystack", "Your card subscription is controlled by Paystack. Manage or cancel it there, then return and refresh before choosing another plan or cadence. CediWise clears an old local schedule only after confirming the provider plan.");
              }
            } catch (error) {
              reportError(error, { feature: "billing", operation: "billing_card_cadence_manage_link" });
              showError("Could not open Paystack", "Your card renewal remains unchanged. Try again from My subscription.");
            }
          } else if (q.error === "use_downgrade_flow") {
            showError("Downgrade", "Use the downgrade options below to switch to a lower tier.");
          } else if (q.error === "grace_period_resolve_payment") {
            showError(
              "Payment pending",
              "Resolve your grace period payment before changing plans."
            );
          } else {
            showError("Payment can't start", q.error || "Could not start checkout.");
          }
          return false;
        }

        if (q.kind === "deferred_cadence") {
          const nextAmount = q.next_amount_pesewas;
          const nextAmountGhs = q.next_amount_ghs;
          const targetCadence = q.pending_billing_cycle;
          if (typeof nextAmount !== "number" || !Number.isSafeInteger(nextAmount) || nextAmount <= 0 ||
            typeof nextAmountGhs !== "number" || !Number.isFinite(nextAmountGhs) || nextAmountGhs <= 0 ||
            (targetCadence !== "monthly" && targetCadence !== "quarterly" && targetCadence !== "yearly")) {
            showError("Quote expired", "Refresh the quote and try again.");
            return false;
          }
          const cadenceClient = supabase;
          if (!cadenceClient) return false;
          setBillingConfirmation({ kind: "cadence", userId, planKey, amountPesewas: nextAmount, cadence: targetCadence, amountGhs: nextAmountGhs });
          setBillingConfirmationVisible(true);
          return false;
        }

        if (q.kind === "immediate_credit_upgrade") {
          if (typeof q.confirmation_reference !== "string" ||
            q.plan_key !== planKey || q.amount_pesewas !== 0 || q.amount_ghs !== 0 ||
            typeof q.next_amount_ghs !== "number" || !Number.isFinite(q.next_amount_ghs) || q.next_amount_ghs <= 0 ||
            (q.pending_billing_cycle_after !== undefined && q.pending_billing_cycle_after !== null &&
              !["monthly", "quarterly", "yearly"].includes(q.pending_billing_cycle_after))) {
            showError("Upgrade expired", "Refresh the quote and try again.");
            return false;
          }
          const creditClient = supabase;
          if (!creditClient) return false;
          const nextPrice = q.next_amount_ghs;
          const renewalCadence = q.pending_billing_cycle_after || serverCadence;
          const pendingKey = `cediwise:billing-credit-upgrade:${userId}`;
          await AsyncStorage.removeItem(`cediwise:billing-confirmation-dismissed:${userId}`);
          await AsyncStorage.setItem(pendingKey, JSON.stringify({ reference: q.confirmation_reference, cadence: renewalCadence, amountGhs: nextPrice }));
          setBillingConfirmation({ kind: "credit", userId, reference: q.confirmation_reference, cadence: renewalCadence, amountGhs: nextPrice });
          setBillingConfirmationVisible(true);
          return false;
        }

        if (q.reason === "momo_price_reconfirmation" || q.reason === "scheduled_momo_price_reconfirmation") {
          if (!acceptedQuote) {
            if (typeof q.amount_pesewas !== "number" || !Number.isSafeInteger(q.amount_pesewas) || q.amount_pesewas <= 0 ||
              typeof q.amount_ghs !== "number" || !Number.isFinite(q.amount_ghs) || q.amount_ghs <= 0 ||
              typeof q.checkout_reference !== "string" || !q.checkout_reference.startsWith("cedi_")) {
              showError("Price unavailable", "Refresh the quote and try again.");
              return false;
            }
            await AsyncStorage.removeItem(`cediwise:billing-confirmation-dismissed:${userId}`);
            await AsyncStorage.setItem(`cediwise:billing-price-reconfirmation:${userId}`, JSON.stringify({ planKey, quote: q }));
            setBillingConfirmation({ kind: "price", userId, planKey, quote: q });
            setBillingConfirmationVisible(true);
            return false;
          }
        }

        if (!isChargeQuoteCompatible(q, planKey)) {
          log.warn(`${CHECKOUT_DEBUG} abort: quote did not match requested plan`, {
            attemptId,
            planKey,
            quotePlanKey: q.plan_key,
            quoteKind: q.kind,
          });
          showError("Price changed", "Refresh the plan price and try again.");
          return false;
        }

        const amountGhs = typeof q.amount_ghs === "number" ? q.amount_ghs : 0;
        if (amountGhs <= 0) {
          log.warn(`${CHECKOUT_DEBUG} abort: invalid amount_ghs`, {
            attemptId,
            planKey,
            amountGhs,
            kind: q.kind,
          });
          showError("Invalid amount", "Refresh and try again.");
          return false;
        }

        if (typeof q.checkout_reference !== "string" || !q.checkout_reference.startsWith("cedi_")) {
          showError("Checkout expired", "Refresh the quote and try again.");
          return false;
        }

        if (!getPaystackPublicKey()) {
          showError(
            "Payments unavailable",
            "This build does not have a valid Paystack public key configured.",
          );
          return false;
        }

        const metaPlanKey = (q.plan_key || planKey) as string;
        lastCheckoutPlanKeyRef.current = metaPlanKey as PlanKey;

        // This ref is issued by the authenticated quote endpoint and is bound to its
        // server-side amount, account, plan and subscription snapshot. Never synthesize it here.
        const paystackReference = q.checkout_reference;
        await AsyncStorage.setItem(paystackCheckoutRecoveryKey(userId, paystackReference), JSON.stringify({
          reference: paystackReference,
          createdAt: new Date().toISOString(),
        }));

        const expectedPendingBillingCycleAfter =
          q.kind === "immediate_proration" &&
          (q.pending_billing_cycle_after === "monthly" ||
            q.pending_billing_cycle_after === "quarterly" || q.pending_billing_cycle_after === "yearly")
            ? q.pending_billing_cycle_after
            : undefined;

        lastCheckoutDebugRef.current = {
          attemptId,
          billingCycle,
          serverCadence,
          planKey,
          metaPlanKey,
          amountGhs,
          quoteKind: q.kind,
          expectedPendingBillingCycleAfter,
          payMethod,
          openedAt: Date.now(),
          paystackReference,
        };

        log.info(`${CHECKOUT_DEBUG} invoking paystack.popup.checkout`, {
          attemptId,
          amountGhs,
          metaPlanKey,
          billingCycle,
          serverCadence,
          payMethod,
          paystackReference,
          billingIntent: q.kind,
        });

        paystack.popup.checkout({
          email: paystackPayerEmail(userEmail, userId),
          amount: amountGhs,
          reference: paystackReference,
          // Card checkouts for a new or inactive plan create a Paystack subscription, which renews automatically.
          ...(payMethod === "card" && q.paystack_plan_code ? { plan: q.paystack_plan_code } : {}),
          onSuccess: (res: unknown) =>
            void onPaymentSuccess(
              res,
              (lastCheckoutPlanKeyRef.current ?? planKey) as PlanKey
            ),
          onCancel: onPaymentCancel,
        });
        return true;
      } catch (e) {
        log.error(`${CHECKOUT_DEBUG} handleCheckoutPlan catch`, e);
        reportError(e, { feature: "billing", operation: "checkout_plan" });
        showError("Error", "Something went wrong. Try again.");
        return false;
      } finally {
        setIsProcessing(false);
      }
    },
    [
      userEmail,
      userId,
      router,
      paystack,
      onPaymentSuccess,
      onPaymentCancel,
      resolvePaidPlanKey,
      showError,
      showInfo,
      showSuccess,
      refreshTier,
      billingCycle,
      serverCadence,
      payMethod,
      isConnected,
      isPlanCatalogFresh,
      planCatalog,
    ]
  );

  // Downgrade handler — schedules change for end of current period
  const handleDowngrade = useCallback(
    async (targetTier: "budget" | "free") => {
      const client = supabase;
      if (!userId || !client) return;

      setIsProcessing(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      try {
        const downgradeResult = await runSubscriptionDowngrade({
          invoke: (name, options) => client.functions.invoke(name, options),
          openUrl: (url) => Linking.openURL(url),
          targetTier,
        });

        if (downgradeResult.kind === "provider_opened") {
          showInfo(
            "Paystack opened",
            downgradeResult.providerCode === "provider_cancellation_required"
              ? "Your plan has not changed yet. Finish cancellation on Paystack, then return to My subscription to check whether it was confirmed."
              : "Your plan has not changed yet. Complete the card plan change on Paystack, then return to My subscription to check its status.",
          );
          return;
        }

        if (downgradeResult.kind === "error") {
          reportError(new Error("Subscription plan change could not be completed"), {
            feature: "billing",
            operation: "downgrade_schedule_update",
            extra: { code: downgradeResult.code ?? "unknown", targetTier },
          });
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          showError("Your plan hasn't changed", getBillingDowngradeErrorMessage(downgradeResult.code));
          return;
        }

        const periodEnd = downgradeResult.effectiveAt;

        await refreshTier();

        const label =
          targetTier === "budget" ? "Smart Budget" : "Free Plan";
        const date = new Date(periodEnd).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
        });

        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        showSuccess(
          "Downgrade Scheduled",
          `${label} starts on ${date}. You keep current access until then.`
        );
        router.back();
      } catch (e) {
        reportError(e, {
          feature: "billing",
          operation: "downgrade_unexpected",
          extra: { targetTier },
        });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        showError("Error", "Could not schedule downgrade. Try again.");
      } finally {
        setIsProcessing(false);
      }
    },
    [userId, refreshTier, showSuccess, showError, showInfo, router]
  );

  return (
    <View style={styles.container}>
      <StandardHeader 
        title="Upgrade Plan" 
        centered
        leading={<BackButton />}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent, 
          { 
            paddingTop: 140, // Safe spacing under the floating StandardHeader
            paddingBottom: insets.bottom + 40 
          }
        ]}
        showsVerticalScrollIndicator={false} {...headerScrollIndicator}
      >
        {isOnTrial && (
          <Card tone="accent" padding="sm" style={styles.trialBanner}>
            <Shield color="#10B981" size={18} />
            <Text style={styles.trialText}>
              {pendingTier 
                ? `Trial active. Next plan (${pendingTier.toUpperCase()}) starts ${pendingTierStartDate ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(pendingTierStartDate)) : ''}` 
                : "You're currently enjoying a free trial"
              }
            </Text>
          </Card>
        )}

        {isInGracePeriod && (
          <Card tone="warning" padding="sm" style={styles.graceBanner}>
            <Clock color="#F59E0B" size={18} />
            <Text style={styles.graceBannerText}>
              {gracePeriodEnd
                ? `Payment pending — pay before ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(gracePeriodEnd.includes(" ") ? gracePeriodEnd.replace(" ", "T") : gracePeriodEnd))} to keep your plan.`
                : "Payment pending — complete payment to keep your plan."}
            </Text>
          </Card>
        )}

        {/* Current Tier Context */}
        <View style={styles.currentTierBar}>
          <Text style={styles.currentTierLabel}>Currently on</Text>
          <Text style={styles.currentTierName}>
            {currentTier === "sme" ? "SME Ledger" : currentTier === "budget" ? "Smart Budget" : "Free Plan"}
          </Text>
        </View>

        {/* Billing Toggle */}
        <View style={styles.billingToggleWrapper}>
            <View style={styles.billingToggle}>
            <Pressable
                style={[
                styles.billingPill,
                billingCycle === "monthly" && styles.billingPillActive,
                ]}
                onPress={() => toggleBilling("monthly")}
            >
                <Text
                style={[
                    styles.billingText,
                    billingCycle === "monthly" && styles.billingTextActive,
                ]}
                >
                Monthly
                </Text>
            </Pressable>
            <Pressable
                style={[
                styles.billingPill,
                billingCycle === "quarterly" && styles.billingPillActive,
                ]}
                onPress={() => toggleBilling("quarterly")}
            >
                <Text
                style={[
                    styles.billingText,
                    billingCycle === "quarterly" && styles.billingTextActive,
                ]}
                >
                Quarterly
                </Text>
            </Pressable>
            <Pressable style={[styles.billingPill, billingCycle === "yearly" && styles.billingPillActive]} onPress={() => toggleBilling("yearly")}>
              <Text style={[styles.billingText, billingCycle === "yearly" && styles.billingTextActive]}>Yearly</Text>
            </Pressable>
            </View>
        </View>

        <View style={styles.payMethodSection}>
          <Text style={styles.payMethodLabel}>Payment method</Text>
          <View style={styles.payMethodToggle}>
            <Pressable
              style={[
                styles.payMethodPill,
                payMethod === "momo" && styles.payMethodPillActive,
              ]}
              onPress={() => {
                setPayMethod("momo");
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              }}
            >
              <Text
                style={[
                  styles.payMethodText,
                  payMethod === "momo" && styles.payMethodTextActive,
                ]}
              >
                Mobile Money
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.payMethodPill,
                payMethod === "card" && styles.payMethodPillActive,
              ]}
              onPress={() => {
                setPayMethod("card");
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              }}
            >
              <Text
                style={[
                  styles.payMethodText,
                  payMethod === "card" && styles.payMethodTextActive,
                ]}
              >
                Card
              </Text>
            </Pressable>
          </View>
          {payMethod === "momo" && (
            <Text style={styles.payMethodHint}>
              You&apos;ll complete Mobile Money in Paystack&apos;s secure screen — same as card checkout. Enter your number and approve on your phone (MTN, Telecel, AirtelTigo).
            </Text>
          )}
          {pendingBillingCycle && (
            <Text style={styles.payMethodHint}>
              After this period ends, billing switches to{" "}
              {pendingBillingCycle}.
            </Text>
          )}
        </View>

        {/* Plan Cards */}
        <FlashList
          data={displayPlans}
          keyExtractor={(p) => p.key}
          scrollEnabled={false}
          nestedScrollEnabled
          ItemSeparatorComponent={() => <View style={{ height: 16 }} />}
          extraData={{
            billingCycle,
            serverCadence,
            showTrialButtons,
            isProcessing,
            currentTier,
            pendingTier,
            isOnTrial,
            payMethod,
            pendingBillingCycle,
          }}
          renderItem={({ item: plan }) => {
            const Icon = plan.icon;
            const isFree = plan.key === "free_tier";
            const isBudgetPlan = plan.key.startsWith("budget_");
            const isSmePlan = plan.key.startsWith("sme_");
            const isCurrentPlan = !isOnTrial && !isInGracePeriod && (
              (currentTier === "free" && isFree) ||
              (currentTier === "budget" &&
                isBudgetPlan &&
                billingCycle === serverCadence) ||
              (currentTier === "sme" &&
                isSmePlan &&
                billingCycle === serverCadence));
            const rowPlanKey = resolvePaidPlanKey(plan);
            const isRequestedRenewal = !!requestedPlanKey &&
              rowPlanKey === requestedPlanKey &&
              payMethod === "momo" &&
              (isInGracePeriod || (
                currentTier === (isSmePlan ? "sme" : "budget") &&
                billingCycle === serverCadence
              ));
            const planPaidTier: "budget" | "sme" | null = isFree
              ? null
              : isSmePlan
                ? "sme"
                : "budget";

            return (
              <Card
                className={`mb-4 ${plan.recommended ? "border-emerald-500/40 border-2" : ""}`}
                style={[styles.planCard, plan.recommended && styles.planCardRecommended]}
              >
                {plan.recommended && (
                  <View style={styles.recommendedBadge}>
                    <Text style={styles.recommendedText}>MOST POPULAR</Text>
                  </View>
                )}

                <View style={styles.planHeader}>
                  <View className={`w-12 h-12 rounded-2xl items-center justify-center ${plan.recommended ? "bg-emerald-500/20" : "bg-white/5"}`}>
                    <Icon color={plan.recommended ? "#10B981" : "#9CA3AF"} size={22} />
                  </View>
                  <View>
                    <Text style={styles.planName}>{plan.name}</Text>
                    <Text style={styles.planDescription}>{plan.description}</Text>
                  </View>
                </View>

                <View style={styles.priceRow}>
                  <Text style={styles.price}>{getPrice(plan)}</Text>
                  <Text style={styles.pricePeriod}>{getPeriod(plan)}</Text>
                </View>

                {!isFree && (!isPlanCatalogFresh || isConnected !== true) ? (
                  <View style={styles.priceStaleNotice}>
                    <Text style={styles.priceStaleText} accessibilityRole="alert">
                      {isConnected === false
                        ? planCatalog
                          ? "This price may be outdated. To see the latest pricing and continue, connect to the internet."
                          : "Connect to the internet to load current pricing and continue."
                        : isPlanCatalogRefreshing
                          ? "Verifying current pricing…"
                          : didPlanCatalogRefreshFail
                            ? "Current pricing could not be verified. Retry while connected to continue."
                            : "Loading current pricing. Checkout will be available once the price is verified."}
                    </Text>
                    {isConnected === true && didPlanCatalogRefreshFail ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Retry loading current plan pricing"
                        onPress={() => void refreshPlanCatalog()}
                      >
                        <Text style={styles.priceStaleRetry}>Retry</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}

                <View style={styles.featuresList}>
                  {plan.features.map((feature) => (
                    <View key={feature} style={styles.featureRow}>
                      <View className="w-5 h-5 rounded-full bg-emerald-500/10 items-center justify-center">
                        <Check color="#10B981" size={12} strokeWidth={3} />
                      </View>
                      <Text style={styles.featureText}>{feature}</Text>
                    </View>
                  ))}
                </View>

                {showTrialButtons ? (
                  <PrimaryButton
                    onPress={() => void handleCheckoutPlan(plan)}
                    loading={isProcessing && !isFree}
                    disabled={(!isFree && !canStartPaidCheckout({
                      hasCatalog: !!planCatalog,
                      isFresh: isPlanCatalogFresh,
                      isConnected,
                    })) || (isCurrentPlan && !isRequestedRenewal)}
                    style={{ marginTop: 8 }}
                  >
                    {isFree
                      ? currentTier === "free"
                        ? "Current Plan"
                        : "Default Plan"
                      : isRequestedRenewal
                        ? "Renew with Mobile Money"
                        : isCurrentPlan
                        ? pendingTier === planPaidTier
                          ? "Active at Period End"
                          : "Current Plan"
                        : isOnTrial
                          ? "Subscribe Now"
                          : "Upgrade"}
                  </PrimaryButton>
                ) : !isFree ? (
                  <Card padding="sm" style={styles.chooseLaterRow}>
                    <Text style={styles.chooseLaterText}>
                      Available to subscribe when your trial has 5 days or fewer left.
                    </Text>
                  </Card>
                ) : null}
              </Card>
            );
          }}
        />

        <View style={styles.trustRow}>
          <Shield color="#4B5563" size={14} />
          <Text style={styles.trustText}>
            Secure payments via Paystack. Cancel anytime.
          </Text>
        </View>

        {/* Downgrade Options */}
        {currentTier === "sme" && !pendingTier && !isOnTrial && (
          <View style={styles.downgradeSection}>
            <Text style={styles.downgradeLabel}>Looking to downgrade?</Text>
            <Pressable
              style={styles.downgradeLink}
              onPress={() => handleDowngrade("budget")}
              disabled={isProcessing}
            >
              <Text style={styles.downgradeLinkText}>Downgrade to Smart Budget</Text>
            </Pressable>
            <Pressable
              style={styles.downgradeLink}
              onPress={() => setCancelPlanConfirmationVisible(true)}
              disabled={isProcessing}
            >
              <Text style={styles.downgradeLinkTextCancel}>Cancel subscription</Text>
            </Pressable>
          </View>
        )}
        {currentTier === "budget" && !pendingTier && !isOnTrial && (
          <View style={styles.downgradeSection}>
            <Text style={styles.downgradeLabel}>Looking to downgrade?</Text>
            <Pressable
              style={styles.downgradeLink}
              onPress={() => setCancelPlanConfirmationVisible(true)}
              disabled={isProcessing}
            >
              <Text style={styles.downgradeLinkTextCancel}>Cancel subscription</Text>
            </Pressable>
          </View>
        )}
        {pendingTier && (
          <View style={styles.downgradeSection}>
            <Text style={styles.downgradeLabel}>
              Downgrade to {pendingTier === "free" ? "Free" : "Smart Budget"} scheduled
            </Text>
          </View>
        )}
        {billingConfirmation && !billingConfirmationVisible && billingConfirmation.userId === userId && (
          <Pressable
            accessibilityRole="button"
            onPress={() => setBillingConfirmationVisible(true)}
            style={styles.confirmSecondary}
          >
            <Text style={styles.confirmSecondaryText}>Review pending billing confirmation</Text>
          </Pressable>
        )}
      </ScrollView>

      <Modal
        visible={billingConfirmationVisible && !!billingConfirmation && billingConfirmation.userId === userId}
        transparent animationType="fade" statusBarTranslucent
        onRequestClose={() => {
          if (billingConfirmation) dismissBillingConfirmation(billingConfirmation);
        }}
      >
        <View style={styles.confirmOverlay}>
          <Card style={styles.confirmCard}>
            <Text style={styles.confirmTitle}>
              {billingConfirmation?.kind === "credit" ? "Confirm SME upgrade" : billingConfirmation?.kind === "price" ? "Confirm renewal price" : "Confirm billing change"}
            </Text>
            <Text style={styles.confirmBody}>
              {billingConfirmation?.kind === "credit"
                ? `There is no additional charge for this billing period. Your next ${billingConfirmation.cadence} renewal will be GHS ${billingConfirmation.amountGhs.toFixed(2)}.`
                : billingConfirmation?.kind === "price"
                  ? `Your old renewal price could not be verified. This quote is for ${getPriceQuotePaymentMethod(billingConfirmation.quote) === "card" ? "Card" : "Mobile Money"}. If you continue and the payment succeeds, GHS ${(billingConfirmation.quote.amount_ghs ?? 0).toFixed(2)} becomes your ${billingConfirmation.quote.plan_key?.split("_").at(-1) ?? billingCycle} renewal price.`
                : billingConfirmation
                  ? `Your current period stays on its existing price. Starting after it ends, your ${billingConfirmation.cadence} renewal will be GHS ${billingConfirmation.amountGhs.toFixed(2)}.`
                  : ""}
            </Text>
            <Pressable
              style={styles.confirmPrimary}
              disabled={isProcessing || isConnected !== true}
              onPress={() => {
                const confirmation = billingConfirmation;
                const client = supabase;
                if (!confirmation || !client || isProcessing || isConnected !== true ||
                  confirmation.userId !== userId) return;
                setIsProcessing(true);
                void (async () => {
                  try {
                    const { data: sessionData } = await client.auth.getSession();
                    const token = sessionData.session?.access_token;
                    if (!token || sessionData.session?.user.id !== confirmation.userId) throw new Error("Session changed. Sign in again.");
                    if (confirmation.kind === "price") {
                      const planRowKey = getConfirmationPlanRowKey(confirmation.planKey);
                      const plan = planRowKey
                        ? displayPlans.find((option) => option.key === planRowKey)
                        : undefined;
                      if (!plan || !confirmation.quote.checkout_reference ||
                        !confirmation.quote.expires_at || Date.parse(confirmation.quote.expires_at) <= Date.now()) {
                        await AsyncStorage.removeItem(`cediwise:billing-price-reconfirmation:${userId}`);
                        await AsyncStorage.removeItem(`cediwise:billing-confirmation-dismissed:${userId}`);
                        setBillingConfirmation(null);
                        setBillingConfirmationVisible(false);
                        throw new Error("This quote expired. Refresh the price and try again.");
                      }
                      const quoteCadence = confirmation.planKey.endsWith("_yearly")
                        ? "yearly"
                        : confirmation.planKey.endsWith("_quarterly") ? "quarterly" : "monthly";
                      if (!priceQuoteMatchesPaymentMethod(confirmation.quote, payMethod)) {
                        const quotedMethod = getPriceQuotePaymentMethod(confirmation.quote);
                        showInfo(
                          "Use the quoted payment method",
                          `This renewal quote was prepared for ${quotedMethod === "card" ? "Card" : "Mobile Money"}. Select that method to continue, or close this confirmation and request a new quote.`,
                        );
                        return;
                      }
                      const checkoutStarted = await handleCheckoutPlan(plan, confirmation.quote, quoteCadence);
                      if (canClearPriceConfirmationAfterCheckout({
                        confirmationKind: confirmation.kind,
                        confirmationUserId: confirmation.userId,
                        currentUserId: userId,
                        checkoutStarted,
                      })) {
                        await AsyncStorage.removeItem(`cediwise:billing-price-reconfirmation:${userId}`);
                        await AsyncStorage.removeItem(`cediwise:billing-confirmation-dismissed:${userId}`);
                        setBillingConfirmation(null);
                        setBillingConfirmationVisible(false);
                      }
                      return;
                    }
                    if (confirmation.kind === "cadence") {
                      const { data, error } = await client.functions.invoke("billing-schedule-cadence", {
                        body: { target_plan_key: confirmation.planKey, target_amount_pesewas: confirmation.amountPesewas },
                        headers: { Authorization: `Bearer ${token}` },
                      });
                      if (error || data?.ok !== true) throw new Error(data?.error || error?.message || "Refresh the quote and try again.");
                      setBillingConfirmation(null);
                      setBillingConfirmationVisible(false);
                      await refreshTier();
                      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                      showSuccess("Billing update scheduled", "Your billing cadence will change after the current period ends. No charge today.");
                    } else {
                      const { data, error } = await client.functions.invoke("billing-apply-credit-upgrade", {
                        body: { confirmation_reference: confirmation.reference },
                        headers: { Authorization: `Bearer ${token}` },
                      });
                      if (error || data?.ok !== true) throw new Error(data?.error || error?.message || "Check your connection and retry.");
                      await AsyncStorage.removeItem(`cediwise:billing-credit-upgrade:${userId}`);
                      await AsyncStorage.removeItem(`cediwise:billing-confirmation-dismissed:${userId}`);
                      setBillingConfirmation(null);
                      setBillingConfirmationVisible(false);
                      await refreshTier();
                      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                      showSuccess("SME enabled", "Your verified payment covers the rest of this billing period.");
                    }
                  } catch (error) {
                    reportError(error, { feature: "billing", operation: confirmation.kind === "credit" ? "billing_apply_credit_upgrade" : "billing_schedule_cadence" });
                    showError(confirmation.kind === "credit" ? "Could not apply upgrade" : "Could not schedule", error instanceof Error ? error.message : "Check your connection and retry.");
                  } finally {
                    setIsProcessing(false);
                  }
                })();
              }}
            >
              <Text style={styles.confirmPrimaryText}>{billingConfirmation?.kind === "credit" ? "Confirm upgrade" : billingConfirmation?.kind === "price" ? "Accept price and continue" : "Confirm change"}</Text>
            </Pressable>
            <Pressable
              style={styles.confirmSecondary}
              disabled={isProcessing}
              onPress={() => {
                const confirmation = billingConfirmation;
                if (!confirmation || isProcessing || confirmation.userId !== userId) return;
                const secondaryAction = getSecondaryConfirmationAction(confirmation.kind, isConnected);
                if (secondaryAction === "hide_keep_pending") {
                  dismissBillingConfirmation(confirmation);
                  return;
                }
                if (secondaryAction === "clear_pending") {
                  dismissBillingConfirmation(confirmation);
                  return;
                }
                const client = supabase;
                if (!client) return;
                setIsProcessing(true);
                void (async () => {
                  try {
                    const { data: sessionData } = await client.auth.getSession();
                    const token = sessionData.session?.access_token;
                    if (!token || sessionData.session?.user.id !== confirmation.userId) throw new Error("Session changed. Sign in again.");
                    if (confirmation.kind === "price") {
                      const { data, error } = await client.functions.invoke("billing-release-checkout", {
                        body: { reference: confirmation.quote.checkout_reference },
                        headers: { Authorization: `Bearer ${token}` },
                      });
                      if (error || data?.ok !== true) throw new Error(data?.error || error?.message || "Try again to release this quote.");
                      await AsyncStorage.removeItem(`cediwise:billing-price-reconfirmation:${userId}`);
                      await AsyncStorage.removeItem(`cediwise:billing-confirmation-dismissed:${userId}`);
                      setBillingConfirmation(null);
                      setBillingConfirmationVisible(false);
                      return;
                    }
                    if (confirmation.kind !== "credit") return;
                    const { data, error } = await client.functions.invoke("billing-apply-credit-upgrade", {
                      body: { confirmation_reference: confirmation.reference, cancel: true },
                      headers: { Authorization: `Bearer ${token}` },
                    });
                    if (data?.result === "already_applied") {
                      await AsyncStorage.removeItem(`cediwise:billing-credit-upgrade:${userId}`);
                      await AsyncStorage.removeItem(`cediwise:billing-confirmation-dismissed:${userId}`);
                      setBillingConfirmation(null);
                      setBillingConfirmationVisible(false);
                      await refreshTier();
                      showSuccess("SME enabled", "Your verified payment covers the rest of this billing period.");
                      return;
                    }
                    if (error || data?.ok !== true || data?.result !== "released") throw new Error(data?.error || error?.message || "Try again to release this confirmation.");
                    await AsyncStorage.removeItem(`cediwise:billing-credit-upgrade:${userId}`);
                    await AsyncStorage.removeItem(`cediwise:billing-confirmation-dismissed:${userId}`);
                    setBillingConfirmation(null);
                    setBillingConfirmationVisible(false);
                  } catch (error) {
                    reportError(error, { feature: "billing", operation: "billing_release_credit_upgrade" });
                    showError("Could not cancel confirmation", error instanceof Error ? error.message : "Try again.");
                  } finally {
                    setIsProcessing(false);
                  }
                })();
              }}
            >
              <Text style={styles.confirmSecondaryText}>
                {isConnected !== true
                  ? "Close for now"
                  : billingConfirmation?.kind === "credit" ? "Cancel upgrade" : "Keep current plan"}
              </Text>
            </Pressable>
            {isConnected === true && billingConfirmation && billingConfirmation.kind !== "cadence" && (
              <Pressable
                accessibilityRole="button"
                disabled={isProcessing}
                onPress={() => dismissBillingConfirmation(billingConfirmation)}
                style={styles.confirmSecondary}
              >
                <Text style={styles.confirmSecondaryText}>Close for now</Text>
              </Pressable>
            )}
          </Card>
        </View>
      </Modal>
      <Modal
        visible={isWaitingForBillingSync}
        transparent
        animationType="fade"
        statusBarTranslucent
      >
        <View style={styles.syncOverlay}>
          <Card style={styles.syncCard}>
            <ActivityIndicator size="large" color="#10B981" />
            <Text style={styles.syncTitle}>Updating your plan</Text>
            <Text style={styles.syncSubtitle}>
              Syncing your subscription. This usually takes a few seconds.
            </Text>
          </Card>
        </View>
      </Modal>
      <CancelPlanDialog
        visible={cancelPlanConfirmationVisible}
        paymentPreference={cancelPlanDetails.paymentPreference}
        effectiveDate={isInGracePeriod ? cancelPlanDetails.gracePeriodEnd : cancelPlanDetails.currentPeriodEnd}
        isInGracePeriod={isInGracePeriod}
        loading={isProcessing}
        onClose={() => setCancelPlanConfirmationVisible(false)}
        onConfirm={() => {
          setCancelPlanConfirmationVisible(false);
          void handleDowngrade("free");
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
  },
  confirmOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.72)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  confirmCard: { width: "100%", maxWidth: 380, gap: 16 },
  confirmTitle: { color: "#fff", fontSize: 19, fontWeight: "700" },
  confirmBody: { color: "#D1D5DB", fontSize: 14, lineHeight: 21 },
  confirmPrimary: { backgroundColor: "#10B981", borderRadius: 12, paddingVertical: 13, alignItems: "center" },
  confirmPrimaryText: { color: "#052E24", fontWeight: "700", fontSize: 15 },
  confirmSecondary: { paddingVertical: 11, alignItems: "center" },
  confirmSecondaryText: { color: "#D1D5DB", fontWeight: "600", fontSize: 14 },
  scrollContent: {
    paddingHorizontal: 20,
  },
  syncOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.72)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  syncCard: { alignItems: "center", gap: 16, maxWidth: 320 },
  syncTitle: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  syncSubtitle: {
    color: "#9CA3AF",
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
  },
  trialBanner: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 20 },
  trialText: {
    color: "#10B981",
    fontSize: 14,
    fontWeight: "600",
  },
  graceBanner: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginBottom: 20 },
  graceBannerText: {
    color: "#FBBF24",
    fontSize: 14,
    fontWeight: "600",
    flex: 1,
  },
  payMethodSection: {
    marginBottom: 20,
  },
  payMethodLabel: {
    color: "#9CA3AF",
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 10,
  },
  payMethodToggle: {
    flexDirection: "row",
    backgroundColor: "rgba(255,255,255,0.05)",
    borderRadius: 20,
    padding: 4,
    gap: 4,
  },
  payMethodPill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 16,
    alignItems: "center",
  },
  payMethodPillActive: {
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  payMethodText: {
    color: "#6B7280",
    fontSize: 14,
    fontWeight: "600",
  },
  payMethodTextActive: {
    color: "white",
  },
  payMethodHint: {
    color: "#6B7280",
    fontSize: 12,
    marginTop: 14,
    lineHeight: 17,
  },
  currentTierBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
    marginBottom: 20,
  },
  currentTierLabel: {
    color: "#6B7280",
    fontSize: 13,
    fontWeight: "500",
  },
  currentTierName: {
    color: "#D1D5DB",
    fontSize: 13,
    fontWeight: "700",
  },
  billingToggleWrapper: {
    alignItems: 'center',
    marginBottom: 24,
  },
  billingToggle: {
    flexDirection: "row",
    backgroundColor: "rgba(255,255,255,0.05)",
    borderRadius: 20,
    padding: 4,
    width: '100%',
    maxWidth: 280,
  },
  billingPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 18,
  },
  billingPillActive: {
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  billingText: {
    color: "#6B7280",
    fontSize: 14,
    fontWeight: "600",
  },
  billingTextActive: {
    color: "white",
  },
  plansList: {
    gap: 8,
  },
  planCard: {
    overflow: "visible", // Critical for absolute badges to show over borders
    zIndex: 1,
  },
  // Solid tint instead of a plain card so the recommended plan stands out.
  planCardRecommended: {
    backgroundColor: "#0B2A24",
    borderColor: "rgba(16, 185, 129, 0.5)",
    borderWidth: 1,
  },
  recommendedBadge: {
    backgroundColor: "#10B981",
    position: 'absolute',
    top: -12,
    right: 20,
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 999,
    zIndex: 100,
  },
  recommendedText: {
    color: "#052E22",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
  },
  planHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginBottom: 20,
  },
  planName: {
    color: "white",
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  planDescription: {
    color: "#9CA3AF",
    fontSize: 14,
    marginTop: 2,
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 6,
    marginBottom: 24,
  },
  price: {
    flexShrink: 1,
    color: "white",
    fontSize: 42,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  pricePeriod: {
    color: "#6B7280",
    fontSize: 16,
    fontWeight: "500",
  },
  priceStaleNotice: {
    alignItems: "flex-start",
    gap: 6,
    marginTop: 8,
    marginBottom: 16,
  },
  priceStaleText: {
    color: "#FBBF24",
    fontSize: 12,
    lineHeight: 17,
  },
  priceStaleRetry: {
    color: "#FDE68A",
    fontSize: 12,
    fontWeight: "700",
    textDecorationLine: "underline",
  },
  featuresList: {
    gap: 12,
    marginBottom: 24,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  featureText: {
    color: "#D1D5DB",
    fontSize: 14,
    fontWeight: "500",
    flex: 1,
  },
  trustRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 24,
    opacity: 0.6,
  },
  trustText: {
    color: "#4B5563",
    fontSize: 12,
    fontWeight: "500",
  },
  webviewContainer: {
    flex: 1,
    backgroundColor: "#000",
  },
  webviewLoading: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#000",
  },

  // Downgrade section
  downgradeSection: {
    marginTop: 24,
    alignItems: "center",
    gap: 8,
  },
  downgradeLabel: {
    color: "#6B7280",
    fontSize: 13,
    fontWeight: "500",
  },
  downgradeLink: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  downgradeLinkText: {
    color: "#F59E0B",
    fontSize: 14,
    fontWeight: "600",
    textDecorationLine: "underline",
  },
  downgradeLinkTextCancel: {
    color: "#EF4444",
    fontSize: 14,
    fontWeight: "600",
    textDecorationLine: "underline",
  },

  // Trial > 10 days: choose later message
  chooseLaterRow: { marginTop: 8, alignItems: "center" },
  chooseLaterText: {
    color: "#6B7280",
    fontSize: 12,
    textAlign: "center",
    lineHeight: 16,
  },
});

export default function UpgradeScreen() {
  const [payMethod, setPayMethod] = useState<PayMethod>("momo");
  const publicKey = getPaystackPublicKey();

  return (
    <PaystackProvider
      publicKey={publicKey}
      currency="GHS"
      defaultChannels={payMethod === "momo" ? ["mobile_money"] : ["card"]}
    >
      <UpgradeScreenContent payMethod={payMethod} setPayMethod={setPayMethod} />
    </PaystackProvider>
  );
}
