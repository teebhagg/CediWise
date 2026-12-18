import { combineConnectivity } from "@/utils/connectivityState";
import { isOnline } from "@/utils/connectivity";
import { useEffect, useRef, useState } from "react";

/** Backend probe cadence. Short enough that a dropped server is noticed quickly. */
const PROBE_INTERVAL_MS = 10_000;

/**
 * Subscribe to connectivity. `isConnected` is true only when the device has a
 * network and the backend answers a probe; a device with a network but no
 * reachable backend reports offline, so screens and auto-sync behave correctly.
 */
export function useConnectivity(): { isConnected: boolean | null } {
  const [deviceOnline, setDeviceOnline] = useState<boolean | null>(null);
  const [backendReachable, setBackendReachable] = useState<boolean | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    let sub: { remove: () => void } | undefined;
    let probeTimer: ReturnType<typeof setInterval> | undefined;

    const probe = async () => {
      try {
        const reachable = await isOnline();
        if (mountedRef.current) setBackendReachable(reachable);
      } catch {
        if (mountedRef.current) setBackendReachable(false);
      }
    };

    const startProbing = () => {
      void probe();
      probeTimer = setInterval(probe, PROBE_INTERVAL_MS);
    };

    try {
      const NetInfo = require("@react-native-community/netinfo").default;
      sub = NetInfo.addEventListener((s: { isConnected?: boolean }) => {
        if (mountedRef.current) setDeviceOnline(s?.isConnected ?? false);
      });
      NetInfo.fetch()
        .then((s: { isConnected?: boolean }) => {
          if (mountedRef.current) setDeviceOnline(s?.isConnected ?? false);
        })
        .catch(() => {
          if (mountedRef.current) setDeviceOnline(null);
        });
    } catch {
      // NetInfo unavailable (e.g. Expo Go): the backend probe alone decides.
      if (mountedRef.current) setDeviceOnline(null);
    }
    startProbing();

    return () => {
      mountedRef.current = false;
      sub?.remove?.();
      if (probeTimer) clearInterval(probeTimer);
    };
  }, []);

  return { isConnected: combineConnectivity(deviceOnline, backendReachable) };
}
