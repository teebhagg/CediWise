/** Ghana uses UTC+0; these UTC instants are the Africa/Accra date boundaries. */
export const AUTH_TRANSITION_ANNOUNCEMENT_START = Date.UTC(2026, 11, 25)
export const PHONE_OTP_SUNSET_AT = Date.UTC(2027, 1, 1)
/** Enable only after provider linking and server OTP cutoff pass release checks. */
export const AUTH_SUNSET_RELEASED = false
export function isAuthSunsetReleaseEnabled(): boolean {
  return AUTH_SUNSET_RELEASED
}

export type AuthSunsetPhase = 'before-announcement' | 'transition' | 'otp-retired'

export function getAuthSunsetPhase(now: number | Date = Date.now()): AuthSunsetPhase {
  const timestamp = now instanceof Date ? now.getTime() : now
  if (!Number.isFinite(timestamp)) return 'before-announcement'
  if (timestamp < AUTH_TRANSITION_ANNOUNCEMENT_START) return 'before-announcement'
  if (timestamp < PHONE_OTP_SUNSET_AT) return 'transition'
  return 'otp-retired'
}

/** Time until the phase next changes; undefined once nothing is left to change. */
export function msUntilNextAuthSunsetPhase(now: number = Date.now()): number | undefined {
  const next = [AUTH_TRANSITION_ANNOUNCEMENT_START, PHONE_OTP_SUNSET_AT].find((at) => at > now)
  return next === undefined ? undefined : next - now
}
