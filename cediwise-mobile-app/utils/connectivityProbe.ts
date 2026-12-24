/**
 * One backend reachability probe shared by every `useConnectivity` caller, so
 * the request rate does not grow with the number of mounted screens. It pauses
 * while the app is in the background.
 */
import { AppState, type NativeEventSubscription } from "react-native";
import { isOnline } from "./connectivity";

const ONLINE_INTERVAL_MS = 30_000;
/** Faster while unreachable, so screens recover quickly. */
const OFFLINE_INTERVAL_MS = 10_000;

type Listener = (reachable: boolean) => void;

const listeners = new Set<Listener>();
let appStateSubscription: NativeEventSubscription | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let last: boolean | null = null;
let inFlight = false;
let rerun = false;
let active = true;

const clearTimer = () => {
  if (timer) clearTimeout(timer);
  timer = undefined;
};

/** Probe now and schedule the next one. A call during a probe queues one recheck. */
export async function probeBackend(): Promise<void> {
  if (!active || listeners.size === 0) return;
  if (inFlight) {
    rerun = true;
    return;
  }
  inFlight = true;
  rerun = false;
  clearTimer();
  let result = false;
  try {
    result = await isOnline();
  } catch {
    // unreachable
  }
  inFlight = false;
  if (listeners.size === 0) return;
  // The running probe predates a resume or reconnect, so its answer is stale.
  if (rerun && active) return probeBackend();
  last = result;
  listeners.forEach((listener) => listener(result));
  if (active && listeners.size > 0) {
    clearTimer();
    timer = setTimeout(() => void probeBackend(), last ? ONLINE_INTERVAL_MS : OFFLINE_INTERVAL_MS);
  }
}

export function subscribeBackendReachable(listener: Listener): () => void {
  const first = listeners.size === 0;
  listeners.add(listener);
  if (first) {
    active = AppState.currentState !== "background";
    appStateSubscription = AppState.addEventListener("change", (state) => {
      active = state === "active";
      if (active) void probeBackend();
      else clearTimer();
    });
    void probeBackend();
  } else if (last !== null) {
    listener(last);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    clearTimer();
    appStateSubscription?.remove();
    last = null;
  };
}
