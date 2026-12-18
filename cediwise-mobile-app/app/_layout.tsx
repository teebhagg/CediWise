import Constants from "expo-constants";
import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as Sentry from "@sentry/react-native";
import * as SplashScreen from "expo-splash-screen";
// import { StatusBar } from 'expo-status-bar';
import { AnimatedLaunchScreen } from "@/components/launch/AnimatedLaunchScreen";
import {
  advanceLaunchGate,
  isAppTreeMounted,
  type LaunchGate,
} from "@/components/launch/launchMountGate";
import { TriggerProvider } from "@/contexts/TriggerContext";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import * as WebBrowser from "expo-web-browser";
import { HeroUINativeProvider } from "heroui-native";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  Platform,
  StatusBar,
  View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "react-native-reanimated";
import {
  KeyboardProvider,
} from "react-native-keyboard-controller";
import { initialWindowMetrics,
  SafeAreaListener,
  SafeAreaProvider, } from "react-native-safe-area-context";
import { Uniwind } from "uniwind";

import { AnalyticsIdentitySync } from "../components/AnalyticsIdentitySync";
import { AnalyticsRouteObserver } from "../components/AnalyticsRouteObserver";
import { IOSUnifiedHeader } from "@/components/header/IOSUnifiedHeader";
import {
  isIOS26OrLater,
} from "@/components/header/IOSHeaderButton";
import { MoMoSmsImportLifecycle } from "../components/features/profile/MoMoSmsImportLifecycle";
import { RootErrorBoundary } from "../components/RootErrorBoundary";
import { TourErrorBoundary } from "../components/tour/TourErrorBoundary";
import { AuthProvider } from "../contexts/AuthContext";
import { PendingAISelectionsProvider } from "@/utils/aiSelections";
import {
  IS_PRODUCTION_PUSH_BUILD,
  initProductionPushServices,
} from "@/utils/productionPush";
import { TierProvider } from "../contexts/TierContext";
import { IOSHeaderCoordinatorProvider } from "../contexts/IOSHeaderCoordinatorContext";
import { UpdateCheckProvider } from "@/contexts/UpdateCheckContext";
import {
  TourProvider,
  TourProviderFallback,
} from "../contexts/TourContext";
import { useAuth } from "../hooks/useAuth";
import { useAuthRefresh } from "../hooks/useAuthRefresh";
import { useBudget } from "../hooks/useBudget";
import { useConnectivity } from "../hooks/useConnectivity";
import { reportError } from "../utils/telemetry";
import { installAppGlobalErrorHandlers } from "../utils/globalErrorHandlers";
import { useBudgetAggregateSync } from "@/hooks/useBudgetAggregateSync";
import { useBudgetPreferenceBootstrap } from "../hooks/useBudgetPreferenceBootstrap";
import { initNotificationSystem } from "../services/notifications";
import { useCashFlowStore } from "../stores/cashFlowStore";
import { useDebtStore } from "../stores/debtStore";
import { usePersonalizationStore } from "../stores/personalizationStore";
import { useProfileVitalsStore } from "../stores/profileVitalsStore";
import { useRecurringExpensesStore } from "../stores/recurringExpensesStore";
import { useBudgetStore } from "../stores/budgetStore";
import { useVaultStore } from "../stores/vaultStore";
import { useSMELedgerStore } from "../stores/smeLedgerStore";
import { loadBudgetBatchDrafts } from "../utils/budgetStorage";
import { advanceDueBudgetCycles } from "../utils/budgetCycleAutoRollover";
import { readEditConflictsForRollover } from "../utils/editConflicts";
import {
  hasHydratedThisSession,
  setHydratedThisSession,
} from "../utils/budgetHydrateSession";
import { syncTaxConfig } from "../utils/taxSync";
import "./globals.css";
import { PostHogProvider } from "posthog-react-native";

initProductionPushServices();

// M7: Single-theme product — `Uniwind.setTheme("dark")` matches `app.json` `userInterfaceStyle: "dark"`.
Uniwind.setTheme("dark");

SplashScreen.preventAutoHideAsync();
// Cross-fade from the native logo into the animated wordmark.
SplashScreen.setOptions({ fade: true, duration: 250 });

const hideNativeSplash = () => SplashScreen.hideAsync();

// Catch uncaught JS errors and unhandled promise rejections app-wide. Runs once at module load.
installAppGlobalErrorHandlers();
let sessionHydratedOwner: { userId: string; vaultEpoch: number } | null = null;

/**
 * Budget wiring: `useBudget` runs here for `hydrateFromRemote` / sync; `useBudgetPreferenceBootstrap`
 * needs its own `useBudget` for bootstrap actions. `TriggerProvider` (outer layout) also calls
 * `useBudget` for literacy trigger signals. `budgetStore.initForUser` is idempotent per user after
 * the first successful load so these mounts do not thrash disk/loading.
 */
function AppShell() {
  const { user } = useAuth();
  const activeUserIdRef = useRef<string | null>(user?.id ?? null);
  activeUserIdRef.current = user?.id ?? null;
  const { hydrateFromRemote, syncNow } = useBudget(user?.id);
  useBudgetAggregateSync(user?.id);
  useBudgetPreferenceBootstrap(user?.id);
  const sessionBootstrapUserRef = useRef<string | null>(null);
  const lastForegroundSyncRef = useRef(0);
  const FOREGROUND_SYNC_MIN_MS = 45_000;

  const advanceCyclesIfSafe = useCallback(async (userId: string) => {
    const isReady = async () => {
      if (activeUserIdRef.current !== userId) return false;
      await useBudgetStore.getState().refreshQueue(userId);
      if (activeUserIdRef.current !== userId) return false;
      const budget = useBudgetStore.getState();
      // Automatic Savings only run when the account has automation on. This also waits
      // for the remote preferences, because `state` stays null until they load.
      if (
        budget.state?.prefs.budgetEngineMode !== "auto_apply_safe_rules" ||
        budget.userId !== userId ||
        !budget.draftBatchReady ||
        budget.isSyncing ||
        (budget.queue?.items.length ?? 0) > 0 ||
        budget.draftBatchTransactions.length > 0 ||
        (await loadBudgetBatchDrafts(userId)).length > 0 ||
        activeUserIdRef.current !== userId
      ) return false;
      const conflicts = await readEditConflictsForRollover(userId);
      const latest = useBudgetStore.getState();
      return conflicts.length === 0 && activeUserIdRef.current === userId &&
        latest.userId === userId && latest.draftBatchReady && !latest.isSyncing &&
        (latest.queue?.items.length ?? 0) === 0 && latest.draftBatchTransactions.length === 0;
    };
    if (!(await isReady())) return;
    await advanceDueBudgetCycles(userId, isReady);
  }, []);

  useEffect(() => {
    void initNotificationSystem(user?.id ?? null).catch((error) =>
      reportError(error, { feature: "notifications", operation: "initialize" }),
    );
  }, [user?.id]);

  useEffect(() => {
    const userId = user?.id;
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" || !userId) return;
      void initNotificationSystem(userId).catch((error) =>
        reportError(error, { feature: "notifications", operation: "foreground_initialize" }),
      );
      const now = Date.now();
      if (now - lastForegroundSyncRef.current < FOREGROUND_SYNC_MIN_MS) return;
      lastForegroundSyncRef.current = now;
      void (async () => {
        await syncNow();
        if (activeUserIdRef.current !== userId) return;
        try {
          await advanceCyclesIfSafe(userId);
        } catch (error) {
          reportError(error, { feature: "budget", operation: "foreground_cycle_rollover" });
        }
        if (activeUserIdRef.current !== userId) return;
        await hydrateFromRemote({ force: true });
        if (activeUserIdRef.current === userId) await useVaultStore.getState().initForUser(userId);
      })().catch((error) =>
        reportError(error, { feature: "sync", operation: "foreground_refresh" }),
      );
    });
    return () => sub.remove();
  }, [user?.id, syncNow, hydrateFromRemote, advanceCyclesIfSafe]);

  // Send writes queued while offline as soon as the network returns.
  const { isConnected } = useConnectivity();
  const wasOfflineRef = useRef(false);
  useEffect(() => {
    if (isConnected === false) {
      wasOfflineRef.current = true;
      return;
    }
    const userId = user?.id;
    if (!isConnected || !wasOfflineRef.current || !userId) return;
    wasOfflineRef.current = false;
    void (async () => {
      await syncNow();
      if (activeUserIdRef.current !== userId) return;
      try {
        await advanceCyclesIfSafe(userId);
      } catch (error) {
        reportError(error, { feature: "budget", operation: "reconnect_cycle_rollover" });
      }
      if (activeUserIdRef.current !== userId) return;
      await hydrateFromRemote({ force: true });
      if (activeUserIdRef.current !== userId) return;
      await useVaultStore.getState().initForUser(userId);
      if (activeUserIdRef.current !== userId) return;
      const smeSync = await import("../utils/smeSync");
      await smeSync.flushSMEQueue(userId);
    })().catch((error) => reportError(error, { feature: "sync", operation: "reconnect_flush" }));
  }, [isConnected, user?.id, syncNow, hydrateFromRemote, advanceCyclesIfSafe]);

  // Central Bootstrap: Initialize all critical data stores as soon as user is ready.
  useEffect(() => {
    let cancelled = false;
    if (!user?.id) {
      sessionBootstrapUserRef.current = null;
      sessionHydratedOwner = null;
      useVaultStore.getState().prepareForUser(null);
      return () => {
        cancelled = true;
      };
    }
    const userId = user.id;
    useVaultStore.getState().prepareForUser(userId);
    const vaultEpoch = useVaultStore.getState().logoutEpoch;
    const isCurrent = () => {
      const state = useVaultStore.getState();
      return !cancelled && state.userId === userId && state.logoutEpoch === vaultEpoch;
    };

    // 1. Personalization & Profile Vitals & SME Data (Parallel)
    void usePersonalizationStore.getState().initForUser(userId);
    void useProfileVitalsStore.getState().initForUser(userId);
    void useSMELedgerStore.getState().initForUser(userId);
    void useCashFlowStore.getState().initForUser(userId);
    void useRecurringExpensesStore.getState().initForUser(userId);
    void useDebtStore.getState().initForUser(userId);

    // 2. Session sync: push queue, pull remote, then mark hydrated (once per session)
    if (
      (hasHydratedThisSession() &&
        sessionHydratedOwner?.userId === userId &&
        sessionHydratedOwner?.vaultEpoch === vaultEpoch) ||
      sessionBootstrapUserRef.current === userId
    ) {
      return () => {
        cancelled = true;
      };
    }
    sessionBootstrapUserRef.current = userId;

    void (async () => {
      let vaultInitAttempted = false;
      try {
        await syncNow();
        if (!isCurrent()) return;
        try {
          await advanceCyclesIfSafe(userId);
        } catch (error) {
          reportError(error, { feature: "budget", operation: "startup_cycle_rollover" });
        }
        if (!isCurrent()) return;
        const budgetHydrate = await hydrateFromRemote();
        if (!isCurrent()) return;
        // A failed hydrate must not mark the session hydrated; the next start retries it.
        // Only a real success counts; undefined means the hydrate never ran for this user.
        const budgetHydrated = budgetHydrate?.ok === true;
        vaultInitAttempted = true;
        await useVaultStore.getState().initForUser(userId);
        if (!isCurrent()) return;
        const smeSync = await import("../utils/smeSync");
        if (!isCurrent()) return;
        await smeSync.hydrateSMEFromRemote(userId);
        if (!isCurrent()) return;
        await useSMELedgerStore.getState().initForUser(userId);
        if (!isCurrent()) return;
        await smeSync.flushSMEQueue(userId);
        if (!isCurrent()) return;
        if (budgetHydrated) setHydratedThisSession();
        sessionHydratedOwner = budgetHydrated ? { userId, vaultEpoch } : null;
      } catch {
        if (isCurrent()) {
          if (!vaultInitAttempted) {
            vaultInitAttempted = true;
            try {
              await useVaultStore.getState().initForUser(userId);
            } catch {
              // Vault init owns its error state; keep this bootstrap retryable.
            }
          }
          if (isCurrent()) sessionBootstrapUserRef.current = null;
        }
      }
    })();
    return () => {
      cancelled = true;
      if (sessionBootstrapUserRef.current === userId) {
        sessionBootstrapUserRef.current = null;
      }
    };
  }, [user?.id, hydrateFromRemote, syncNow]);

  return (
    <View style={{ flex: 1, backgroundColor: "black" }}>
      <AnalyticsRouteObserver />
      <MoMoSmsImportLifecycle />
      <StatusBar />
      <SafeAreaListener
        onChange={({ insets }) => {
          Uniwind.updateInsets(insets);
        }}>
        <IOSHeaderCoordinatorProvider>
          <View style={{ flex: 1 }}>
        <ThemeProvider value={Platform.OS === "ios" ? DarkTheme : DefaultTheme}>
        <UpdateCheckProvider>
        <Stack screenOptions={Platform.OS === "ios" ? { headerShown: false } : undefined}>
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen
            name="(tabs)"
            options={isIOS26OrLater()
              ? {
                  headerShown: true,
                  headerTransparent: true,
                  title: "CediWise",
                  headerBackVisible: false,
                  headerTintColor: "#F8FAFC",
                  headerTitleStyle: { color: "#F8FAFC" },
                  headerShadowVisible: false,
                  headerLargeTitleEnabled: true,
                  headerLargeTitleStyle: { color: "#F8FAFC" },
                  headerLargeTitleShadowVisible: false,
                  scrollEdgeEffects: {
                    top: "soft",
                    bottom: "automatic",
                    left: "automatic",
                    right: "automatic",
                  },
                }
              : { headerShown: false }}
          />
          <Stack.Screen name="profile" options={{ headerShown: false }} />
          <Stack.Screen name="queue" options={{ headerShown: false }} />
          <Stack.Screen name="vitals" options={{ headerShown: false }} />
          <Stack.Screen name="budget" options={{ headerShown: false }} />
          <Stack.Screen
            name="budget-templates"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="debt-dashboard"
            options={{ headerShown: false }}
          />
          <Stack.Screen name="debt" options={{ headerShown: false }} />
          <Stack.Screen
            name="recurring-expenses"
            options={{ headerShown: false }}
          />
          <Stack.Screen name="expenses" options={{ headerShown: false }} />
          <Stack.Screen name="auth/index" options={{ headerShown: false }} />
          <Stack.Screen name="auth/otp" options={{ headerShown: false }} />
          <Stack.Screen name="auth/name" options={{ headerShown: false }} />
          <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
          <Stack.Screen name="auth/dev-email-otp" options={{ headerShown: false }} />
          <Stack.Screen
            name="onboarding"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="onboarding-demos"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="notifications"
            options={{ headerShown: false }}
          />
          <Stack.Screen name="feedback" options={{ headerShown: false }} />
          <Stack.Screen name="ai-chat" options={{ headerShown: false }} />
          <Stack.Screen name="literacy" options={{ headerShown: false }} />
          <Stack.Screen
            name="salary-calculator"
            options={{ headerShown: false }}
          />
          <Stack.Screen name="terms" options={{ headerShown: false }} />
          <Stack.Screen name="privacy" options={{ headerShown: false }} />
          <Stack.Screen name="(sme)" options={{ headerShown: false }} />
          <Stack.Screen name="upgrade" options={{ headerShown: false }} />
          <Stack.Screen name="subscription" options={{ headerShown: false }} />
          <Stack.Screen name="vault" options={{ headerShown: false }} />
        </Stack>
            {Platform.OS === "ios" ? <IOSUnifiedHeader /> : null}
        </UpdateCheckProvider>
        </ThemeProvider>
          </View>
        </IOSHeaderCoordinatorProvider>
      </SafeAreaListener>
    </View>
  );
}

function RootLayout() {

  // Keeps tokens fresh while app is in foreground/resumed.
  useAuthRefresh();

  const [fontsLoaded] = useFonts({
    "Figtree-Light": require("../assets/fonts/Figtree-Light.ttf"),
    "Figtree-Regular": require("../assets/fonts/Figtree-Regular.ttf"),
    "Figtree-Medium": require("../assets/fonts/Figtree-Medium.ttf"),
    "Figtree-Bold": require("../assets/fonts/Figtree-Bold.ttf"),
  });

  useEffect(() => {
    WebBrowser.maybeCompleteAuthSession();

    void syncTaxConfig().catch((error) =>
      reportError(error, { feature: "tax_config", operation: "startup_sync" }),
    );
    const taxConfigSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void syncTaxConfig().catch((error) =>
          reportError(error, { feature: "tax_config", operation: "foreground_sync" }),
        );
      }
    });

    return () => {
      taxConfigSubscription.remove();
    };
  }, [fontsLoaded]);

  useEffect(() => {
    const isExpoGo = (Constants.appOwnership ?? "") === "expo";
    if (
      (Platform.OS === "ios" || Platform.OS === "android") &&
      !isExpoGo
    ) {
      void import("@react-native-google-signin/google-signin")
        .then(({ GoogleSignin }) => {
          GoogleSignin.configure({
            webClientId:
              process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
              "758685762731-vh9reoikjerbsu8pbcigndi29tdb7fp9.apps.googleusercontent.com",
          });
        })
        .catch((e) => {
          console.warn("GoogleSignin.configure failed", e);
        });
    }
  }, []);

  // Fonts are bundled presentation polish; do not block the first app shell on their async load.
  const appIsReady = true;
  // The launch overlay paints first; the heavy app tree mounts after that so the
  // JS thread is free for the animation. See components/launch/launchMountGate.ts.
  const [launchGate, setLaunchGate] = useState<LaunchGate>("waiting");
  const handleLaunchVisible = useCallback(async () => {
    setLaunchGate((gate) => advanceLaunchGate(gate, "overlayVisible"));
    await hideNativeSplash();
  }, []);

  const appTree = (
    <RootErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <KeyboardProvider statusBarTranslucent>
          <BottomSheetModalProvider>
            <HeroUINativeProvider
            config={{
              devInfo: { stylingPrinciples: false },
              toast: {
                defaultProps: {
                  variant: "accent",
                  placement: "top",
                  animation: true,
                },
                // The default measured no top inset here, so toasts hid behind the camera cutout.
                insets: { top: (initialWindowMetrics?.insets.top ?? 0) + 8 },
              },
            }}>
            <SafeAreaProvider>
              <AuthProvider>
                  <PendingAISelectionsProvider>
                    <AnalyticsIdentitySync />
                    <TierProvider>
                      <TourErrorBoundary
                        fallback={
                          <TourProviderFallback>
                            <TriggerProvider>
                              <AppShell />
                            </TriggerProvider>
                          </TourProviderFallback>
                        }>
                        <TourProvider>
                          <TriggerProvider>
                            <AppShell />
                          </TriggerProvider>
                        </TourProvider>
                      </TourErrorBoundary>
                    </TierProvider>
                  </PendingAISelectionsProvider>
              </AuthProvider>
            </SafeAreaProvider>
          </HeroUINativeProvider>
        </BottomSheetModalProvider>
        </KeyboardProvider>
      </GestureHandlerRootView>
    </RootErrorBoundary>
  );

  const posthogEnabled = IS_PRODUCTION_PUSH_BUILD;
  const posthogKey = process.env.EXPO_PUBLIC_POSTHOG_API_KEY ?? "disabled";
  const posthogHost =
    process.env.EXPO_PUBLIC_POSTHOG_HOST ?? "https://eu.i.posthog.com";

  return (
    <PostHogProvider
      apiKey={posthogKey}
      options={{
        host: posthogHost,
        captureAppLifecycleEvents: posthogEnabled,
        disabled: !posthogEnabled,
      }}
      autocapture={false}>
      {isAppTreeMounted(launchGate) ? appTree : null}
      <AnimatedLaunchScreen onVisible={handleLaunchVisible} appReady={appIsReady} />
    </PostHogProvider>
  );
}

export default Sentry.wrap(RootLayout);
