import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AppState, AppStateStatus } from "react-native";
import { useNavigationContainerRef } from "expo-router";
import { cancelRemindersOnThisPhone, deactivateCurrentDeviceToken } from "../services/notifications";
import { stopAndClearNativeMoMoCapture } from "../services/androidMoMoQueue";
import {
  clearAuthData,
  getStoredAuthData,
  invalidateAuthSessionForLogout,
  runExclusiveAuthSessionOperation,
} from "../utils/auth";
import { resetNavigationToAuth } from "../utils/authRouting";
import { resetStoresOnLogout } from "../utils/resetStoresOnLogout";
import { suspendOnboardingRemotePersist } from "../utils/onboardingState";
import {
  cancelTourPersistence,
  clearPostVitalsHomeFirstOnboarding,
} from "../utils/tourSessionGuard";
import { log } from "../utils/logger";
import { supabase } from "../utils/supabase";

export type StoredUserData = {
  id: string;
  email: string;
  phone?: string;
  name?: string;
  avatar?: string;
  lastLogin: string;
};

type AuthContextValue = {
  user: StoredUserData | null;
  isLoading: boolean;
  logout: () => Promise<void>;
  /** Call after storing auth (e.g. OAuth callback, OTP success) */
  refreshAuth: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const navigationRef = useNavigationContainerRef();
  const [user, setUser] = useState<StoredUserData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const authEventDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  /** Bumps on auth transitions so stale async work cannot commit React state. */
  const authEventIdRef = useRef(0);
  /** True while `logout()` is in flight — avoids SIGNED_OUT racing logout navigation. */
  const isLoggingOutRef = useRef(false);
  const isMountedRef = useRef(true);

  const loadUser = useCallback(async (expectedToken: number) => {
    try {
      const authData = await getStoredAuthData();
      if (
        expectedToken !== authEventIdRef.current ||
        !isMountedRef.current
      ) {
        return;
      }
      setUser(authData?.user ?? null);
    } catch (e) {
      log.error("Error loading user:", e);
      if (
        expectedToken !== authEventIdRef.current ||
        !isMountedRef.current
      ) {
        return;
      }
      setUser(null);
    } finally {
      // Spinner: always clear when mounted so superseded loads / refreshAuth never strand `isLoading`.
      // `setUser` above remains gated by `expectedToken`.
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => {
      void loadUser(0);
    }, 0);
    return () => clearTimeout(timeout);
  }, [loadUser]);

  useEffect(() => {
    if (!supabase) return;

    const clearDebounce = () => {
      if (authEventDebounceRef.current) {
        clearTimeout(authEventDebounceRef.current);
        authEventDebounceRef.current = null;
      }
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "INITIAL_SESSION") return;

      if (event === "SIGNED_OUT") {
        invalidateAuthSessionForLogout();
        clearDebounce();
        if (isLoggingOutRef.current) {
          return;
        }
        setUser(null);
        setIsLoading(false);
        authEventIdRef.current += 1;
        const signedOutEventId = authEventIdRef.current;
        void runExclusiveAuthSessionOperation(async () => {
          const { data: currentSession } = await supabase!.auth.getSession();
          if (currentSession.session || signedOutEventId !== authEventIdRef.current) return;
          try {
            await resetStoresOnLogout();
          } catch (e) {
            log.warn("Auth state SIGNED_OUT cleanup:", e);
          }
          try {
            await clearAuthData();
          } catch (e) {
            log.warn("Auth state SIGNED_OUT cache cleanup:", e);
          }
          if (!isMountedRef.current) {
            return;
          }
          resetNavigationToAuth(navigationRef);
        });
        return;
      }

      clearDebounce();
      authEventDebounceRef.current = setTimeout(() => {
        authEventDebounceRef.current = null;
        authEventIdRef.current += 1;
        const tokenAtFire = authEventIdRef.current;
        void loadUser(tokenAtFire);
      }, 350);
    });

    return () => {
      clearDebounce();
      subscription.unsubscribe();
    };
  }, [loadUser, navigationRef]);

  useEffect(() => {
    const subscription = AppState.addEventListener(
      "change",
      (nextState: AppStateStatus) => {
        if (nextState === "active") {
          void loadUser(authEventIdRef.current);
        }
      },
    );
    return () => subscription.remove();
  }, [loadUser, navigationRef]);

  const logout = useCallback(async () => {
    invalidateAuthSessionForLogout();
    return runExclusiveAuthSessionOperation(async () => {
    invalidateAuthSessionForLogout();
    isLoggingOutRef.current = true;
    authEventIdRef.current += 1;
    suspendOnboardingRemotePersist();
    try {
      await stopAndClearNativeMoMoCapture();
    } catch (cleanupError) {
      log.warn("Could not stop native MoMo capture during logout:", cleanupError);
    }
    const userId = user?.id;
    if (userId) {
      try {
        await clearPostVitalsHomeFirstOnboarding(userId);
      } catch (cleanupError) {
        log.warn("Could not clear onboarding state during logout:", cleanupError);
      }
    }
    cancelTourPersistence();
    try {
      await cancelRemindersOnThisPhone();
    } catch (cleanupError) {
      log.warn("Could not cancel reminders during logout:", cleanupError);
    }
    try {
      if (userId) {
        try {
          await deactivateCurrentDeviceToken(userId);
        } catch (cleanupError) {
          log.warn("Could not deactivate the device token during logout:", cleanupError);
        }
      }
      if (supabase) {
        try {
          const { error } = await supabase.auth.signOut();
          if (error) {
            log.warn("Supabase signOut returned an error; clearing the local SDK session:", error);
            const { error: localError } = await supabase.auth.signOut({ scope: "local" });
            if (localError) log.warn("Local Supabase signOut failed:", localError);
          }
        } catch (e) {
          log.warn("Supabase signOut failed (continuing):", e);
        }
      }
      try {
        await resetStoresOnLogout();
      } catch (storeErr) {
        log.warn("resetStoresOnLogout failed (continuing logout):", storeErr);
      }
      await clearAuthData({ requireVerifiedCredentialRemoval: true });
    } catch (e) {
      log.error("Error during logout:", e);
      throw e;
    } finally {
      isLoggingOutRef.current = false;
      if (!isMountedRef.current) {
        return;
      }
      setUser(null);
      resetNavigationToAuth(navigationRef);
    }
    });
  }, [user?.id, navigationRef]);

  const refreshAuth = useCallback(async () => {
    authEventIdRef.current += 1;
    const token = authEventIdRef.current;
    if (!isMountedRef.current) return;
    setIsLoading(true);
    await loadUser(token);
  }, [loadUser]);

  return (
    <AuthContext.Provider value={{ user, isLoading, logout, refreshAuth }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
