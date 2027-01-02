import { createFreshness } from "@/utils/storeFreshness";
import {
  fetchProfileVitalsRemote,
  readPersonalizationStatusCache,
  readProfileVitalsCache,
  writeProfileVitalsCache,
  type ProfileVitals,
} from "@/utils/profileVitals";
import { create } from "zustand";

export type ProfileVitalsStoreState = {
  userId: string | null;
  vitals: ProfileVitals | null;
  /** The server confirmed this account has no profile yet, as before a new user finishes setup. */
  notCreated: boolean;
  isLoading: boolean;
  lastError: string | null;
};

export type ProfileVitalsStoreActions = {
  initForUser: (userId: string | null) => Promise<void>;
  saveLocalVitals: (userId: string, vitals: ProfileVitals) => Promise<void>;
  refresh: (options?: { force?: boolean }) => Promise<void>;
  /** Refresh unless a load is running or finished moments ago. */
  refreshIfStale: () => Promise<void>;
};

export type ProfileVitalsStore = ProfileVitalsStoreState & ProfileVitalsStoreActions;

const freshness = createFreshness();
const PROFILE_VITALS_REMOTE_TIMEOUT_MS = 5_000;
let refreshGeneration = 0;
let activeRefresh: { userId: string; generation: number; promise: Promise<void> } | null = null;

async function withProfileVitalsTimeout<T>(request: Promise<T>): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<T>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Profile data request timed out")), PROFILE_VITALS_REMOTE_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export const useProfileVitalsStore = create<ProfileVitalsStore>((set, get) => ({
  userId: null,
  vitals: null,
  notCreated: false,
  isLoading: true,
  lastError: null,

  initForUser: async (userId: string | null) => {
    const { userId: currentUserId, isLoading: currentLoading } = get();
    if (userId === currentUserId && (currentLoading || currentUserId !== null)) {
      return;
    }

    refreshGeneration += 1;
    activeRefresh = null;
    freshness.clear();
    set({
      userId,
      isLoading: true,
      lastError: null,
      ...(userId !== currentUserId ? { vitals: null, notCreated: false } : {}),
    });
    if (!userId) {
      set({ vitals: null, isLoading: false });
      return;
    }
    await get().refresh();
  },

  saveLocalVitals: async (userId, vitals) => {
    // Invalidate any profile read that began before this required local write.
    const ownsStore = get().userId === userId;
    if (ownsStore) {
      refreshGeneration += 1;
      activeRefresh = null;
    }
    const saveGeneration = refreshGeneration;
    await writeProfileVitalsCache(userId, vitals, { required: true });
    if (ownsStore && get().userId === userId && refreshGeneration === saveGeneration) {
      set({ vitals, notCreated: false, isLoading: false, lastError: null });
    }
  },

  refreshIfStale: async () => {
    const { userId, isLoading } = get();
    if (!userId || isLoading || freshness.isFresh(userId)) return;
    await get().refresh();
  },

  refresh: async (options) => {
    const { userId } = get();
    if (!userId) {
      set({ vitals: null, isLoading: false });
      return;
    }

    const startUserId = userId;
    if (options?.force) {
      refreshGeneration += 1;
      activeRefresh = null;
    }
    const generation = refreshGeneration;
    if (!options?.force && activeRefresh?.userId === startUserId && activeRefresh.generation === generation) {
      await activeRefresh.promise;
      return;
    }
    set({ isLoading: true, lastError: null });

    const promise = (async () => {
      const isCurrent = () => get().userId === startUserId && refreshGeneration === generation;
      try {
        const cached = await readProfileVitalsCache(startUserId);
        if (!isCurrent()) return;
        if (cached?.vitals) set({ vitals: cached.vitals, isLoading: false });

        const cachedStatus = await readPersonalizationStatusCache(startUserId);
        if (!isCurrent()) return;
        const remote = await withProfileVitalsTimeout(fetchProfileVitalsRemote(startUserId));
        if (!isCurrent()) return;
        if (remote) {
          const localSetupPending = Boolean(
            cachedStatus?.setupCompleted &&
            !cachedStatus.serverSetupCompleted &&
            !remote.setup_completed,
          );
          const resolved = localSetupPending
            ? cached?.vitals
              ? { ...cached.vitals, setup_completed: true }
              : { ...remote, setup_completed: true }
            : remote;
          set({ vitals: resolved, notCreated: false });
          await writeProfileVitalsCache(startUserId, resolved);
          if (!isCurrent()) return;
          freshness.mark(startUserId);
          set({ lastError: null });
        } else if (!cached?.vitals && !cachedStatus?.setupCompleted) {
          freshness.mark(startUserId);
          set({ notCreated: true, lastError: null });
        } else {
          // This device knows of a finished setup, so a missing row is a problem, not a new user.
          set({ lastError: "Profile data is unavailable" });
        }
      } catch (error) {
        if (isCurrent()) {
          set({ lastError: error instanceof Error ? error.message : "Profile refresh failed" });
        }
      } finally {
        if (isCurrent()) set({ isLoading: false });
      }
    })();
    activeRefresh = { userId: startUserId, generation, promise };
    try {
      await promise;
    } finally {
      if (activeRefresh?.generation === generation) activeRefresh = null;
    }
  },
}));
