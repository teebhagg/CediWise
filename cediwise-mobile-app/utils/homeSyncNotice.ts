/** The first four failed to load; "setup" and "choice" are saved here and waiting to upload. */
export type SyncArea = "budget" | "profile" | "vault" | "updates" | "setup" | "choice";

const ORDER: SyncArea[] = ["budget", "profile", "vault", "updates", "setup", "choice"];
const LABEL: Record<SyncArea, string> = {
  budget: "budget",
  profile: "profile",
  vault: "Savings Vault",
  updates: "updates",
  setup: "your setup",
  choice: "your skip choice",
};
const isPendingUpload = (area: SyncArea) => area === "setup" || area === "choice";

/** Which sources failed to refresh, in display order. */
export function staleSyncAreas(flags: Record<SyncArea, boolean>): SyncArea[] {
  return ORDER.filter((area) => flags[area]);
}

/** One short notice for all stale sources. */
export function syncNoticeCopy(areas: SyncArea[]): { title: string; detail: string } {
  const join = (names: string[]) => names.length <= 1
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const stale = areas.filter((area) => !isPendingUpload(area)).map((area) => LABEL[area]);
  const waiting = areas.filter(isPendingUpload).map((area) => LABEL[area]);
  const details = [
    stale.length ? `Last loaded values stay visible for ${join(stale)}.` : "",
    waiting.length ? `Saved on this device and waiting to upload: ${join(waiting)}.` : "",
  ];
  return {
    title: stale.length ? "Some data may be out of date" : "Waiting to sync",
    detail: details.filter(Boolean).join(" "),
  };
}

/** Refreshes every stale source together. One failure never blocks the others. */
export async function refreshStaleSyncAreas(
  areas: SyncArea[],
  refreshers: Record<SyncArea, () => Promise<unknown>>,
): Promise<void> {
  await Promise.allSettled(areas.map((area) => refreshers[area]()));
}

/**
 * Sources to retry without being asked. The cooldown stops a refresh that clears
 * its own error before failing again from retrying in a loop.
 */
export function areasDueForRetry(
  areas: SyncArea[],
  lastTried: Partial<Record<SyncArea, number>>,
  now: number,
  cooldownMs = 60_000,
): SyncArea[] {
  return areas.filter((area) => now - (lastTried[area] ?? -cooldownMs) >= cooldownMs);
}
