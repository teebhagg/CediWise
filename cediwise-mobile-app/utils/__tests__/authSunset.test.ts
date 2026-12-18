import {
  AUTH_TRANSITION_ANNOUNCEMENT_START,
  PHONE_OTP_SUNSET_AT,
  getAuthSunsetPhase,
  isPhoneOtpAvailable,
  shouldShowAuthTransitionNotice,
} from "../authSunset";

describe("auth sunset schedule (Africa/Accra / UTC)", () => {
  it("keeps the notice hidden before 25 December 2026", () => {
    expect(getAuthSunsetPhase(AUTH_TRANSITION_ANNOUNCEMENT_START - 1)).toBe("before-announcement");
    expect(shouldShowAuthTransitionNotice(AUTH_TRANSITION_ANNOUNCEMENT_START - 1)).toBe(false);
    expect(isPhoneOtpAvailable(AUTH_TRANSITION_ANNOUNCEMENT_START - 1)).toBe(true);
  });

  it("starts the notice at midnight on 25 December 2026 and keeps OTP through 31 January", () => {
    expect(getAuthSunsetPhase(AUTH_TRANSITION_ANNOUNCEMENT_START)).toBe("transition");
    expect(shouldShowAuthTransitionNotice(AUTH_TRANSITION_ANNOUNCEMENT_START)).toBe(true);
    expect(getAuthSunsetPhase(PHONE_OTP_SUNSET_AT - 1)).toBe("transition");
    expect(isPhoneOtpAvailable(PHONE_OTP_SUNSET_AT - 1)).toBe(true);
  });

  it("retires phone OTP at midnight on 1 February 2027", () => {
    expect(getAuthSunsetPhase(PHONE_OTP_SUNSET_AT)).toBe("otp-retired");
    expect(isPhoneOtpAvailable(PHONE_OTP_SUNSET_AT)).toBe(false);
    expect(shouldShowAuthTransitionNotice(PHONE_OTP_SUNSET_AT)).toBe(false);
  });

  it("treats invalid clock values as pre-announcement instead of retiring OTP", () => {
    expect(getAuthSunsetPhase(Number.NaN)).toBe("before-announcement");
    expect(isPhoneOtpAvailable(Number.NaN)).toBe(true);
  });
});
