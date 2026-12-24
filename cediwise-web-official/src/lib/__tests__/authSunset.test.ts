import { describe, expect, it } from 'vitest'
import {
  AUTH_TRANSITION_ANNOUNCEMENT_START,
  PHONE_OTP_SUNSET_AT,
  getAuthSunsetPhase,
  msUntilNextAuthSunsetPhase,
} from '../authSunset'

describe('auth sunset schedule (Africa/Accra / UTC)', () => {
  it('hides the notice before 25 December 2026', () => {
    expect(getAuthSunsetPhase(AUTH_TRANSITION_ANNOUNCEMENT_START - 1)).toBe('before-announcement')
  })

  it('announces from 25 December through 31 January', () => {
    expect(getAuthSunsetPhase(AUTH_TRANSITION_ANNOUNCEMENT_START)).toBe('transition')
    expect(getAuthSunsetPhase(PHONE_OTP_SUNSET_AT - 1)).toBe('transition')
  })

  it('reports OTP retired from 1 February 2027', () => {
    expect(getAuthSunsetPhase(PHONE_OTP_SUNSET_AT)).toBe('otp-retired')
  })

  it('does not let an invalid timestamp retire phone sign-in', () => {
    expect(getAuthSunsetPhase(Number.NaN)).toBe('before-announcement')
  })

  it('counts down to the next boundary, then stops', () => {
    expect(msUntilNextAuthSunsetPhase(AUTH_TRANSITION_ANNOUNCEMENT_START - 5)).toBe(5)
    expect(msUntilNextAuthSunsetPhase(PHONE_OTP_SUNSET_AT - 5)).toBe(5)
    expect(msUntilNextAuthSunsetPhase(PHONE_OTP_SUNSET_AT)).toBeUndefined()
  })
})
