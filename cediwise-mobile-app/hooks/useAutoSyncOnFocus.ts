import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef } from "react";

/**
 * Brings a screen's data up to date when the user comes back to it, without a pull gesture.
 * Skips when the last sync was less than `minIntervalMs` ago, so tab switches do not refetch.
 */
export function useAutoSyncOnFocus(sync: () => unknown, minIntervalMs = 60_000) {
  const syncRef = useRef(sync);
  const lastRef = useRef(0);
  useEffect(() => {
    syncRef.current = sync;
  }, [sync]);

  useFocusEffect(
    useCallback(() => {
      const now = Date.now();
      if (now - lastRef.current < minIntervalMs) return;
      lastRef.current = now;
      void Promise.resolve()
        .then(() => syncRef.current())
        .catch(() => {
          // A failed background sync is retried on the next focus; the screen shows its own state.
          lastRef.current = 0;
        });
    }, [minIntervalMs]),
  );
}
