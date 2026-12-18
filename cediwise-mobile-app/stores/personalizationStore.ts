import { createFreshness } from "@/utils/storeFreshness";
import {
  fetchPersonalizationStatusRemote,
  readPersonalizationStatusCache,
  writePersonalizationStatusCache,
} from "@/utils/profileVitals";
import { create } from "zustand";

export type PersonalizationStoreState = {
  userId: string | null;
  isLoading: boolean;
  setupCompleted: boolean;
  hasProfile: boolean;
};

export type PersonalizationStoreActions = {
  initForUser: (userId: string | null) => Promise<void>;
  refresh: () => Promise<void>;
  /** After vitals finish — hide personalization banner before remote catches up. */
  applyOptimisticSetupCompleted: (expectedUserId?: string) => boolean;
};

export type PersonalizationStore =
  PersonalizationStoreState & PersonalizationStoreActions;

function mergePersonalizationFromRemote(
  cachedSetupCompleted: boolean,
  remote: { exists: boolean; setupCompleted: boolean },
): { setupCompleted: boolean; hasProfile: boolean } {
  const setupCompleted = remote.setupCompleted || cachedSetupCompleted;
  const hasProfile = remote.exists || setupCompleted;
  return { setupCompleted, hasProfile };
}

const freshness = createFreshness();

export const usePersonalizationStore = create<PersonalizationStore>(
  (set, get) => ({
    userId: null,
    isLoading: true,
    setupCompleted: false,
    hasProfile: false,

    initForUser: async (userId: string | null) => {
      const { userId: currentUserId, isLoading: currentLoading } = get();
      if (userId === currentUserId && currentLoading) {
        return;
      }
      if (userId === currentUserId && userId !== null) {
        if (!freshness.isFresh(userId)) void get().refresh();
        return;
      }

      freshness.clear();
      set({ userId, isLoading: true });
      if (!userId) {
        set({ setupCompleted: false, hasProfile: false, isLoading: false });
        return;
      }
      await get().refresh();
    },

    applyOptimisticSetupCompleted: (expectedUserId) => {
      const { userId } = get();
      if (!userId || (expectedUserId && userId !== expectedUserId)) return false;
      set({ setupCompleted: true, hasProfile: true, isLoading: false });
      return true;
    },

    refresh: async () => {
      const { userId } = get();
      if (!userId) {
        set({ setupCompleted: false, hasProfile: false, isLoading: false });
        return;
      }

      const startUserId = userId;
      set({ isLoading: true });

      const cached = await readPersonalizationStatusCache(startUserId);
      const cachedSetupCompleted = cached?.setupCompleted === true;
      const cachedSkippedVitals = cached?.skippedVitals === true;
      if (cached && get().userId === startUserId) {
        set({
          setupCompleted: cached.setupCompleted,
          hasProfile: cached.setupCompleted,
          isLoading: false,
        });
      }

      try {
        const remote = await fetchPersonalizationStatusRemote(startUserId);
        if (get().userId !== startUserId) return;
        const merged = mergePersonalizationFromRemote(
          cachedSetupCompleted,
          remote,
        );
        set(merged);
        freshness.mark(startUserId);
        await writePersonalizationStatusCache(
          startUserId,
          merged.setupCompleted,
          {
            serverSetupCompleted: remote.setupCompleted,
            skippedVitals: remote.setupCompleted ? false : cachedSkippedVitals,
          },
        );
      } catch {
        if (get().userId !== startUserId) return;
        if (!cachedSetupCompleted) {
          set({ hasProfile: false });
        }
      } finally {
        if (get().userId === startUserId) {
          set({ isLoading: false });
        }
      }
    },
  }),
);
