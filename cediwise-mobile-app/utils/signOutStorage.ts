const APP_PREFIX = "@cediwise_";
const KEPT_PREFIX = "@cediwise_kept_unsynced:";
/** Stores holding work that exists only on this phone, one per account. */
const UNSYNCED_PREFIXES = [
  "@cediwise_shared_outbox:",
  "@cediwise_budget_queue:",
  "@cediwise_sme_queue:",
  "@cediwise_sme_state:",
  "@cediwise_expense_batch_drafts:",
  "@cediwise_edit_conflicts:",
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
  return {
    remove: keys.filter((key) => key.startsWith(APP_PREFIX) && !keep.has(key)),
    mark: userId && !discard ? `${KEPT_PREFIX}${userId}` : null,
  };
}
