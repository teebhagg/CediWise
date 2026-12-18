import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { WHATS_NEW_ENTRIES } from "@/constants/featureGuides";
import {
  getLocalFeatureGuideStates,
  readWhatsNewCardMeta,
  setFeatureGuideState,
  syncFeatureGuideStates,
  writeWhatsNewCardMeta,
  type FeatureGuideStates,
  type WhatsNewCardMetaMap,
} from "@/utils/featureGuideState";
import {
  canShowWhatsNew,
  currentCardMeta,
  pendingWhatsNewEntries,
  pickWhatsNewCardEntry,
  snoozeCard,
  WHATS_NEW_MAX_SNOOZES,
  type FirstRunGuideStatus,
} from "@/utils/featureGuideStateCore";
import { trackWhatsNew } from "@/utils/whatsNewAnalytics";

type Loaded = {
  userId: string;
  states: FeatureGuideStates;
  meta: WhatsNewCardMetaMap;
  now: number;
};

const ENTRY_KEYS = WHATS_NEW_ENTRIES.map((entry) => entry.key);

/** The single "What's new" card for Home, shown from device data first. */
export function useWhatsNew({
  userId,
  setupCompleted,
  firstRunGuideStatus,
  isTourActive,
  suppressCard = false,
}: {
  userId: string | null;
  setupCompleted: boolean;
  firstRunGuideStatus: FirstRunGuideStatus;
  isTourActive: boolean;
  /** Hide the optional guide card while a blocking Home prompt is open. */
  suppressCard?: boolean;
}) {
  const router = useRouter();
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let active = true;
      const publish = (states: FeatureGuideStates, meta: WhatsNewCardMetaMap) => {
        if (!active) return;
        setLoaded((current) => {
          const now = Date.now();
          // Home re-focuses on every tab switch; unchanged history must not
          // re-render it. The clock is refreshed hourly for "Later" snoozes.
          const unchanged =
            current?.userId === userId &&
            now - current.now < 60 * 60 * 1000 &&
            JSON.stringify([current.states, current.meta]) ===
              JSON.stringify([states, meta]);
          return unchanged ? current : { userId, states, meta, now };
        });
      };

      void (async () => {
        const [local, meta] = await Promise.all([
          getLocalFeatureGuideStates(userId, ENTRY_KEYS),
          readWhatsNewCardMeta(userId),
        ]);
        // With no history here, wait for the account's answer rather than show a
        // card that may have been dismissed on another device.
        if (ENTRY_KEYS.every((key) => local[key] || meta[key])) {
          publish(local, meta);
        }
        const synced = await syncFeatureGuideStates(userId, ENTRY_KEYS);
        publish(synced, await readWhatsNewCardMeta(userId));
      })();

      return () => {
        active = false;
      };
    }, [userId]),
  );

  const ready = loaded !== null && loaded.userId === userId;
  const cardAllowed =
    ready &&
    !suppressCard &&
    canShowWhatsNew({ setupCompleted, firstRunGuideStatus, isTourActive });
  const pending = cardAllowed && loaded
    ? pendingWhatsNewEntries({ entries: WHATS_NEW_ENTRIES, states: loaded.states })
    : [];
  // Several unseen features collapse into one card that opens the full list.
  const batch = pending.length > 1;
  const entry = cardAllowed
    ? pickWhatsNewCardEntry({ entries: WHATS_NEW_ENTRIES, ...loaded! })
    : null;
  const display = batch
    ? {
        title: `${pending.length} new features`,
        body: "See everything new in CediWise since your last update.",
        route: "/whats-new",
      }
    : entry
      ? { title: entry.title, body: entry.body, route: entry.route }
      : null;
  const meta = entry
    ? currentCardMeta(loaded?.meta[entry.key], entry.revision)
    : null;
  const shownRef = useRef<string | null>(null);

  useEffect(() => {
    if (!userId || !entry || !meta || meta.shownAt) return;
    const id = `${userId}:${entry.key}:${entry.revision}`;
    if (shownRef.current === id) return;
    shownRef.current = id;
    trackWhatsNew("shown", entry);
    void writeWhatsNewCardMeta(userId, entry.key, {
      ...meta,
      shownAt: new Date().toISOString(),
    });
  }, [userId, entry, meta]);

  const settle = (status: "completed" | "dismissed", target = entry) => {
    if (!userId || !target) return;
    void setFeatureGuideState(userId, target.key, target.revision, status).then(
      (state) =>
        setLoaded((current) =>
          current?.userId === userId
            ? { ...current, states: { ...current.states, [state.guideKey]: state } }
            : current,
        ),
    );
  };

  return {
    /** False until the account's guide history is known. */
    ready,
    entry,
    display,
    // A batch snooze would hide every pending feature with no other entry point, so only single cards snooze.
    canSnooze: !batch && meta !== null && meta.snoozeCount < WHATS_NEW_MAX_SNOOZES,
    open: () => {
      if (!entry) return;
      if (batch) {
        trackWhatsNew("opened", entry);
        router.push("/whats-new" as never);
        return;
      }
      trackWhatsNew("opened", entry);
      settle("completed");
      router.push(entry.route as never);
    },
    later: () => {
      if (!userId || !entry || !meta) return;
      const now = Date.now();
      const next = snoozeCard(
        { ...meta, shownAt: meta.shownAt ?? new Date(now).toISOString() },
        now,
      );
      trackWhatsNew("snoozed", entry);
      void writeWhatsNewCardMeta(userId, entry.key, next);
      setLoaded((current) =>
        current && {
          ...current,
          now,
          meta: { ...current.meta, [entry.key]: next },
        },
      );
    },
    dismiss: () => {
      if (!entry) return;
      trackWhatsNew("dismissed", entry);
      for (const item of batch ? pending : [entry]) settle("dismissed", item);
    },
  };
}
