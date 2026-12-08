import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform } from "react-native";

import { androidPlayStoreUrl, iosAppStoreUrl } from "@/constants/update";
import {
  type ActiveAppVersionPolicy,
  cacheConfirmedUpdatePolicy,
  getCurrentAppVersion,
  hasCachedUpdateDecision,
  isCurrentBuildOutdated,
  readActiveAppVersionPolicy,
  readCachedMandatoryUpdate,
} from "@/services/versionUpdatePolicy";
import { log } from "@/utils/logger";
import {
  canReleaseUpdateStartup,
  shouldApplyCachedUpdatePolicy,
  shouldApplyLateUpdatePolicy,
  startOptionalUpdateCheck,
} from "@/utils/updateStartup";

import { checkAndPromptUpdate } from "../services/inAppUpdates";

const POLICY_CHECK_TIMEOUT_MS = 8_000;
const OPTIONAL_ANDROID_CHECK_INTERVAL_MS = 10 * 60_000;

/** Checks the remote minimum version behind a bounded startup gate; cached decisions survive read failures. */
export function useUpdateCheck() {
  const [mandatoryVisible, setMandatoryVisible] = useState(false);
  const [releaseNotes, setReleaseNotes] = useState<string | null>(null);
  const [releaseVersion, setReleaseVersion] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [decisionReady, setDecisionReady] = useState(false);
  const [storeOpenError, setStoreOpenError] = useState<string | null>(null);
  const mountedRef = useRef(false);
  const policyConfirmedRef = useRef(false);
  const policyRequestGenerationRef = useRef(0);
  const latestAppliedPolicyGenerationRef = useRef(0);
  const inFlightRef = useRef(false);
  const inFlightPromiseRef = useRef<Promise<boolean> | null>(null);
  const lastOptionalAndroidCheckRef = useRef(0);

  const applyConfirmedPolicy = useCallback((policy: ActiveAppVersionPolicy | null, generation: number) => {
    if (generation <= latestAppliedPolicyGenerationRef.current) return null;
    latestAppliedPolicyGenerationRef.current = generation;
    policyConfirmedRef.current = true;
    const updateThreshold = policy?.minimumSupportedVersion ?? policy?.version;
    const outdated = updateThreshold ? isCurrentBuildOutdated(updateThreshold) : false;
    const mustUpdate = Boolean(policy?.requiresUpdate && outdated);
    setMandatoryVisible(mustUpdate);
    setReleaseNotes(mustUpdate ? policy?.releaseNotes ?? null : null);
    setReleaseVersion(mustUpdate ? updateThreshold ?? null : null);
    setStoreOpenError(null);
    void cacheConfirmedUpdatePolicy(policy);
    return mustUpdate;
  }, []);

  const check = useCallback((): Promise<boolean> => {
    if (!mountedRef.current) return Promise.resolve(false);
    if (inFlightRef.current) {
      return inFlightPromiseRef.current ?? Promise.resolve(false);
    }
    if (Platform.OS !== "ios" && Platform.OS !== "android") {
      return Promise.resolve(true);
    }

    inFlightRef.current = true;
    setChecking(true);
    const requestGeneration = ++policyRequestGenerationRef.current;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    let request: Promise<boolean>;
    request = (async () => {
      try {
        const timeoutMarker = Symbol("policy-timeout");
        const policyRequest = readActiveAppVersionPolicy();
        void policyRequest.then((lateResult) => {
          if (!shouldApplyLateUpdatePolicy({
            didTimeOut: timedOut,
            requestGeneration,
            latestAppliedGeneration: latestAppliedPolicyGenerationRef.current,
            isMounted: mountedRef.current,
          }) || !lateResult.success) return;
          applyConfirmedPolicy(lateResult.policy, requestGeneration);
        }).catch((error: unknown) => {
          log.warn("Late app update policy read failed", error);
        });
        const result = await Promise.race([
          policyRequest,
          new Promise<typeof timeoutMarker>((resolve) => {
            timeout = setTimeout(() => resolve(timeoutMarker), POLICY_CHECK_TIMEOUT_MS);
          }),
        ]);

        if (!mountedRef.current) return false;
        if (result === timeoutMarker) {
          timedOut = true;
          log.warn("App update policy check timed out; continuing with cached decision");
          return false;
        }
        if (!result.success) {
          log.warn("App update policy unavailable; continuing with cached decision", result.error);
          return false;
        }

        const policy = result.policy;
        const mustUpdate = applyConfirmedPolicy(policy, requestGeneration);

        if (
          mustUpdate !== null &&
          Platform.OS === "android" &&
          !mustUpdate &&
          Date.now() - lastOptionalAndroidCheckRef.current >= OPTIONAL_ANDROID_CHECK_INTERVAL_MS
        ) {
          lastOptionalAndroidCheckRef.current = Date.now();
          startOptionalUpdateCheck(
            () => checkAndPromptUpdate({ curVersion: getCurrentAppVersion(), immediate: false }),
            (error) => log.warn("Optional platform update check failed", error),
          );
        }
        return true;
      } catch (error) {
        log.warn("App update policy check failed; continuing with cached decision", error);
        return false;
      } finally {
        if (timeout) clearTimeout(timeout);
        inFlightRef.current = false;
        inFlightPromiseRef.current = null;
        if (mountedRef.current) setChecking(false);
      }
    })();
    inFlightPromiseRef.current = request;
    return request;
  }, [applyConfirmedPolicy]);

  const openStoreForUpdate = useCallback(async () => {
    setStoreOpenError(null);
    try {
      if (Platform.OS === "android") {
        const started = await checkAndPromptUpdate({
          curVersion: getCurrentAppVersion(),
          immediate: true,
        });
        if (started) return;
        await Linking.openURL(androidPlayStoreUrl);
        return;
      }
      await Linking.openURL(iosAppStoreUrl);
    } catch (error) {
      log.error("Could not open the app store listing", error);
      if (mountedRef.current) {
        setStoreOpenError(
          Platform.OS === "android"
            ? "Google Play could not be opened. Check your connection, then try again."
            : "The App Store could not be opened. Check your connection, then try again.",
        );
      }
    }
  }, []);

  const checkAgain = useCallback(async () => {
    setStoreOpenError(null);
    const confirmed = await check();
    if (!confirmed && mountedRef.current) {
      setStoreOpenError("Could not verify the update right now. Your saved data is unchanged; try again when connected.");
    }
  }, [check]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const cacheReadTimeout = Symbol("update-cache-timeout");
    const cacheRead = readCachedMandatoryUpdate().then((cachedPolicy) => {
      if (!cachedPolicy) return null;
      if (!shouldApplyCachedUpdatePolicy({
        active,
        hasCachedPolicy: true,
        policyConfirmed: policyConfirmedRef.current,
      })) return cachedPolicy;
      setMandatoryVisible(true);
      setReleaseNotes(cachedPolicy.releaseNotes);
      setReleaseVersion(cachedPolicy.version);
      // A previously confirmed mandatory decision must block immediately while
      // the network refresh runs in the background.
      setDecisionReady(
        canReleaseUpdateStartup({
          hasCachedMandatoryDecision: true,
          policyCheckSettled: false,
        }),
      );
      return cachedPolicy;
    });
    let cacheTimeout: ReturnType<typeof setTimeout> | undefined;
    const cacheWait = new Promise<typeof cacheReadTimeout>((resolve) => {
      cacheTimeout = setTimeout(() => resolve(cacheReadTimeout), 750);
    });
    const cachedDecisionPresent = hasCachedUpdateDecision();
    // Start the remote policy read immediately. Foreground checks may arrive
    // during the cache read, but startup must still await this request's result.
    const initialPolicyCheck = Promise.resolve().then(check);

    void (async () => {
      await Promise.race([cacheRead, cacheWait]);
      clearTimeout(cacheTimeout);
      if (!active) return;

      // A decision confirmed earlier on this device releases navigation at once.
      // The check above keeps running and applies any newer mandate when it returns.
      if (await cachedDecisionPresent) {
        if (!active) return;
        setDecisionReady(
          canReleaseUpdateStartup({
            hasCachedMandatoryDecision: false,
            hasCachedDecision: true,
            policyCheckSettled: false,
          }),
        );
        return;
      }

      // Otherwise do not expose normal navigation until the remote policy has
      // returned or the bounded policy check times out. The latter preserves offline use.
      await initialPolicyCheck;
      if (!active) return;
      setDecisionReady(
        canReleaseUpdateStartup({
          hasCachedMandatoryDecision: false,
          policyCheckSettled: true,
        }),
      );
    })();

    return () => {
      active = false;
      clearTimeout(cacheTimeout);
    };
  }, [check]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") void check();
    });
    return () => subscription.remove();
  }, [check]);

  return {
    check,
    checkAgain,
    checking,
    decisionReady,
    mandatoryVisible,
    releaseNotes,
    releaseVersion,
    storeOpenError,
    openStoreForUpdate,
  };
}
