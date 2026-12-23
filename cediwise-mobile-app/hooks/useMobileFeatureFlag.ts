import NetInfo from "@react-native-community/netinfo";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { refreshFeatureFlag, type FeatureFlagName } from "@/utils/featureFlags";

/** Resolves a shipped feature flag for the current user; unknown/offline starts hidden. */
export function useMobileFeatureFlag(flag: FeatureFlagName, userId?: string | null) {
  const [state, setState] = useState({ key: "", enabled: false, loading: false, resolved: false });
  const requestSequence = useRef(0);
  const key = `${flag}:${userId ?? ""}`;

  const refresh = useCallback(async () => {
    const request = ++requestSequence.current;
    if (!userId) {
      setState({ key, enabled: false, loading: false, resolved: true });
      return;
    }
    setState((current) => current.key === key
      ? { ...current, loading: true }
      : { key, enabled: false, loading: true, resolved: false });
    try {
      const enabled = await refreshFeatureFlag(flag, userId);
      if (request !== requestSequence.current) return;
      setState({ key, enabled, loading: false, resolved: true });
    } catch {
      if (request !== requestSequence.current) return;
      setState({ key, enabled: false, loading: false, resolved: true });
    }
  }, [flag, key, userId]);

  useFocusEffect(useCallback(() => {
    void refresh();
  }, [refresh]));

  useEffect(() => {
    const appState = AppState.addEventListener("change", (next) => {
      if (next === "active") void refresh();
    });
    const network = NetInfo.addEventListener((connection) => {
      if (connection.isConnected) void refresh();
    });
    const interval = setInterval(() => void refresh(), 5 * 60 * 1000);
    return () => {
      appState.remove();
      network();
      clearInterval(interval);
    };
  }, [refresh]);

  const isCurrentKey = state.key === key;
  return {
    enabled: isCurrentKey && state.enabled,
    loading: !isCurrentKey || state.loading,
    resolved: isCurrentKey && state.resolved,
  };
}
