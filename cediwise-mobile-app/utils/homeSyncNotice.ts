export type SyncArea = "budget" | "profile" | "vault" | "updates";

const ORDER: SyncArea[] = ["budget", "profile", "vault", "updates"];
const LABEL: Record<SyncArea, string> = {
  budget: "budget",
  profile: "profile",
  vault: "Savings Vault",
  updates: "updates",
};

/** Which sources failed to refresh, in display order. */
export function staleSyncAreas(flags: Record<SyncArea, boolean>): SyncArea[] {
  return ORDER.filter((area) => flags[area]);
}

/** One short notice for all stale sources. */
export function syncNoticeCopy(areas: SyncArea[]): { title: string; detail: string } {
  const names = areas.map((area) => LABEL[area]);
  const list = names.length <= 1
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return {
    title: "Some data may be out of date",
    detail: `Last loaded values stay visible for ${list}.`,
  };
}

/** Refreshes every stale source together. One failure never blocks the others. */
export async function refreshStaleSyncAreas(
  areas: SyncArea[],
  refreshers: Record<SyncArea, () => Promise<unknown>>,
): Promise<void> {
  await Promise.allSettled(areas.map((area) => refreshers[area]()));
}
