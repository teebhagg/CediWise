export type SignOutRisk = { unsynced: number; drafts: number; unreadable: number };

/** Warning for the logout dialog; sign-out wipes local storage. `null` risk means it could not be read. */
export function describeSignOutRisk(risk: SignOutRisk | null): string | null {
  if (!risk) {
    return "We couldn't check for unsynced changes. Signing out deletes anything on this phone that hasn't synced.";
  }
  const { unsynced, drafts, unreadable } = risk;
  const damaged = unreadable > 0
    ? "Some saved data on this phone couldn't be read. Signing out deletes the only copy."
    : null;
  const parts: string[] = [];
  if (unsynced > 0) parts.push(`${unsynced} ${unsynced === 1 ? "change hasn't" : "changes haven't"} synced yet`);
  if (drafts > 0) parts.push(`${drafts} ${drafts === 1 ? "draft isn't" : "drafts aren't"} saved`);
  if (parts.length === 0) return damaged;
  const one = unsynced + drafts === 1;
  const advice = unsynced > 0 && drafts > 0
    ? "Connect to the internet and let queued changes sync. Save drafts first to keep them."
    : unsynced > 0
      ? `Connect to the internet and let ${one ? "it" : "them"} sync first.`
      : `Save ${one ? "it" : "them"} first to keep ${one ? "it" : "them"}.`;
  const pending = `${parts.join(" and ")}. Signing out deletes ${one ? "it" : "them"} from this phone for good. ${advice}`;
  return damaged ? `${pending} ${damaged}` : pending;
}
