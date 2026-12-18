export type FeatureGuideStatus = "in_progress" | "dismissed" | "completed";

export type FeatureGuideState = {
  userId: string;
  guideKey: string;
  revision: number;
  status: FeatureGuideStatus;
  startedAt: string | null;
  dismissedAt: string | null;
  completedAt: string | null;
  updatedAt: string;
};

export type FirstRunGuideStatus =
  | "never_seen"
  | "in_progress"
  | "dismissed"
  | "completed"
  | "invalidated"
  | null;

/** Card history kept on this device only. */
export type WhatsNewCardMeta = {
  revision: number;
  shownAt: string | null;
  snoozeCount: number;
  snoozedUntil: string | null;
};

export const WHATS_NEW_MAX_SNOOZES = 2;
export const WHATS_NEW_SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

export function chooseFeatureGuideState(
  local: FeatureGuideState | null,
  remote: FeatureGuideState | null,
): FeatureGuideState | null {
  if (!local) return remote;
  if (!remote) return local;
  if (local.revision !== remote.revision) {
    return local.revision > remote.revision ? local : remote;
  }

  const localUpdatedAt = Date.parse(local.updatedAt);
  const remoteUpdatedAt = Date.parse(remote.updatedAt);
  if (!Number.isFinite(remoteUpdatedAt)) return local;
  if (!Number.isFinite(localUpdatedAt)) return remote;
  return localUpdatedAt > remoteUpdatedAt ? local : remote;
}

/**
 * The card waits for setup and for the first-run tour to have started and not be
 * on screen. A tour left half-way does not hide it for good.
 */
export function canShowWhatsNew({
  setupCompleted,
  firstRunGuideStatus,
  isTourActive,
}: {
  setupCompleted: boolean;
  firstRunGuideStatus: FirstRunGuideStatus;
  isTourActive: boolean;
}): boolean {
  return (
    setupCompleted &&
    !isTourActive &&
    firstRunGuideStatus !== null &&
    firstRunGuideStatus !== "never_seen"
  );
}

/** Meta saved for an older revision does not apply to the current one. */
export function currentCardMeta(
  meta: WhatsNewCardMeta | undefined,
  revision: number,
): WhatsNewCardMeta {
  return meta?.revision === revision
    ? meta
    : { revision, shownAt: null, snoozeCount: 0, snoozedUntil: null };
}

export function snoozeCard(meta: WhatsNewCardMeta, now: number): WhatsNewCardMeta {
  return {
    ...meta,
    snoozeCount: meta.snoozeCount + 1,
    snoozedUntil: new Date(now + WHATS_NEW_SNOOZE_MS).toISOString(),
  };
}

/** Entries the account has not seen at their current revision, newest first. */
export function pendingWhatsNewEntries<T extends { key: string; revision: number }>({
  entries,
  states,
}: {
  entries: readonly T[];
  states: Record<string, FeatureGuideState | undefined>;
}): T[] {
  return entries.filter((entry) => {
    const state = states[entry.key];
    return !state || state.revision < entry.revision;
  });
}

/**
 * The one entry to announce: the newest the account has not opened or dismissed.
 * While that entry is snoozed nothing else takes its place.
 */
export function pickWhatsNewEntry<T extends { key: string; revision: number }>({
  entries,
  states,
  meta,
  now,
}: {
  /** Newest first. */
  entries: readonly T[];
  states: Record<string, FeatureGuideState | undefined>;
  meta: Record<string, WhatsNewCardMeta | undefined>;
  now: number;
}): T | null {
  const unseen = pendingWhatsNewEntries({ entries, states })[0];
  if (!unseen) return null;
  const until = currentCardMeta(meta[unseen.key], unseen.revision).snoozedUntil;
  return until && Date.parse(until) > now ? null : unseen;
}

/**
 * The entry behind the Home card. Several pending entries share one card that
 * cannot be snoozed, so an earlier snooze on the newest one does not apply.
 */
export function pickWhatsNewCardEntry<T extends { key: string; revision: number }>(
  input: Parameters<typeof pickWhatsNewEntry<T>>[0],
): T | null {
  const pending = pendingWhatsNewEntries(input);
  return pending.length > 1 ? pending[0] : pickWhatsNewEntry(input);
}
