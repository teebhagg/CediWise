import { combineConnectivity } from "@/utils/connectivityState";
import { probeBackend, subscribeBackendReachable } from "@/utils/connectivityProbe";
import { useEffect, useRef, useState } from "react";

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
    const unsubscribe = subscribeBackendReachable((reachable) => {
      if (mountedRef.current) setBackendReachable(reachable);
    });

    try {
      const NetInfo = require("@react-native-community/netinfo").default;
      let wasOffline = false;
      sub = NetInfo.addEventListener((s: { isConnected?: boolean }) => {
        const connected = s?.isConnected ?? false;
        if (mountedRef.current) setDeviceOnline(connected);
        // Recheck the backend as soon as the network returns.
        if (connected && wasOffline) void probeBackend();
        wasOffline = !connected;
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
    return () => {
      mountedRef.current = false;
      sub?.remove?.();
      unsubscribe();
    };
  }, []);

  return { isConnected: combineConnectivity(deviceOnline, backendReachable) };
}
