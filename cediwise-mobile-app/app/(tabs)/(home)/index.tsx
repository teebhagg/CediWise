import { RefreshStatus } from "@/components/common/RefreshStatus";
import { useAutoSyncOnFocus } from "@/hooks/useAutoSyncOnFocus";
import { PullRefreshControl, PullRefreshRow } from "@/components/common/PullRefresh";
import { useRouter, useFocusEffect, useIsFocused } from "expo-router";
import { useAnnouncementInboxStore } from "@/stores/notificationsStore";
import { useBudgetStore } from "@/stores/budgetStore";
import { useProfileVitalsStore } from "@/stores/profileVitalsStore";
import { useVaultStore } from "@/stores/vaultStore";
import { Bell, MessageSquareText, Plus, RefreshCw, Smartphone, User, WifiOff } from "lucide-react-native";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { isIOS26OrLater } from "@/components/header/IOSHeaderButton";
import { NativeLargeTitleSubtitle } from "@/components/header/NativeTabStack";
import type { HeaderButtonSpec } from "@/components/header/headerTypes";
import { FinanceHeaderStrip, FINANCE_STRIP_HEIGHT } from "@/components/features/finance/FinanceHeaderStrip";
import { useFinanceSuggestion } from "@/hooks/useFinanceSuggestion";
import { Pressable } from "@/components/PlatformPressable";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  DEFAULT_STANDARD_HEIGHT,
  ExpandedHeader,
} from "@/components/CediWiseHeader";
import { useExpandedHeaderScroll } from "@/components/header/useExpandedHeaderScroll";
import {
  getExpandedHeaderNativeScrollPaddingTop,
  getNativeExpandedHeaderSnapProps,
  getNativeHeaderScrollInsetAdjustmentBehavior,
  usesIOS26NativeHeader,
} from "@/utils/screenHeaderInsets";
import { Avatar } from "heroui-native";

import { BatchTransactionModal } from "@/components/BatchTransactionModal";
import { DiscoveryHeroCard } from "@/components/features/home/DiscoveryHeroCard";
import { MonthlyActivitiesCard } from "@/components/features/home/MonthlyActivitiesCard";
import { VaultHeroCard } from "@/components/features/home/VaultHeroCard";
import { VitalHeroCard } from "@/components/features/home/VitalHeroCard";
import { VitalHeroSkeleton } from "@/components/features/home/VitalHeroSkeleton";
import { WhatsNewGuideCard } from "@/components/features/home/WhatsNewGuideCard";
import { useHomeScreenState } from "@/components/features/home/useHomeScreenState";
import { MoMoImportStatusCard } from "@/components/features/momo/MoMoImportStatusCard";
import { areasDueForRetry, refreshStaleSyncAreas, staleSyncAreas, type SyncArea } from "@/utils/homeSyncNotice";
import { NotificationOptInCard } from "@/components/features/home/NotificationOptInCard";
import { AuthRecoveryReminder } from "@/components/features/auth/AuthRecoveryReminder";
import { Card } from "@/components/Card";
import { CardStack } from "@/components/CardStack";
import { CustomBottomSheet } from "@/components/common/CustomBottomSheet";
import { PeriodicFeedbackPromptModal } from "@/components/feedback/PeriodicFeedbackPromptModal";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { useTierContext } from "@/contexts/TierContext";
import { useTourContext } from "@/contexts/TourContext";
import { useSmartTip } from "@/hooks/useSmartTip";
import { useWhatsNew } from "@/hooks/useWhatsNew";
import { useUpdateCheckContext } from "@/contexts/UpdateCheckContext";
import { useAppToast } from "@/hooks/useAppToast";
import { useConnectivity } from "@/hooks/useConnectivity";
import { usePeriodicFeedbackPrompt } from "@/hooks/usePeriodicFeedbackPrompt";
import { useStoreReviewPrompt } from "@/hooks/useStoreReviewPrompt";
import { useHomeVisitSummary } from "@/hooks/useHomeVisitSummary";
import { useVariableIncome } from "@/hooks/useVariableIncome";
import { usePaymentEditor } from "@/components/features/budget/usePaymentEditor";
import { VariableIncomeCard } from "@/components/features/budget/VariableIncomeCard";
import { completeNotificationGate, enablePushNotifications, shouldShowNotificationPermissionGate } from "@/services/notifications";
import { isCycleEnded } from "@/utils/budgetCycleRollover";
import { canShowFeedbackPrompt, recoveryErrorHidesWhatsNew, shouldShowNotificationOptIn, shouldSuppressRoutineHomePrompts } from "@/utils/homePromptPriority";
import { getSmsImportApiUrl, isMoMoSmsLiveImportEnvEnabled } from "@/constants/smsImport";
import { formatCurrency } from "@/utils/formatCurrency";
import { TourZone, } from "react-native-lumen";
import { useTourScrollRef } from "@/hooks/useTourScrollRef";
import {
  markMomoImportHomeIntroSeen,
  readMomoImportHomeIntroSeen,
  readMomoImportIntroPending,
  shouldShowMoMoImportIntro,
} from "@/utils/momoImportIntro";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import {
  readPendingPersonalizationSetup,
  retryPendingPersonalizationSetup,
} from "@/utils/personalizationSetupSync";
import {
  getAccountOnboardingRecord,
  retryPendingVitalsSkipSync,
} from "@/utils/onboardingState";

/** iPhone apps cannot read the Messages inbox, so iOS never offers a scan. */
const IOS_MOMO_INTRO_POINTS = [
  {
    icon: MessageSquareText,
    iconColor: "#60A5FA",
    title: "Paste one message",
    detail: "Paste a MoMo SMS to log that expense in your budget.",
  },
  {
    icon: Smartphone,
    iconColor: "#E2E8F0",
    title: "Or use a Shortcut",
    detail: "Send recent MoMo messages to CediWise, then check each one before saving.",
  },
] as const;

const ANDROID_MOMO_INTRO_POINTS = [
  {
    icon: RefreshCw,
    iconColor: "#34D399",
    title: "Scan SMS",
    detail: "Pick 2, 7, or 30 days. We list the MoMo expenses we find. Nothing is logged yet.",
  },
  {
    icon: MessageSquareText,
    iconColor: "#60A5FA",
    title: "Or paste one",
    detail: "Paste one MoMo SMS to log that expense in your budget.",
  },
  {
    icon: Smartphone,
    iconColor: "#E2E8F0",
    title: "Capture settings",
    detail: "The phone icon turns on automatic logging of new MoMo expenses.",
  },
] as const;

const ANDROID_MOMO_PASTE_ONLY_INTRO_POINTS = [
  {
    icon: MessageSquareText,
    iconColor: "#60A5FA",
    title: "Paste one message",
    detail: "Paste a MoMo SMS to review and log that expense in your budget.",
  },
] as const;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "black",
  },
  profileButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.1)",
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
  /** Same chrome as profile button but no overflow:hidden — badge sits outside the circle. */
  bellIconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.1)",
    justifyContent: "center",
    alignItems: "center",
  },
  bellButtonWrap: {
    position: "relative",
    width: 36,
    height: 36,
    marginRight: 6,
    overflow: "visible",
  },
  bellBadge: {
    position: "absolute",
    top: -5,
    right: -5,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 10,
    backgroundColor: "#10b981",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#000000",
    zIndex: 2,
  },
});

export default function DashboardScreen() {
  const headerScrollIndicator = useHeaderScrollIndicator();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const finance = useFinanceSuggestion();
  const { showError, showSuccess } = useAppToast();
  const { check: checkForUpdate, canUseApp } = useUpdateCheckContext();
  const { isConnected } = useConnectivity();
  const {
    startActiveOnboardingIfEligible,
    onboardingLoaded,
    activeOnboardingState,
    state1Status,
    state2Status,
    isTourActive,
  } = useTourContext();
  const { setScrollRef } = useTourScrollRef();
  const { scrollY, pullY, scrollHandler, expandedHeight, headerInsetTop } = useExpandedHeaderScroll({ nativeTabTitle: true });
  const inboxUnreadCount = useAnnouncementInboxStore((s) => s.unreadCount);
  const inboxUserId = useAnnouncementInboxStore((s) => s.loadedForUserId);
  const inboxError = useAnnouncementInboxStore((s) => s.lastError);
  const inboxLastFetchedAt = useAnnouncementInboxStore((s) => s.lastFetchedAt);
  const vaultError = useVaultStore((s) => s.lastError);
  const budgetQueue = useBudgetStore((s) => s.queue);

  const {
    user,
    headerTitle,
    headerCollapsedTitle,
    headerSubtitle,
    authLoading,
    isHomeLoading,
    budgetLoadError,
    budgetRemoteError,
    profileLoadError,
    profileUnavailable,
    setupCompleted,
    handleProfilePress,
    budgetState,
    budgetTotals,
    activeCycleId,
    cycleCategories,
    recentExpenses,
    submitBatchTransactions,
    reload,
    incomeTaxSummary,
    refreshing,
    handleRefresh,
    silentRefresh,
    showExpenseModal,
    setShowExpenseModal,
  } = useHomeScreenState();
  const userId = user?.id ?? null;
  const inboxBelongsToUser = !!userId && inboxUserId === userId;
  const inboxUnread = inboxBelongsToUser ? inboxUnreadCount : 0;
  const showInboxError = inboxBelongsToUser && !!inboxError;
  const hasPendingBudgetSync = budgetQueue?.userId === userId && budgetQueue.items.length > 0;
  const hasHomeRecoveryError = Boolean(
    budgetLoadError || budgetRemoteError || profileLoadError || vaultError || showInboxError,
  );
  const income = useVariableIncome(userId, budgetState, activeCycleId);
  const payments = usePaymentEditor(income);
  const visitSummary = useHomeVisitSummary(userId, budgetState);
  const canAddExpense =
    !isHomeLoading && !budgetLoadError &&
    setupCompleted &&
    Boolean(activeCycleId) &&
    cycleCategories.length > 0;

  const tourEligibleFirstRun = useMemo(() => {
    if (!onboardingLoaded || !activeOnboardingState) return false;
    const currentStatus =
      activeOnboardingState === "state_1_unpersonalized"
        ? state1Status
        : state2Status;
    return currentStatus === "never_seen";
  }, [
    onboardingLoaded,
    activeOnboardingState,
    state1Status,
    state2Status,
  ]);

  const {
    modalVisible: feedbackPromptRequested,
    modalWorking: feedbackPromptWorking,
    onLater: feedbackPromptLater,
    onNeverAsk: feedbackPromptNeverAsk,
    submitQuickRating,
  } = usePeriodicFeedbackPrompt({
    userId: user?.id,
    userEmail: user?.email,
    authLoading,
    isHomeLoading: isHomeLoading || !canUseApp,
    setupCompleted,
    onboardingLoaded,
    tourEligibleFirstRun,
  });

  const submitQuickRatingWithThanks = useCallback(
    async (rating: number, details?: string | null) => {
      const result = await submitQuickRating(rating, details);
      if (result.ok) {
        showSuccess("Thanks!", "Your feedback helps us improve CediWise.");
      }
      return result;
    },
    [submitQuickRating, showSuccess],
  );

  const activeCycle = budgetState?.cycles?.find((cycle) => cycle.id === activeCycleId);
  const cycleEnded = !isHomeLoading && setupCompleted && !!activeCycle && isCycleEnded(activeCycle.endDate);


  const handleRefreshWithUpdateCheck = useCallback(async () => {
    await handleRefresh();
    void checkForUpdate();
  }, [handleRefresh, checkForUpdate]);

  useAutoSyncOnFocus(() => silentRefresh());

  const tourZonesReady = canUseApp && !isHomeLoading && !profileUnavailable && onboardingLoaded;

  useFocusEffect(
    useCallback(() => {
      if (!onboardingLoaded || !tourZonesReady || !activeOnboardingState) {
        return;
      }

      const currentStatus =
        activeOnboardingState === "state_1_unpersonalized"
          ? state1Status
          : state2Status;

      // `in_progress` also restarts: the tour skips it if Home already finished.
      if (currentStatus !== "never_seen" && currentStatus !== "in_progress") {
        return;
      }

      void startActiveOnboardingIfEligible("home");
    }, [
      activeOnboardingState,
      onboardingLoaded,
      startActiveOnboardingIfEligible,
      state1Status,
      state2Status,
      tourZonesReady,
    ]),
  );

  const handleSeeAllPress = useCallback(() => {
    router.push("/expenses");
  }, [router]);

  useEffect(() => {
    if (!user?.id) return;
    void useAnnouncementInboxStore.getState().refresh(user.id);
  }, [user?.id]);

  const isFocused = useIsFocused();
  const [homeIntro, setHomeIntro] = useState<{
    seen: boolean;
    pendingSince: string | null;
    now: number;
  } | null>(null);
  const [personalizationSyncPending, setPersonalizationSyncPending] = useState(false);
  const [vitalsSkipSyncPending, setVitalsSkipSyncPending] = useState(false);
  const [recoveryReminderVisible, setRecoveryReminderVisible] = useState(false);
  const [notificationPromptForUser, setNotificationPromptForUser] = useState<string | null>(null);
  const [enablingNotifications, setEnablingNotifications] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!userId) {
        setPersonalizationSyncPending(false);
        setVitalsSkipSyncPending(false);
        return;
      }
      let active = true;
      void Promise.all([
        readPendingPersonalizationSetup(userId),
        getAccountOnboardingRecord(userId),
      ]).then(([pendingSetup, onboarding]) => {
        if (!active) return;
        setPersonalizationSyncPending(!!pendingSetup);
        setVitalsSkipSyncPending(
          onboarding.vitalsSkipped === true && onboarding.vitalsSkippedSyncPending === true,
        );
      });
      return () => {
        active = false;
      };
    }, [userId]),
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (!userId || !setupCompleted) {
        return () => { active = false; };
      }
      void shouldShowNotificationPermissionGate().then((shouldShow) => {
        if (active) setNotificationPromptForUser(shouldShow ? userId : null);
      }).catch(() => {
        if (active) setNotificationPromptForUser(null);
      });
      return () => { active = false; };
    }, [setupCompleted, userId]),
  );

  const retryPersonalizationSync = useCallback(async () => {
    if (!userId) return;
    const result = await retryPendingPersonalizationSetup(userId);
    setPersonalizationSyncPending(!result.ok);
    if (result.ok) {
      await useProfileVitalsStore.getState().refresh({ force: true });
      showSuccess("Setup synced", "Your profile and budget are up to date.");
    } else {
      showError("Setup still syncing", result.error ?? "Check your connection and try again.");
    }
  }, [showError, showSuccess, userId]);

  const retryVitalsSkipSync = useCallback(async () => {
    if (!userId) return;
    const synced = await retryPendingVitalsSkipSync(userId);
    setVitalsSkipSyncPending(!synced);
    if (synced) {
      showSuccess("Skip choice synced", "Your choice will apply on this account's other devices.");
    } else {
      showError("Skip choice still syncing", "Check your connection and try again.");
    }
  }, [showError, showSuccess, userId]);

  const staleAreas = staleSyncAreas({
    budget: Boolean(budgetRemoteError && !budgetLoadError),
    profile: Boolean(profileLoadError),
    vault: Boolean(vaultError),
    updates: Boolean(showInboxError),
    setup: personalizationSyncPending,
    choice: vitalsSkipSyncPending,
  });
  // Retry by itself first; the card is only for what still fails while online.
  const lastAutoRetry = useRef<Partial<Record<SyncArea, number>>>({});
  const staleKey = staleAreas.join();
  useEffect(() => {
    if (isConnected === false) {
      lastAutoRetry.current = {}; // reconnecting retries at once
      return;
    }
    const now = Date.now();
    const due = areasDueForRetry(staleAreas, lastAutoRetry.current, now);
    if (!userId || due.length === 0) return;
    for (const area of due) lastAutoRetry.current[area] = now;
    // Same refreshers as "Try again", without its success and failure toasts.
    void refreshStaleSyncAreas(due, {
      budget: () => handleRefresh(),
      profile: () => useProfileVitalsStore.getState().refresh(),
      vault: () => useVaultStore.getState().refreshFromRemote(),
      updates: () => useAnnouncementInboxStore.getState().refresh(userId),
      setup: async () => {
        const result = await retryPendingPersonalizationSetup(userId);
        setPersonalizationSyncPending(!result.ok);
        if (result.ok) await useProfileVitalsStore.getState().refresh({ force: true });
      },
      choice: async () => {
        if (await retryPendingVitalsSkipSync(userId)) setVitalsSkipSyncPending(false);
      },
    });
    // staleKey stands in for staleAreas, which is a new array on every render.
  }, [staleKey, isConnected, userId]);
  // No manual card: stale sources retry on their own (see above) and keep their last values meanwhile.

  const enableNotifications = useCallback(async () => {
    if (!userId || enablingNotifications) return;
    setEnablingNotifications(true);
    try {
      const enabled = await enablePushNotifications(userId);
      setNotificationPromptForUser(null);
      if (enabled) showSuccess("Reminders on", "You’ll get expense reminders twice a week.");
    } catch {
      showError("Couldn’t enable reminders", "You can try again from Profile.");
    } finally {
      setEnablingNotifications(false);
    }
  }, [enablingNotifications, showError, showSuccess, userId]);

  const dismissNotificationPrompt = useCallback(async () => {
    await completeNotificationGate();
    setNotificationPromptForUser(null);
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (!user?.id) {
        setHomeIntro(null);
        return;
      }
      let cancelled = false;
      void Promise.all([
        readMomoImportHomeIntroSeen(user.id),
        readMomoImportIntroPending(user.id),
      ]).then(([seen, pendingSince]) => {
        if (cancelled) return;
        setHomeIntro((current) => {
          // The clock only matters while an intro is pending; otherwise keep
          // the same object so focusing Home does not re-render it.
          const unchanged =
            current?.seen === seen &&
            current.pendingSince === pendingSince &&
            (seen || !pendingSince);
          return unchanged ? current : { seen, pendingSince, now: Date.now() };
        });
      });
      return () => {
        cancelled = true;
      };
    }, [user]),
  );

  // MoMo import is announced by the What's New card; the blocking intro sheet is retired.
  const showMoMoImportIntro = false;

  const homeAttention = {
    hasPendingSync: hasPendingBudgetSync || personalizationSyncPending,
    hasRecoveryError: hasHomeRecoveryError || personalizationSyncPending ||
      vitalsSkipSyncPending || isConnected === false,
    isTourActive,
  };
  const feedbackPromptVisible = canShowFeedbackPrompt({
    requested: feedbackPromptRequested && !recoveryReminderVisible,
    ...homeAttention,
  });
  const routinePromptBlockers = {
    feedbackVisible: feedbackPromptVisible,
    momoIntroVisible: showMoMoImportIntro,
    ...homeAttention,
    // Account recovery shows alone: no optional cards or prompts beside it.
    hasRecoveryError: homeAttention.hasRecoveryError || recoveryReminderVisible,
  };
  const suppressRoutineHomePrompts = shouldSuppressRoutineHomePrompts(routinePromptBlockers);
  // A slow profile read holds the What's New card back, but never pulls away one already on screen.
  const whatsNewShownFor = useRef<string | null>(null);
  const suppressWhatsNewCard = shouldSuppressRoutineHomePrompts({
    ...routinePromptBlockers,
    hasRecoveryError: recoveryErrorHidesWhatsNew({
      profileError: Boolean(profileLoadError),
      otherError: Boolean(
        budgetLoadError || budgetRemoteError || vaultError || showInboxError ||
          personalizationSyncPending || vitalsSkipSyncPending || isConnected === false ||
          recoveryReminderVisible,
      ),
      cardShown: whatsNewShownFor.current === userId,
    }),
  });
  const whatsNew = useWhatsNew({
    userId,
    setupCompleted,
    firstRunGuideStatus: state2Status,
    isTourActive,
    suppressCard: suppressWhatsNewCard,
  });
  if (whatsNew.display) whatsNewShownFor.current = userId;
  const showNotificationPrompt = shouldShowNotificationOptIn({
    eligible: notificationPromptForUser === userId && setupCompleted,
    whatsNewReady: whatsNew.ready,
    whatsNewVisible: Boolean(whatsNew.entry),
    ...routinePromptBlockers,
  });
  // Paid plans get their tip on Budget. One optional card at a time here.
  const { canAccessBudget } = useTierContext();
  const tip = useSmartTip("home");
  const homeTip = canAccessBudget || suppressRoutineHomePrompts || whatsNew.display || showNotificationPrompt ? null : tip;

  useStoreReviewPrompt({
    userId: user?.id,
    ready: canUseApp && !authLoading && !isHomeLoading && setupCompleted && onboardingLoaded && !tourEligibleFirstRun,
    hasSavedTransaction: (budgetState?.transactions.length ?? 0) > 0,
    feedbackVisible: feedbackPromptVisible,
    blockingPromptVisible: shouldSuppressRoutineHomePrompts({
      ...routinePromptBlockers,
      whatsNewVisible: Boolean(whatsNew.entry),
    }),
  });

  const dismissMoMoImportIntro = useCallback(
    (openImport: boolean) => {
      if (user?.id) void markMomoImportHomeIntroSeen(user.id);
      setHomeIntro((current) => current && { ...current, seen: true });
      if (openImport) router.push("/profile/import-sms" as never);
    },
    [router, user],
  );

  const homeHeaderActions = [
    isConnected === false && (
      <View
        key="offline"
        className="mr-1 px-2 py-1 rounded-full bg-rose-500/15 border border-rose-500/30 flex-row items-center gap-1">
        <WifiOff size={12} color="#FCA5A5" />
        <Text className="text-red-300 font-medium text-[10px]">Offline</Text>
      </View>
    ),
    !authLoading && (
      <Pressable
        key="updates-inbox"
        {...(inboxUnread > 0
          ? { badge: inboxUnread > 99 ? "99+" : inboxUnread }
          : null)}
        onPress={() => router.push("/notifications/inbox")}
        style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
        accessibilityLabel={
          inboxUnread > 0
            ? `Updates inbox, ${inboxUnread > 99 ? "more than 99" : inboxUnread} unread`
            : "Updates inbox"
        }
        accessibilityRole="button">
        <View style={styles.bellButtonWrap} collapsable={false}>
          <View style={styles.bellIconButton}>
            <Bell size={20} color="#E2E8F0" />
          </View>
          {inboxUnread > 0 ? (
            <View pointerEvents="none" style={styles.bellBadge} accessibilityElementsHidden>
              <Text className="text-white text-[10px] font-bold">
                {inboxUnread > 99 ? "99+" : inboxUnread}
              </Text>
            </View>
          ) : null}
        </View>
      </Pressable>
    ),
    !authLoading && (
      <Pressable
        key="profile"
        onPress={handleProfilePress}
        style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
        accessibilityRole="button"
        accessibilityLabel="Open profile">
        <View collapsable={false} style={{ position: "relative", width: 36, height: 36 }}>
          <View style={styles.profileButton}>
            <Avatar alt={user?.name ?? "User"} size="sm">
              {user?.avatar && <Avatar.Image source={{ uri: user.avatar }} />}
              <Avatar.Fallback>
                {user?.avatar ? null : <User size={18} color="#E2E8F0" />}
              </Avatar.Fallback>
            </Avatar>
          </View>
        </View>
      </Pressable>
    ),
  ].filter(Boolean);
  const homeNativeActions: HeaderButtonSpec[] = [
    ...(authLoading ? [] : [
      {
        id: "inbox",
        accessibilityLabel: inboxUnread > 0 ? `Updates inbox, ${inboxUnread} unread` : "Updates inbox",
        systemImage: "bell" as const,
        badge: inboxUnread > 0 ? (inboxUnread > 99 ? "99+" : inboxUnread) : undefined,
        onPress: () => router.push("/notifications/inbox"),
      },
    ]),
    ...(authLoading ? [] : [
      {
        id: "profile",
        accessibilityLabel: "Open profile",
        systemImage: "person.crop.circle" as const,
        onPress: handleProfilePress,
      },
    ]),
  ];

  const nativeHeader = Platform.OS === "ios" && isIOS26OrLater();
  return (
    <View style={styles.container} collapsable={false} className="flex-1 bg-background">
      <ExpandedHeader
        nativeTabTitle
        scrollY={scrollY}
        title={headerTitle}
        collapsedTitle={headerCollapsedTitle}
        subtitle={headerSubtitle}
        expandedCentered={false}
        bottom={finance.suggestion ? <View style={{ paddingHorizontal: 20 }}><FinanceHeaderStrip finance={finance} inset={false} /></View> : undefined}
        bottomHeight={finance.suggestion ? FINANCE_STRIP_HEIGHT : undefined}
        actions={homeHeaderActions}
        nativeActions={usesIOS26NativeHeader() ? homeNativeActions : undefined}
      />

      <RefreshStatus refreshing={refreshing} />
      <Animated.ScrollView
        ref={setScrollRef}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        snapToOffsets={usesIOS26NativeHeader() ? undefined : [0, expandedHeight - DEFAULT_STANDARD_HEIGHT]}
        snapToEnd={false}
        decelerationRate="fast"
        {...getNativeExpandedHeaderSnapProps(expandedHeight)}
        className="flex-1"
        contentContainerStyle={{
          paddingTop: usesIOS26NativeHeader() ? 12 : getExpandedHeaderNativeScrollPaddingTop(headerInsetTop, {
            expandedHeight,
            contentGap: 12,
          }),
          paddingBottom: Math.max(insets.bottom, 10) + 68 + 16,
          paddingHorizontal: 20,
        }}
        contentInsetAdjustmentBehavior={usesIOS26NativeHeader() ? "automatic" : getNativeHeaderScrollInsetAdjustmentBehavior()}
        refreshControl={
          <PullRefreshControl
            pullY={pullY} scrollY={scrollY}
            refreshing={refreshing}
            onRefresh={handleRefreshWithUpdateCheck}
          />
        }
        showsVerticalScrollIndicator={false} {...headerScrollIndicator}>
        <PullRefreshRow pullY={pullY} refreshing={refreshing} />
        <NativeLargeTitleSubtitle text={headerSubtitle} />
        <View className="bg-background gap-4">
          {nativeHeader && finance.suggestion ? (
            <View style={{ paddingHorizontal: 0 }}>
              <FinanceHeaderStrip finance={finance} inset={false} />
            </View>
          ) : (
            <View style={{ height: finance.suggestion ? FINANCE_STRIP_HEIGHT : 0 }} />
          )}
          <AuthRecoveryReminder onVisibleChange={setRecoveryReminderVisible} />
          {cycleEnded ? (
            <Card tone="accent" padding="sm" className="gap-2">
              <Text className="text-emerald-100 font-semibold">Your budget cycle ended</Text>
              <Text className="text-slate-300 text-sm">Start a new cycle so new spending counts in the right month.</Text>
              <PrimaryButton onPress={() => router.push("/(tabs)/(budget)" as never)}>Start new cycle</PrimaryButton>
            </Card>
          ) : null}
          {whatsNew.display ? (
            <WhatsNewGuideCard
              title={whatsNew.display?.title ?? ""}
              body={whatsNew.display?.body ?? ""}
              canSnooze={whatsNew.canSnooze}
              onOpen={whatsNew.open}
              onLater={whatsNew.later}
              onDismiss={whatsNew.dismiss}
            />
          ) : null}
          {showNotificationPrompt ? (
            <NotificationOptInCard
              loading={enablingNotifications}
              onEnable={() => { void enableNotifications(); }}
              onDismiss={() => { void dismissNotificationPrompt(); }}
            />
          ) : null}
          {homeTip ? <CardStack items={[homeTip]} /> : null}
          {budgetLoadError && (
            <Card tone="warning" padding="sm" className="gap-2">
              <Text className="text-amber-100 font-semibold">Budget couldn’t load</Text>
              <Text className="text-slate-300 text-sm">{budgetState ? 'Showing your last loaded budget. It may be out of date.' : 'Your budget is unavailable. Try again to load it.'}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Retry loading budget" onPress={() => { void reload(); }}  hitSlop={12} className="self-start min-h-[44px] px-2 py-2">
                <Text className="text-emerald-400 font-semibold">Try again</Text>
              </Pressable>
            </Card>
          )}
          {isHomeLoading ? (
            <VitalHeroSkeleton />
          ) : profileUnavailable ? null : budgetLoadError && !budgetState ? null : !setupCompleted ? (
            <TourZone
              stepKey="state1-home-setup"
              name="Start with your budget profile"
              description="Begin here to build a budget around your payday and spending style. It takes about 2 minutes."
              shape="rounded-rect"
              borderRadius={35}>
              <View collapsable={false}>
                <DiscoveryHeroCard />
              </View>
            </TourZone>
          ) : (
            <>
              <TourZone
                stepKey="state2-home-vitals"
                name="Your money snapshot"
                description="This card gives you a quick view of your financial position so you know where you stand at a glance."
                shape="rounded-rect"
                borderRadius={16}>
                <View collapsable={false}>
                  {income.current ? (
                    <VariableIncomeCard income={income} onAdd={payments.add} />
                  ) : (
                    <VitalHeroCard
                      incomeTaxSummary={incomeTaxSummary}
                      budgetTotals={budgetTotals}
                    />
                  )}
                </View>
              </TourZone>
              {canAddExpense ? (
                <View collapsable={false} style={{ width: "100%" }}>
                  <Pressable
                    onPress={async () => {
                      try {
                        await Haptics.selectionAsync();
                      } catch {
                        // Haptics are optional; opening expense entry is not.
                      }
                      setShowExpenseModal(true);
                    }}
                    accessibilityLabel="Add expense"
                    accessibilityHint="Opens expense entry."
                    accessibilityRole="button"
                    className="w-full min-h-[48px] rounded-full py-3 bg-emerald-500 flex-row items-center justify-center gap-2">
                      <Plus size={20} color="#000000" />
                    <Text className="font-normal text-base text-black text-center" style={{ flexShrink: 0 }}>Add expense</Text>
                  </Pressable>
                </View>
              ) : null}
              <MoMoImportStatusCard
                userId={user?.id}
                variant="home"
                transactions={budgetState?.transactions}
                activeCycleId={activeCycleId}
              />
              {visitSummary ? (
                <Card tone="accent" padding="sm" className="gap-2">
                  <Text className="text-emerald-100 font-semibold">Since your last visit</Text>
                  <Text className="text-slate-200 text-sm">
                    {visitSummary.count} new expense{visitSummary.count === 1 ? "" : "s"} logged · ₵{formatCurrency(visitSummary.total)} total
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="View expenses logged since your last visit"
                    onPress={handleSeeAllPress}
                    hitSlop={12}
                    className="self-start min-h-[44px] px-2 py-2">
                    <Text className="text-emerald-300 font-semibold">View expenses</Text>
                  </Pressable>
                </Card>
              ) : null}
              <TourZone
                stepKey="state2-home-vault"
                name="Your Savings Vault"
                description={income.current
                  ? "Money you choose to save is kept here. Tap it to see the history or set a starting balance."
                  : "Money left unspent at the end of each pay cycle is added here. Tap it to see the history or set a starting balance."}
                shape="rounded-rect"
                borderRadius={16}>
                <View collapsable={false}>
                  <VaultHeroCard />
                </View>
              </TourZone>
              <TourZone
                stepKey="state2-home-activities"
                name="Your recent activity"
                description={
                  canAddExpense
                    ? "Review your latest expenses here. Add expense is just below your money snapshot."
                    : "Review your latest expenses here."
                }
                shape="rounded-rect"
                borderRadius={16}>
                <View collapsable={false}>
                  <MonthlyActivitiesCard
                    recentExpenses={recentExpenses}
                    budgetState={budgetState}
                    onSeeAllPress={handleSeeAllPress}
                  />
                </View>
              </TourZone>
            </>
          )}
        </View>
      </Animated.ScrollView>
      {payments.sheets}
      {/* Outside the scroll view: an ancestor scroll view in the React tree takes
          the sheet's taps while the keyboard is open, even through a modal. */}
      {!isHomeLoading && setupCompleted ? (
        <BatchTransactionModal
          visible={showExpenseModal && canUseApp}
          categories={cycleCategories}
          onClose={() => {
            setShowExpenseModal(false);
          }}
          onSubmitAll={async () => {
            const result = await submitBatchTransactions();
            if (result.success) {
              setShowExpenseModal(false);
              void reload();
              if (result.count > 0) {
                showSuccess(
                  "Expenses logged",
                  `${result.count} expense${result.count === 1 ? "" : "s"} logged`,
                );
              }
            } else if (result.count > 0) {
              await reload();
              showError(
                "Partial save",
                `${result.count} expense${result.count === 1 ? "" : "s"} queued; fix remaining drafts in the modal.`,
              );
            } else {
              showError("Not saved", "No expenses were saved. Please try again.");
            }
          }}
        />
      ) : null}
      <PeriodicFeedbackPromptModal
        visible={feedbackPromptVisible && canUseApp}
        working={feedbackPromptWorking}
        onLater={feedbackPromptLater}
        onNeverAsk={feedbackPromptNeverAsk}
        submitQuickRating={submitQuickRatingWithThanks}
        onSubmitError={(title, message) => showError(title, message)}
      />
    </View>
  );
}
