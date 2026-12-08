import { PullRefreshControl, PullRefreshRow } from "@/components/common/PullRefresh";
import { useRouter, useFocusEffect, useIsFocused } from "expo-router";
import { useAnnouncementInboxStore } from "@/stores/notificationsStore";
import { useBudgetStore } from "@/stores/budgetStore";
import { useProfileVitalsStore } from "@/stores/profileVitalsStore";
import { useVaultStore } from "@/stores/vaultStore";
import { Bell, MessageSquareText, Plus, RefreshCw, Smartphone, WifiOff } from "lucide-react-native";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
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
import { refreshStaleSyncAreas, staleSyncAreas, syncNoticeCopy } from "@/utils/homeSyncNotice";
import { NotificationOptInCard } from "@/components/features/home/NotificationOptInCard";
import { AuthRecoveryReminder } from "@/components/features/auth/AuthRecoveryReminder";
import { Card } from "@/components/Card";
import { CustomBottomSheet } from "@/components/common/CustomBottomSheet";
import { PeriodicFeedbackPromptModal } from "@/components/feedback/PeriodicFeedbackPromptModal";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { useTourContext } from "@/contexts/TourContext";
import { useWhatsNew } from "@/hooks/useWhatsNew";
import { useUpdateCheckContext } from "@/contexts/UpdateCheckContext";
import { useAppToast } from "@/hooks/useAppToast";
import { useConnectivity } from "@/hooks/useConnectivity";
import { usePeriodicFeedbackPrompt } from "@/hooks/usePeriodicFeedbackPrompt";
import { useStoreReviewPrompt } from "@/hooks/useStoreReviewPrompt";
import { useHomeVisitSummary } from "@/hooks/useHomeVisitSummary";
import { completeNotificationGate, enablePushNotifications, shouldShowNotificationPermissionGate } from "@/services/notifications";
import { shouldShowNotificationOptIn, shouldSuppressRoutineHomePrompts } from "@/utils/homePromptPriority";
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

function StatusCard({ title, detail, onRetry, label }: { title: string; detail: string; onRetry: () => void; label: string }) {
  return (
    <Card tone="warning" padding="sm" className="gap-2">
      <Text className="text-amber-100 font-semibold">{title}</Text>
      <Text className="text-slate-300 text-sm">{detail}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onRetry} className="self-start py-2">
        <Text className="text-emerald-400 font-semibold">Try again</Text>
      </Pressable>
    </Card>
  );
}

export default function DashboardScreen() {
  const headerScrollIndicator = useHeaderScrollIndicator();
  const router = useRouter();
  const insets = useSafeAreaInsets();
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
  const { scrollY, pullY, scrollHandler, expandedHeight, headerInsetTop } = useExpandedHeaderScroll();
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
    modalVisible: feedbackPromptVisible,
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

  const staleAreas = staleSyncAreas({
    budget: Boolean(budgetRemoteError && !budgetLoadError),
    profile: Boolean(profileLoadError),
    vault: Boolean(vaultError),
    updates: Boolean(showInboxError),
  });
  const staleCopy = syncNoticeCopy(staleAreas);
  // One Try again refreshes every stale source together.
  const refreshStale = useCallback(() => refreshStaleSyncAreas(staleAreas, {
    budget: () => handleRefresh(),
    profile: () => useProfileVitalsStore.getState().refresh(),
    vault: () => useVaultStore.getState().refreshFromRemote(),
    updates: () => (userId ? useAnnouncementInboxStore.getState().refresh(userId) : Promise.resolve()),
  }), [staleAreas, handleRefresh, userId]);

  const handleRefreshWithUpdateCheck = useCallback(async () => {
    await handleRefresh();
    void checkForUpdate();
  }, [handleRefresh, checkForUpdate]);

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

  const showMoMoImportIntro =
    canUseApp &&
    homeIntro !== null &&
    shouldShowMoMoImportIntro({
      userId: user?.id,
      ...homeIntro,
      setupCompleted,
      importAvailable: Boolean(getSmsImportApiUrl()),
      hasPendingSync: hasPendingBudgetSync,
      hasRecoveryError: hasHomeRecoveryError,
      // A minimal setup can have no categories yet; the cycle is enough.
      budgetReady: Boolean(activeCycleId),
      onboardingLoaded,
      isTourActive,
      tourStatus: state2Status,
      feedbackPromptVisible,
      isFocused,
    });

  const routinePromptBlockers = {
    feedbackVisible: feedbackPromptVisible,
    momoIntroVisible: showMoMoImportIntro,
    hasPendingSync: hasPendingBudgetSync || personalizationSyncPending,
    hasRecoveryError: hasHomeRecoveryError || personalizationSyncPending ||
      vitalsSkipSyncPending || isConnected === false,
  };
  const suppressRoutineHomePrompts = shouldSuppressRoutineHomePrompts(routinePromptBlockers);

  const whatsNew = useWhatsNew({
    userId,
    setupCompleted,
    firstRunGuideStatus: state2Status,
    isTourActive,
    suppressCard: suppressRoutineHomePrompts,
  });
  const showNotificationPrompt = shouldShowNotificationOptIn({
    eligible: notificationPromptForUser === userId && setupCompleted,
    whatsNewVisible: Boolean(whatsNew.entry),
    ...routinePromptBlockers,
  });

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

  return (
    <View style={styles.container} collapsable={false} className="flex-1 bg-background">
      <ExpandedHeader
        scrollY={scrollY}
        title={headerTitle}
        collapsedTitle={headerCollapsedTitle}
        subtitle={headerSubtitle}
        expandedCentered={false}
        actions={[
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
                    <Avatar.Fallback>{user?.name?.charAt(0) ?? "U"}</Avatar.Fallback>
                  </Avatar>
                </View>
              </View>
            </Pressable>
          ),
        ].filter(Boolean)}
      />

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
          paddingTop: getExpandedHeaderNativeScrollPaddingTop(headerInsetTop, {
            expandedHeight,
            contentGap: 12,
          }),
          paddingBottom: Math.max(insets.bottom, 10) + 68 + 16,
          paddingHorizontal: 20,
        }}
        contentInsetAdjustmentBehavior={getNativeHeaderScrollInsetAdjustmentBehavior()}
        refreshControl={
          <PullRefreshControl
            pullY={pullY} scrollY={scrollY}
            refreshing={refreshing}
            onRefresh={handleRefreshWithUpdateCheck}
          />
        }
        showsVerticalScrollIndicator={false} {...headerScrollIndicator}>
        <PullRefreshRow pullY={pullY} refreshing={refreshing} />
        <View className="bg-background gap-4">
          <AuthRecoveryReminder />
          {whatsNew.entry ? (
            <WhatsNewGuideCard
              title={whatsNew.entry.title}
              body={whatsNew.entry.body}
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
          {budgetLoadError && (
            <Card tone="warning" padding="sm" className="gap-2">
              <Text className="text-amber-100 font-semibold">Budget couldn’t load</Text>
              <Text className="text-slate-300 text-sm">{budgetState ? 'Showing your last loaded budget. It may be out of date.' : 'Your budget is unavailable. Try again to load it.'}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Retry loading budget" onPress={() => { void reload(); }} className="self-start py-2">
                <Text className="text-emerald-400 font-semibold">Try again</Text>
              </Pressable>
            </Card>
          )}
          {staleAreas.length > 0 ? (
            <StatusCard
              title={staleCopy.title}
              detail={staleCopy.detail}
              onRetry={() => { void refreshStale(); }}
              label="Retry out-of-date data"
            />
          ) : null}
          {personalizationSyncPending ? (
            <StatusCard
              title="Your setup is saved on this device"
              detail="Your income and budget are waiting to sync. You can keep using CediWise while they upload."
              onRetry={() => { void retryPersonalizationSync(); }}
              label="Retry setup sync"
            />
          ) : null}
          {vitalsSkipSyncPending ? (
            <StatusCard
              title="Your skip choice is saved on this device"
              detail="It will apply on your other devices after it syncs."
              onRetry={() => { void retryVitalsSkipSync(); }}
              label="Retry skip choice sync"
            />
          ) : null}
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
                  <VitalHeroCard
                    incomeTaxSummary={incomeTaxSummary}
                    budgetTotals={budgetTotals}
                  />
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
                      <Plus size={20} color="#020617" />
                    <Text className="font-semibold text-base text-slate-900 text-center" style={{ flexShrink: 0 }}>Add expense</Text>
                  </Pressable>
                </View>
              ) : null}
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
                    className="self-start py-2">
                    <Text className="text-emerald-300 font-semibold">View expenses</Text>
                  </Pressable>
                </Card>
              ) : null}
              <VaultHeroCard
              />
              <MoMoImportStatusCard
                userId={user?.id}
                variant="home"
                transactions={budgetState?.transactions}
                activeCycleId={activeCycleId}
              />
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
      {showMoMoImportIntro ? (
        <CustomBottomSheet
          title="Import MoMo"
          titleIcon={<Smartphone color="#34D399" size={22} />}
          description={
            Platform.OS === "ios"
              ? "Turn MoMo messages into budget expenses. You check each one first."
              : isMoMoSmsLiveImportEnvEnabled()
                ? "Scan recent SMS for MoMo expenses, then review before adding them to your budget."
                : "Paste a MoMo payment text, then review it before adding it to your budget."
          }
          isOpen
          onOpenChange={(open) => {
            if (!open) dismissMoMoImportIntro(false);
          }}
        >
          <View className="mb-5 gap-4">
            {(Platform.OS === "ios"
              ? IOS_MOMO_INTRO_POINTS
              : isMoMoSmsLiveImportEnvEnabled()
                ? ANDROID_MOMO_INTRO_POINTS
                : ANDROID_MOMO_PASTE_ONLY_INTRO_POINTS
            ).map((point) => {
              const Icon = point.icon;
              return (
                <View key={point.title} className="flex-row items-start gap-3">
                  <Icon color={point.iconColor} size={20} style={{ marginTop: 1 }} />
                  <View className="min-w-0 flex-1">
                    <Text className="font-semibold text-white">{point.title}</Text>
                    <Text className="mt-0.5 text-sm leading-5 text-slate-400">{point.detail}</Text>
                  </View>
                </View>
              );
            })}
          </View>
          <View className="flex-row gap-3">
            <View className="flex-1">
              <SecondaryButton onPress={() => dismissMoMoImportIntro(false)}>Not now</SecondaryButton>
            </View>
            <View className="min-w-0 flex-1">
              <PrimaryButton onPress={() => dismissMoMoImportIntro(true)}>Import MoMo</PrimaryButton>
            </View>
          </View>
        </CustomBottomSheet>
      ) : null}
    </View>
  );
}
