import { maskOtpPhone, otpResendError, otpVerifyError } from "../otpPresentation";

describe("OTP presentation", () => {
  it("shows only the final three digits of a phone number", () => {
    expect(maskOtpPhone("+233 24 123 4567")).toBe("••••••567");
  });

  it("does not expose short or missing phone values", () => {
    expect(maskOtpPhone("12")).toBe("••••");
    expect(maskOtpPhone(undefined)).toBe("••••");
  });

  it("uses provider-independent recovery messages", () => {
    expect(otpVerifyError()).toBe(
      "We couldn't verify that code. Check it and try again, or request a new one."
    );
    expect(otpResendError()).toBe(
      "We couldn't send a code right now. Try again in a moment."
    );
  });
});
