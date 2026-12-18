import { CORRUPT_PREFIX } from "./quarantine";

/** `@cediwise_`, `@cediwise/`, `cediwise_` and `cediwise:` are all in use. */
const APP_KEY = /^@?cediwise[_:/]/;
/** App keys written without the app name. */
const OTHER_APP_KEYS = new Set([
  "finance_suggestion_dismissals",
  "sme_suggestion_dismissals",
  "ai-chat-session-storage",
]);
/** Survive every sign-out: public content, and the recovery record for a payment still to be confirmed. */
const ALWAYS_KEPT_PREFIXES = [
  "cediwise_global_tax_config",
  "cediwise_literacy_published_content",
  "cediwise_confirmed_update_policy",
  "cediwise:pending-paystack-checkout:",
];
const KEPT_PREFIX = "@cediwise_kept_unsynced:";
/** Stores holding work that exists only on this phone, one per account. */
const UNSYNCED_PREFIXES = [
  "@cediwise_shared_outbox:",
  "@cediwise_budget_queue:",
  "@cediwise_sme_queue:",
  "@cediwise_sme_state:",
  "@cediwise_expense_batch_drafts:",
  "@cediwise_edit_conflicts:",
  "@cediwise/sms_tracking_v1:",
  "@cediwise/sms_live_catchup_v1:",
];

/**
 * `discard` is the user's own sign-out or account deletion. Otherwise the sign-out was forced,
 * so that account's unsynced data stays for its next sign-in. Keys are per account, so another
 * user never reads them.
 */
export function planSignOutWipe(
  keys: readonly string[],
  { userId, discard }: { userId: string | null; discard: boolean },
): { remove: string[]; mark: string | null } {
  const kept = new Set(keys.filter((key) => key.startsWith(KEPT_PREFIX)).map((key) => key.slice(KEPT_PREFIX.length)));
  if (userId) {
    if (discard) kept.delete(userId);
    else kept.add(userId);
  }
  const keep = new Set([...kept].flatMap((id) => [KEPT_PREFIX, ...UNSYNCED_PREFIXES].map((prefix) => `${prefix}${id}`)));
  const keptPrefixes = [...ALWAYS_KEPT_PREFIXES, ...[...kept].map((id) => `${CORRUPT_PREFIX}${id}:`)];
  return {
    remove: keys.filter((key) =>
      (APP_KEY.test(key) || OTHER_APP_KEYS.has(key)) &&
      !keep.has(key) &&
      !keptPrefixes.some((prefix) => key.startsWith(prefix))),
    mark: userId && !discard ? `${KEPT_PREFIX}${userId}` : null,
  };
}
