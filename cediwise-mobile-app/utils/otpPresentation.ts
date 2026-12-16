const OTP_VERIFY_ERROR =
  "We couldn't verify that code. Check it and try again, or request a new one.";
const OTP_RESEND_ERROR =
  "We couldn't send a code right now. Try again in a moment.";

/** Hide the phone number except for its final three digits. */
export function maskOtpPhone(phone?: string): string {
  const digits = phone?.replace(/\D/g, "") ?? "";
  if (digits.length <= 3) return "••••";
  return `••••••${digits.slice(-3)}`;
}

/** Keep provider details and account-existence signals out of the OTP UI. */
export function otpVerifyError(): string {
  return OTP_VERIFY_ERROR;
}

export function otpResendError(): string {
  return OTP_RESEND_ERROR;
}
