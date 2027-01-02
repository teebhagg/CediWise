/** Resend keeps idempotency keys for 24 hours. Stop a little earlier to be safe. */
const UNKNOWN_OUTCOME_RETRY_MS = 23 * 60 * 60 * 1000;

/**
 * True when an earlier attempt has no recorded result and Resend may no longer
 * recognise a repeat, so sending again could reach the person twice.
 */
export function isPastRetryWindow(recipient: { error_code: string | null; created_at: string }, now = Date.now()): boolean {
  return recipient.error_code === "outcome_unknown" && now - Date.parse(recipient.created_at) >= UNKNOWN_OUTCOME_RETRY_MS;
}
