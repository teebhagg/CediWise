import { authTokens } from "@/constants/authTokens";
import { useAuth } from "@/hooks/useAuth";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import {
  extractUserData,
  getStoredAuthData,
  persistAuthAndVerify,
  refreshStoredSession,
} from "../utils/auth";
import { routeAfterAuth } from "../utils/authRouting";
import { log } from "../utils/logger";
import { supabase } from "../utils/supabase";
import { reportError } from "../utils/telemetry";
import {
  getAuthSessionEpoch,
  isAuthSessionEpochCurrent,
  isAuthSessionExplicitlyInvalidated,
} from "../utils/authSessionPolicy";

const MAX_RETRIES = 2;
/** After this, a saved sign-in opens the app without waiting for the server. */
const STARTUP_DEADLINE_MS = 3000;

export default function Index() {
  const [isLoading, setIsLoading] = useState(true);
  const { refreshAuth } = useAuth();
  const cancelledRef = useRef(false);
  const startupAuthEpochRef = useRef<number | null>(null);
  const canCommitStartup = useCallback(() => {
    const expectedEpoch = startupAuthEpochRef.current;
    return expectedEpoch !== null &&
      !cancelledRef.current &&
      isAuthSessionEpochCurrent(expectedEpoch) &&
      !isAuthSessionExplicitlyInvalidated();
  }, []);

  const checkSession = useCallback(async () => {
    try {
      if (!canCommitStartup()) return;
      if (!supabase) {
        if (canCommitStartup()) router.replace("/auth");
        return;
      }
      // 1) Fast path: use local auth, refreshing if needed.
      const storedAuth = await refreshStoredSession();
      if (!canCommitStartup()) return;
      if (storedAuth?.user?.id) {
        log.debug("Using stored auth data for user:", storedAuth.user.email);
        await refreshAuth();
        if (!canCommitStartup()) return;
        await routeAfterAuth(storedAuth, canCommitStartup);
        return;
      }

      // 2) Fallback: check Supabase persisted session and store locally.
      const { data, error } = await supabase.auth.getSession();
      if (!canCommitStartup()) return;
      if (error) {
        log.error("Session check error:", error);
        if (canCommitStartup()) router.replace("/onboarding");
        return;
      }

      if (data.session?.user) {
        const userData = extractUserData(data.session.user);
        const expiresIn = data.session.expires_in ?? 3600;
        const expiresAt =
          typeof (data.session as { expires_at?: number }).expires_at === "number"
            ? (data.session as { expires_at: number }).expires_at * 1000
            : Date.now() + expiresIn * 1000;

        const stored = await persistAuthAndVerify({
          accessToken: data.session.access_token,
          refreshToken: data.session.refresh_token ?? "",
          expiresIn,
          expiresAt,
          user: userData,
        });
        if (!canCommitStartup()) return;
        if (!stored?.user?.id) {
          log.error("Auth data not persisted; not navigating");
          if (canCommitStartup()) router.replace("/onboarding");
          return;
        }
        await refreshAuth();
        if (!canCommitStartup()) return;
        await routeAfterAuth(stored, canCommitStartup);
        return;
      }

      log.debug("No session found, redirecting to onboarding");
      if (canCommitStartup()) router.replace("/onboarding");
    } catch (e) {
      log.error("Error checking session:", e);
      throw e;
    } finally {
      setIsLoading(false);
    }
  }, [canCommitStartup, refreshAuth]);

  useEffect(() => {
    cancelledRef.current = false;
    const startupAuthEpoch = getAuthSessionEpoch();
    startupAuthEpochRef.current = startupAuthEpoch;
    let retries = 0;

    const run = async () => {
      while (retries <= MAX_RETRIES) {
        if (!canCommitStartup()) return;
        setIsLoading(true);
        try {
          await checkSession();
          return;
        } catch (e) {
          retries++;
          if (retries > MAX_RETRIES) {
            log.error("Session check failed after retries:", e);
            reportError(e, {
              feature: "auth",
              operation: "index_session_retries",
              screen: "/index",
            });
            if (canCommitStartup()) router.replace("/onboarding");
            return;
          }
          await new Promise((r) => setTimeout(r, 500 * retries));
        }
      }
    };

    const deadline = setTimeout(async () => {
      const saved = await getStoredAuthData();
      if (
        !saved?.user?.id ||
        !canCommitStartup()
      ) return;
      cancelledRef.current = true;
      log.warn("Startup timed out; opening with the saved sign-in");
      void refreshAuth();
      router.replace("/(tabs)/(home)");
    }, STARTUP_DEADLINE_MS);

    void run();
    return () => {
      clearTimeout(deadline);
      cancelledRef.current = true;
    };
  }, [canCommitStartup, checkSession, refreshAuth]);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: authTokens.background,
        justifyContent: "center",
        alignItems: "center",
      }}>
      {isLoading && (
        <>
          <ActivityIndicator size="large" color={authTokens.spinner} />
          <Text
            style={{
              color: authTokens.textMuted,
              marginTop: 12,
              fontFamily: "Figtree-Regular",
            }}>
            Loading...
          </Text>
        </>
      )}
    </View>
  );
}
