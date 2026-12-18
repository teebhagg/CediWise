import AsyncStorage from "@react-native-async-storage/async-storage";

import { log } from "@/utils/logger";
import { supabase } from "@/utils/supabase";
import type {
  FeatureGuideState,
  FeatureGuideStatus,
  WhatsNewCardMeta,
} from "@/utils/featureGuideStateCore";
import { chooseFeatureGuideState } from "@/utils/featureGuideStateCore";

const LOCAL_CACHE_PREFIX = "@cediwise_feature_guide:";
const CARD_META_PREFIX = "@cediwise_whats_new_card:";
const cardMetaWriteQueues = new Map<string, Promise<void>>();

export type FeatureGuideStates = Record<string, FeatureGuideState | undefined>;
export type WhatsNewCardMetaMap = Record<string, WhatsNewCardMeta | undefined>;

function cacheKey(userId: string, guideKey: string) {
  return `${LOCAL_CACHE_PREFIX}${userId}:${guideKey}`;
}

function isGuideStatus(value: unknown): value is FeatureGuideStatus {
  return value === "in_progress" || value === "dismissed" || value === "completed";
}

/** Accepts both a database row and the camel-case copy cached on the device. */
function normalizeState(
  userId: string,
  guideKey: string,
  raw: Record<string, unknown> | null | undefined,
): FeatureGuideState | null {
  if (!raw) return null;
  const key = raw.guide_key ?? raw.guideKey;
  if (
    key !== guideKey ||
    typeof raw.revision !== "number" ||
    !Number.isInteger(raw.revision) ||
    raw.revision < 1 ||
    !isGuideStatus(raw.status)
  ) {
    return null;
  }

  const text = (row: unknown, cached: unknown): string | null => {
    const value = row ?? cached;
    return typeof value === "string" ? value : null;
  };
  return {
    userId,
    guideKey,
    revision: raw.revision,
    status: raw.status,
    startedAt: text(raw.started_at, raw.startedAt),
    dismissedAt: text(raw.dismissed_at, raw.dismissedAt),
    completedAt: text(raw.completed_at, raw.completedAt),
    updatedAt: text(raw.updated_at, raw.updatedAt) ?? new Date(0).toISOString(),
  };
}

async function readLocal(
  userId: string,
  guideKey: string,
): Promise<FeatureGuideState | null> {
  try {
    const raw = await AsyncStorage.getItem(cacheKey(userId, guideKey));
    if (!raw) return null;
    return normalizeState(
      userId,
      guideKey,
      JSON.parse(raw) as Record<string, unknown>,
    );
  } catch {
    return null;
  }
}

async function writeLocal(state: FeatureGuideState): Promise<void> {
  try {
    await AsyncStorage.setItem(
      cacheKey(state.userId, state.guideKey),
      JSON.stringify(state),
    );
  } catch {
    // Keep the guide usable when device storage is unavailable.
  }
}

async function syncRemote(state: FeatureGuideState): Promise<void> {
  if (!supabase) return;
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.user?.id !== state.userId) return;

    const { data, error } = await supabase
      .from("user_feature_guide_state")
      .upsert(
        {
          user_id: state.userId,
          guide_key: state.guideKey,
          revision: state.revision,
          status: state.status,
          started_at: state.startedAt,
          dismissed_at: state.dismissedAt,
          completed_at: state.completedAt,
          updated_at: state.updatedAt,
        },
        { onConflict: "user_id,guide_key" },
      )
      .select("updated_at")
      .single();
    if (error) throw error;

    // The database stamps its own time on updates. Adopt it, so a fast device
    // clock does not make this copy look newer and upload again and again.
    const serverTime = (data as { updated_at?: unknown } | null)?.updated_at;
    if (typeof serverTime !== "string") return;
    const latest = await readLocal(state.userId, state.guideKey);
    if (latest?.updatedAt === state.updatedAt) {
      await writeLocal({ ...latest, updatedAt: serverTime });
    }
  } catch (error) {
    log.warn("Feature guide state sync failed; account cache kept:", error);
  }
}

/** What this device already knows, without waiting for the network. */
export async function getLocalFeatureGuideStates(
  userId: string,
  guideKeys: readonly string[],
): Promise<FeatureGuideStates> {
  const states: FeatureGuideStates = {};
  await Promise.all(
    guideKeys.map(async (key) => {
      states[key] = (await readLocal(userId, key)) ?? undefined;
    }),
  );
  return states;
}

/** Merges the account's saved rows into the device copy and uploads newer local changes. */
export async function syncFeatureGuideStates(
  userId: string,
  guideKeys: readonly string[],
): Promise<FeatureGuideStates> {
  if (!supabase) return getLocalFeatureGuideStates(userId, guideKeys);

  let rows: Record<string, unknown>[];
  try {
    const { data, error } = await supabase
      .from("user_feature_guide_state")
      .select(
        "guide_key, revision, status, started_at, dismissed_at, completed_at, updated_at",
      )
      .eq("user_id", userId)
      .in("guide_key", [...guideKeys]);
    if (error) throw error;
    rows = (data ?? []) as Record<string, unknown>[];
  } catch (error) {
    log.warn("Feature guide state fetch failed; using account cache:", error);
    return getLocalFeatureGuideStates(userId, guideKeys);
  }

  const states: FeatureGuideStates = {};
  await Promise.all(
    guideKeys.map(async (key) => {
      const remote = normalizeState(
        userId,
        key,
        rows.find((row) => row.guide_key === key),
      );
      // Read after the fetch so a choice made meanwhile is not overwritten.
      const local = await readLocal(userId, key);
      const latest = chooseFeatureGuideState(local, remote);
      states[key] = latest ?? undefined;
      if (!latest) return;
      const accountIsBehind =
        !remote ||
        (latest === local &&
          (remote.revision !== latest.revision || remote.status !== latest.status));
      if (accountIsBehind) {
        // An absent row can mean the last write was offline. There is no
        // user-facing delete path, so upload the device copy.
        void syncRemote(latest);
      } else if (remote) {
        await writeLocal(remote);
      }
    }),
  );
  return states;
}

/** Saves on the device, then uploads in the background. */
export async function setFeatureGuideState(
  userId: string,
  guideKey: string,
  revision: number,
  status: FeatureGuideStatus,
  at = new Date().toISOString(),
): Promise<FeatureGuideState> {
  const existing = await readLocal(userId, guideKey);
  const startedAt =
    (existing?.revision === revision && existing.startedAt) || at;
  const state: FeatureGuideState = {
    userId,
    guideKey,
    revision,
    status,
    startedAt,
    dismissedAt: status === "dismissed" ? at : null,
    completedAt: status === "completed" ? at : null,
    updatedAt: at,
  };

  await writeLocal(state);
  void syncRemote(state);

  return state;
}

/** For an account that has just finished setup: nothing released so far is new to it. */
export async function markFeatureGuidesSeen(
  userId: string,
  entries: readonly { key: string; revision: number }[],
): Promise<void> {
  await Promise.all(
    entries.map((entry) =>
      setFeatureGuideState(userId, entry.key, entry.revision, "completed"),
    ),
  );
}

export async function readWhatsNewCardMeta(
  userId: string,
): Promise<WhatsNewCardMetaMap> {
  try {
    const raw = await AsyncStorage.getItem(`${CARD_META_PREFIX}${userId}`);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object"
      ? (parsed as WhatsNewCardMetaMap)
      : {};
  } catch {
    return {};
  }
}

export async function writeWhatsNewCardMeta(
  userId: string,
  guideKey: string,
  meta: WhatsNewCardMeta,
): Promise<void> {
  const storageKey = `${CARD_META_PREFIX}${userId}`;
  const previous = cardMetaWriteQueues.get(storageKey) ?? Promise.resolve();
  const write = previous
    .catch(() => undefined)
    .then(async () => {
      const all = await readWhatsNewCardMeta(userId);
      await AsyncStorage.setItem(
        storageKey,
        JSON.stringify({ ...all, [guideKey]: meta }),
      );
    })
    .catch(() => {
      // The card may reappear sooner when device storage is unavailable.
    });
  cardMetaWriteQueues.set(storageKey, write);
  await write;
  if (cardMetaWriteQueues.get(storageKey) === write) {
    cardMetaWriteQueues.delete(storageKey);
  }
}
