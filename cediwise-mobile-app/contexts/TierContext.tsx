/**
 * TierContext
 * Provides tier info (free/budget/sme) and trial status.
 * On first load, ensures a trial is granted for new users.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "./AuthContext";
import type { UserTier, TierInfo } from "@/utils/tierGate";
import {
  getTierInfo,
  isTierLoadingForCurrentUser,
} from "@/utils/tierGate";
import { supabase } from "@/utils/supabase";
import {
  isPaystackCheckoutRecoveryDue,
  parsePendingPaystackCheckout,
  paystackCheckoutRecoveryKey,
  paystackCheckoutRecoveryPrefix,
  startPaystackCheckoutRecoveryAttempt,
} from "@/utils/paystackCheckoutRecovery";
import { log } from "@/utils/logger";
import { withTimeout } from "@/utils/withTimeout";

/** Upper bound on the server subscription read before falling back to the cached tier. */
const SUBSCRIPTION_REQUEST_TIMEOUT_MS = 8_000;
import { reportError } from "@/utils/telemetry";
import {
  getUsableOfflineTier,
  parseCachedSubscriptionTier,
  SUBSCRIPTION_TIER_CACHE_VERSION,
} from "@/utils/subscriptionTierCache";

type TierContextValue = {
  tier: UserTier;
  effectiveTier: UserTier;
  isOnTrial: boolean;
  trialEndsAt: string | null;
  canAccessBudget: boolean;
  canExportExpenses: boolean;
  canAccessAIChat: boolean;
  canAccessSME: boolean;
  pendingTier: UserTier | null;
  pendingTierStartDate: string | null;
  cancelAtPeriodEnd: boolean;
  subscriptionStatus: string | null;
  isInGracePeriod: boolean;
  gracePeriodEnd: string | null;
  billingCycle: "monthly" | "quarterly" | "yearly" | null;
  pendingBillingCycle: "monthly" | "quarterly" | "yearly" | null;
  isLoading: boolean;
  isUsingCachedTier: boolean;
  subscriptionRefreshUnavailable: boolean;
  refreshTier: () => Promise<void>;
  /** Reloads the tier and returns the freshly committed value (null if none). */
  refreshTierForDecision: () => Promise<{ canExportExpenses: boolean } | null>;
};

const TierContext = createContext<TierContextValue | null>(null);

function withBilling(
  info: TierInfo,
  billingCycle: "monthly" | "quarterly" | "yearly" | null = "monthly",
  pendingBillingCycle: "monthly" | "quarterly" | "yearly" | null = null
): TierInfo {
  return { ...info, billingCycle, pendingBillingCycle };
}

function tierCacheKey(userId: string): string {
  return `cediwise:subscription-tier:v${SUBSCRIPTION_TIER_CACHE_VERSION}:${userId}`;
}

export function TierProvider({ children }: { children: React.ReactNode }) {
  const { user, isLoading: authLoading } = useAuth();
  const tierInfoRef = useRef<TierInfo | null>(null);
  const [tierInfo, setTierInfo] = useState<TierInfo>({
    tier: "free",
    effectiveTier: "free",
    isOnTrial: false,
    trialEndsAt: null,
    canAccessBudget: false,
    canExportExpenses: false,
    canAccessAIChat: false,
    canAccessSME: false,
    pendingTier: null,
    pendingTierStartDate: null,
    cancelAtPeriodEnd: false,
    subscriptionStatus: null,
    isInGracePeriod: false,
    gracePeriodEnd: null,
    billingCycle: "monthly",
    pendingBillingCycle: null,
  });
  const [requestLoading, setRequestLoading] = useState(true);
  const [isUsingCachedTier, setIsUsingCachedTier] = useState(false);
  const [subscriptionRefreshUnavailable, setSubscriptionRefreshUnavailable] = useState(false);
  const [resolvedForUserId, setResolvedForUserId] = useState<
    string | null | undefined
  >(undefined);
  const requestGenerationRef = useRef(0);
  const resolvedUserRef = useRef<string | null>(null);
  const previousUserIdRef = useRef<string | null>(null);
  const isLoading = isTierLoadingForCurrentUser({
    authLoading,
    requestLoading,
    currentUserId: user?.id ?? null,
    resolvedUserId: resolvedForUserId,
  });
  const recoveryInFlightRef = useRef(new Set<string>());

  const recoverPendingPaystackCheckouts = useCallback(async (currentUserId: string) => {
    if (!supabase) return false;
    let recovered = false;
    const prefix = paystackCheckoutRecoveryPrefix(currentUserId);
    let keys: string[];
    try {
      keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(prefix));
    } catch (error) {
      log.warn("Could not list pending Paystack checkouts", error);
      return false;
    }

    for (const key of keys) {
      if (recoveryInFlightRef.current.has(key)) continue;
      let pendingValue: string | null;
      try {
        pendingValue = await AsyncStorage.getItem(key);
      } catch {
        log.warn("Could not read a pending Paystack checkout");
        continue;
      }
      const pendingCheckout = parsePendingPaystackCheckout(pendingValue);
      if (!pendingCheckout) continue;
      if (paystackCheckoutRecoveryKey(currentUserId, pendingCheckout.reference) !== key) continue;
      if (!isPaystackCheckoutRecoveryDue(pendingCheckout)) continue;

      recoveryInFlightRef.current.add(key);
      try {
        await AsyncStorage.setItem(key, JSON.stringify(startPaystackCheckoutRecoveryAttempt(pendingCheckout)));
        const { data: result, error } = await supabase.functions.invoke("paystack-momo-status", {
          body: { reference: pendingCheckout.reference },
        });
        if (error) {
          log.warn("Could not recover a pending Paystack checkout");
        } else if (
          result?.reference === pendingCheckout.reference &&
          (result?.outcome === "success" || result?.outcome === "failed")
        ) {
          await AsyncStorage.removeItem(key);
          if (result.outcome === "success") recovered = true;
        }
      } catch {
        log.warn("Could not recover a pending Paystack checkout");
      } finally {
        recoveryInFlightRef.current.delete(key);
      }
    }
    return recovered;
  }, []);

  useEffect(() => {
    const previousUserId = previousUserIdRef.current;
    const currentUserId = user?.id ?? null;
    if (previousUserId && previousUserId !== currentUserId) {
      void AsyncStorage.removeItem(tierCacheKey(previousUserId)).catch((error) =>
        log.warn("Could not clear previous account subscription cache", error),
      );
    }
    previousUserIdRef.current = currentUserId;
  }, [user?.id]);

  const loadTier = useCallback(async () => {
    const requestGeneration = ++requestGenerationRef.current;
    const currentUserId = user?.id ?? null;
    const isCurrentRequest = () =>
      requestGeneration === requestGenerationRef.current;
    const commitTierInfo = (nextTierInfo: TierInfo) => {
      if (!isCurrentRequest()) return;
      tierInfoRef.current = nextTierInfo;
      setTierInfo(nextTierInfo);
      resolvedUserRef.current = currentUserId;
      setResolvedForUserId(currentUserId);
    };
    const loadOfflineTierOrFree = async () => {
      if (!currentUserId || !isCurrentRequest()) return;
      setSubscriptionRefreshUnavailable(true);
      try {
        const raw = await AsyncStorage.getItem(tierCacheKey(currentUserId));
        const parsed: unknown = raw ? JSON.parse(raw) : null;
        const cached = parseCachedSubscriptionTier(parsed);
        const cachedTier = cached
          ? getUsableOfflineTier(cached, currentUserId)
          : null;
        if (!isCurrentRequest()) return;
        if (cachedTier) {
          setIsUsingCachedTier(true);
          commitTierInfo(cachedTier);
          return;
        }
      } catch (error) {
        log.warn("Could not load cached subscription tier", error);
      }
      if (!isCurrentRequest()) return;
      setIsUsingCachedTier(false);
      commitTierInfo(withBilling(getTierInfo("free", null)));
    };
    const commitServerTierInfo = async (
      nextTierInfo: TierInfo,
      currentPeriodEnd: string | null,
    ) => {
      if (!isCurrentRequest() || !currentUserId) return;
      const cache = {
        version: SUBSCRIPTION_TIER_CACHE_VERSION,
        userId: currentUserId,
        tierInfo: nextTierInfo,
        currentPeriodEnd,
        cachedAt: new Date().toISOString(),
      };
      try {
        await AsyncStorage.setItem(tierCacheKey(currentUserId), JSON.stringify(cache));
      } catch (error) {
        log.warn("Could not persist subscription tier cache", error);
      }
      if (!isCurrentRequest()) return;
      setIsUsingCachedTier(false);
      setSubscriptionRefreshUnavailable(false);
      commitTierInfo(nextTierInfo);
    };

    if (authLoading) {
      setRequestLoading(true);
      return;
    }

    setRequestLoading(true);
    if (!user?.id) {
      setIsUsingCachedTier(false);
      setSubscriptionRefreshUnavailable(false);
      commitTierInfo({
        tier: "free",
        effectiveTier: "free",
        isOnTrial: false,
        trialEndsAt: null,
        canAccessBudget: false,
        canExportExpenses: false,
        canAccessAIChat: false,
        canAccessSME: false,
        pendingTier: null,
        pendingTierStartDate: null,
        cancelAtPeriodEnd: false,
        subscriptionStatus: null,
        isInGracePeriod: false,
        gracePeriodEnd: null,
        billingCycle: "monthly",
        pendingBillingCycle: null,
      });
      if (isCurrentRequest()) setRequestLoading(false);
      return;
    }

    if (!supabase) {
      await loadOfflineTierOrFree();
      if (isCurrentRequest()) setRequestLoading(false);
      return;
    }

    // Show the last confirmed plan while the server answers, so a slow connection
    // does not make paid features look locked.
    if (resolvedUserRef.current !== user.id) {
      try {
        const raw = await AsyncStorage.getItem(tierCacheKey(user.id));
        const cached = parseCachedSubscriptionTier(raw ? JSON.parse(raw) : null);
        const cachedTier = cached ? getUsableOfflineTier(cached, user.id) : null;
        if (cachedTier && isCurrentRequest()) {
          setIsUsingCachedTier(true);
          commitTierInfo(cachedTier);
          setRequestLoading(false);
        }
      } catch (error) {
        log.warn("Could not load cached subscription tier", error);
      }
      if (!isCurrentRequest()) return;
    }

    try {
      // Bounded: a dead connection must fall back to the cached tier instead of holding the
      // export and paid-feature gates in a loading state.
      const subResult = await withTimeout(
        supabase
          .from("subscriptions")
          .select(
            "plan, status, trial_ends_at, pending_tier, pending_tier_start_date, cancel_at_period_end, grace_period_end, current_period_end, billing_cycle, pending_billing_cycle"
          )
          .eq("user_id", user.id)
          .maybeSingle(),
        SUBSCRIPTION_REQUEST_TIMEOUT_MS,
        "Subscription request timed out",
      );
      if (!isCurrentRequest()) return;
      const { error: subError } = subResult;
      let sub = subResult.data;

      if (subError) {
        reportError(subError, {
          feature: "tier",
          operation: "fetch_subscription",
          extra: { code: subError.code },
        });
        await loadOfflineTierOrFree();
        return;
      }

      if (!sub) {
        const { error: bootstrapError } = await supabase.functions.invoke("billing-bootstrap-subscription", { body: {} });
        if (bootstrapError) {
          reportError(bootstrapError, {
            feature: "tier",
            operation: "create_trial_subscription",
            extra: { code: bootstrapError.code },
          });
          await loadOfflineTierOrFree();
          return;
        }
        const refreshed = await supabase.from("subscriptions")
          .select("plan, status, trial_ends_at, pending_tier, pending_tier_start_date, cancel_at_period_end, grace_period_end, current_period_end, billing_cycle, pending_billing_cycle")
          .eq("user_id", user.id)
          .maybeSingle();
        if (refreshed.error || !refreshed.data) {
          if (refreshed.error) reportError(refreshed.error, { feature: "tier", operation: "read_bootstrapped_subscription", extra: { code: refreshed.error.code } });
          await loadOfflineTierOrFree();
          return;
        }
        sub = refreshed.data;
      }

      // 3. Existing subscription — compute tier
      const tier = (sub.plan as UserTier) || "free";
      const trialEndsAt = sub.trial_ends_at;
      let pendingTier = sub.pending_tier as UserTier | null;
      let pendingTierStartDate = sub.pending_tier_start_date;
      const cancelAtPeriodEnd = sub.cancel_at_period_end ?? false;
      const subStatus = sub.status ?? null;
      const graceEnd = sub.grace_period_end ?? null;

      const now = new Date();

      // The server janitor owns subscription writes. A due scheduled downgrade is
      // reflected locally while the server processes the same policy.
      if (pendingTier && pendingTierStartDate) {
        const startDate = new Date(pendingTierStartDate.replace(' ', 'T'));
        const trialExpiryString = trialEndsAt?.replace(' ', 'T');
        const trialExpiry = trialExpiryString ? new Date(trialExpiryString) : null;

        const isAtActivationTime = !isNaN(startDate.getTime()) && startDate <= now;
        const isTrialOver = !trialExpiry || isNaN(trialExpiry.getTime()) || trialExpiry <= now;

        if (isAtActivationTime && isTrialOver) {
          const jbc = sub.billing_cycle === "yearly" || sub.billing_cycle === "quarterly" || sub.billing_cycle === "monthly" ? sub.billing_cycle : "monthly";
          const jpbc = sub.pending_billing_cycle === "yearly" || sub.pending_billing_cycle === "quarterly" || sub.pending_billing_cycle === "monthly" ? sub.pending_billing_cycle : null;
          await commitServerTierInfo(withBilling(getTierInfo(pendingTier, trialEndsAt, null, null, false, pendingTier === "free" ? "expired" : "active", null), jbc, jpbc), sub.current_period_end ?? null);
          return;
        }
      }

      // Expire trials with no pending tier
      if (!pendingTier && trialEndsAt) {
        const trialExpiry = trialEndsAt.includes(' ')
          ? new Date(trialEndsAt.replace(' ', 'T'))
          : new Date(trialEndsAt);

        if (!isNaN(trialExpiry.getTime()) && trialExpiry <= now && tier !== "free") {
          log.info(`[Tier] Trial ended; showing free tier while server policy catches up: ${user.id}`);
          await commitServerTierInfo(withBilling(getTierInfo("free", trialEndsAt, null, null, false)), sub.current_period_end ?? null);
          return;
        }
      }

      const bc = sub?.billing_cycle === "yearly" || sub?.billing_cycle === "quarterly" || sub?.billing_cycle === "monthly"
        ? sub.billing_cycle
        : "monthly";
      const pbc =
        sub?.pending_billing_cycle === "yearly" ||
        sub?.pending_billing_cycle === "quarterly" ||
        sub?.pending_billing_cycle === "monthly"
          ? sub.pending_billing_cycle
          : null;

      await commitServerTierInfo({
        ...getTierInfo(
          tier,
          trialEndsAt,
          pendingTier,
          pendingTierStartDate,
          cancelAtPeriodEnd,
          subStatus,
          graceEnd
        ),
        billingCycle: bc,
        pendingBillingCycle: pbc,
      }, sub.current_period_end ?? null);
    } catch (err) {
      log.error("Fatal error in loadTier:", err);
        await loadOfflineTierOrFree();
    } finally {
      if (isCurrentRequest()) setRequestLoading(false);
    }
  }, [authLoading, user]);

  useEffect(() => {
    const request = setTimeout(() => {
      void loadTier();
    }, 0);
    return () => clearTimeout(request);
  }, [loadTier]);

  useEffect(() => {
    const currentUserId = user?.id;
    if (!currentUserId) return;
    let active = true;
    const retry = () => {
      void recoverPendingPaystackCheckouts(currentUserId).then((recovered) => {
        if (active && recovered && user?.id === currentUserId) void loadTier();
      }).catch(() => log.warn("Could not retry pending Paystack checkout recovery"));
    };
    retry();
    const intervalId = setInterval(retry, 15_000);
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") retry();
    });
    return () => {
      active = false;
      clearInterval(intervalId);
      appStateSubscription.remove();
    };
  }, [loadTier, recoverPendingPaystackCheckouts, user?.id]);

  return (
    <TierContext.Provider
      value={{
        tier: tierInfo.tier,
        effectiveTier: tierInfo.effectiveTier,
        isOnTrial: tierInfo.isOnTrial,
        trialEndsAt: tierInfo.trialEndsAt,
        canAccessBudget: tierInfo.canAccessBudget,
        canExportExpenses: tierInfo.canExportExpenses,
        canAccessAIChat: tierInfo.canAccessAIChat,
        canAccessSME: tierInfo.canAccessSME,
        pendingTier: tierInfo.pendingTier ?? null,
        pendingTierStartDate: tierInfo.pendingTierStartDate ?? null,
        cancelAtPeriodEnd: tierInfo.cancelAtPeriodEnd ?? false,
        subscriptionStatus: tierInfo.subscriptionStatus ?? null,
        isInGracePeriod: tierInfo.isInGracePeriod ?? false,
        gracePeriodEnd: tierInfo.gracePeriodEnd ?? null,
        billingCycle: tierInfo.billingCycle ?? "monthly",
        pendingBillingCycle: tierInfo.pendingBillingCycle ?? null,
        isLoading,
        isUsingCachedTier,
        subscriptionRefreshUnavailable,
        refreshTier: loadTier,
        refreshTierForDecision: async () => {
          await loadTier();
          return tierInfoRef.current;
        },
      }}
    >
      {children}
    </TierContext.Provider>
  );
}

export function useTierContext(): TierContextValue {
  const context = useContext(TierContext);
  if (!context) {
    throw new Error("useTierContext must be used within TierProvider");
  }
  return context;
}
