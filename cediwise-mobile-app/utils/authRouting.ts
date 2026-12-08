import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { getPostHogOptional } from "@/utils/analytics/posthogClientRef";
import { router, useNavigationContainerRef } from "expo-router";
import type { StoredAuthData } from "./auth";
import { log } from "./logger";
import { shouldShowNamePrompt } from "./namePrompt";
import { getPostAuthRoute } from "./profileVitals";

/**
 * Leave authenticated stacks and land on `/auth` with a single-screen history so
 * the device back button cannot return to pre-logout screens.
 */
export function resetNavigationToAuth(navigationRef: ReturnType<typeof useNavigationContainerRef>): void {
  try {
    if (navigationRef.isReady()) {
      navigationRef.dispatch({ type: "RESET", payload: { index: 0, routes: [{ name: "auth/index" }] } });
      return;
    }
  } catch (e) {
    log.warn("resetNavigationToAuth: reset failed", e);
  }
  try {
    router.dismissAll();
  } catch (e) {
    log.warn("resetNavigationToAuth: dismissAll failed", e);
  }
  router.replace("/auth");
}

/**
 * Navigate as the only screen, so Android Back and the iOS swipe cannot return
 * to onboarding or sign-in while signed in.
 */
function replaceHistory(route: Parameters<typeof router.replace>[0]): void {
  if (router.canDismiss?.()) router.dismissAll();
  router.replace(route);
}

/**
 * After auth is persisted: optionally collect display name, then run post-login routing.
 * Call after persisting auth and refreshing AuthContext (caller's responsibility).
 */
export async function routeAfterAuth(
  stored: StoredAuthData,
  shouldNavigate: () => boolean = () => true,
): Promise<void> {
  const userId = stored.user.id;
  if (!stored.user?.name?.trim()) {
    if (await shouldShowNamePrompt(userId)) {
      if (shouldNavigate()) replaceHistory("/auth/name");
      return;
    }
  }
  await onLoginSuccess(userId, shouldNavigate);
}

/**
 * Central post-login: resolve route from personalization status and navigate.
 * Call after persisting auth and refreshing AuthContext (caller's responsibility).
 */
export async function onLoginSuccess(
  userId: string,
  shouldNavigate: () => boolean = () => true,
): Promise<void> {
  const route = await getPostAuthRoute(userId);
  // The caller may have moved on while the server was slow to answer.
  if (!shouldNavigate()) return;
  replaceHistory(route);
  getPostHogOptional()?.capture(ANALYTICS_EVENTS.authLoginCompleted, {
    source: "onLoginSuccess",
  });
}
