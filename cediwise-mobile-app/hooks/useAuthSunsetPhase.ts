import { AppState } from "react-native";
import { useEffect, useState } from "react";
import {
  AUTH_TRANSITION_ANNOUNCEMENT_START,
  getAuthSunsetPhase,
  PHONE_OTP_SUNSET_AT,
  type AuthSunsetPhase,
} from "@/utils/authSunset";

function nextBoundary(now: number): number | null {
  const phase = getAuthSunsetPhase(now);
  if (phase === "before-announcement") return AUTH_TRANSITION_ANNOUNCEMENT_START;
  if (phase === "transition") return PHONE_OTP_SUNSET_AT;
  return null;
}

/** Keeps dated auth guidance current while the app remains open or resumes. */
export function useAuthSunsetPhase(): AuthSunsetPhase {
  const [phase, setPhase] = useState(() => getAuthSunsetPhase());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      const now = Date.now();
      const boundary = nextBoundary(now);
      timer = boundary === null
        ? null
        : setTimeout(updateAndSchedule, Math.min(boundary - now, 2_147_000_000));
    };
    const updateAndSchedule = () => {
      setPhase(getAuthSunsetPhase());
      schedule();
    };
    schedule();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") updateAndSchedule();
    });
    return () => {
      if (timer) clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  return phase;
}
