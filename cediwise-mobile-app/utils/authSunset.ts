/** Ghana uses UTC+0; these UTC instants are the Africa/Accra date boundaries. */
export const AUTH_TRANSITION_ANNOUNCEMENT_START = Date.UTC(2026, 11, 25);
export const PHONE_OTP_SUNSET_AT = Date.UTC(2027, 1, 1);
/** Enable only after linking is verified in a distributed build on each platform. */
export const AUTH_PROVIDER_LINKING_RELEASED = false;

export type AuthSunsetPhase = "before-announcement" | "transition" | "otp-retired";

/** Accept an injected instant so boundary behavior stays deterministic in tests. */
export function getAuthSunsetPhase(now: number | Date = Date.now()): AuthSunsetPhase {
  const timestamp = now instanceof Date ? now.getTime() : now;
  if (!Number.isFinite(timestamp)) return "before-announcement";
  if (timestamp < AUTH_TRANSITION_ANNOUNCEMENT_START) return "before-announcement";
  if (timestamp < PHONE_OTP_SUNSET_AT) return "transition";
  return "otp-retired";
}

export function isPhoneOtpAvailable(now: number | Date = Date.now()): boolean {
  return getAuthSunsetPhase(now) !== "otp-retired";
}

export function shouldShowAuthTransitionNotice(now: number | Date = Date.now()): boolean {
  return getAuthSunsetPhase(now) === "transition";
}
