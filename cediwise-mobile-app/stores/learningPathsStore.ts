import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

import type { PathStepId } from "@/constants/learningPaths";
import type { CheckInputs } from "@/utils/learningPathChecks";

export type PathRecord = {
  visited: PathStepId[];
  /** What was typed into "check yours". Pay and loan amounts stay on this phone. */
  inputs: CheckInputs;
  tasks: string[];
  outcome: { id: string; on: string; followUpOn: string | null } | null;
};

export const EMPTY_PATH: PathRecord = { visited: [], inputs: {}, tasks: [], outcome: null };

const storageKey = (userId: string) => `@cediwise_learning_paths:${userId}`;

type LearningPathsStore = {
  userId: string | null;
  ready: boolean;
  records: Record<string, PathRecord>;
  init: (userId: string | null) => Promise<void>;
  update: (pathId: string, change: (record: PathRecord) => PathRecord) => void;
};

let writes = Promise.resolve();

/** Progress on learning paths. Kept on this phone only, for each account. */
export const useLearningPathsStore = create<LearningPathsStore>((set, get) => ({
  userId: null, ready: false, records: {},
  init: async (userId) => {
    if (get().userId === userId && get().ready) return;
    set({ userId, ready: false, records: {} });
    if (!userId) return;
    let records: Record<string, PathRecord> = {};
    try {
      await writes;
      const raw = await AsyncStorage.getItem(storageKey(userId));
      const saved: unknown = raw ? JSON.parse(raw) : null;
      if (saved && typeof saved === "object" && !Array.isArray(saved)) records = saved as Record<string, PathRecord>;
    } catch {
      // An unreadable copy starts the paths again.
    }
    if (get().userId === userId && !get().ready) set({ records, ready: true });
  },
  update: (pathId, change) => {
    const { userId, ready } = get();
    if (!userId || !ready) return;
    const records = { ...get().records, [pathId]: change(get().records[pathId] ?? EMPTY_PATH) };
    set({ records });
    // One write at a time, so an older copy never lands last.
    writes = writes.then(() => AsyncStorage.setItem(storageKey(userId), JSON.stringify(records))).catch(() => undefined);
  },
}));

export async function clearLearningPathsForDeletedAccount(userId: string): Promise<void> {
  await writes;
  await AsyncStorage.removeItem(storageKey(userId));
  if (useLearningPathsStore.getState().userId === userId) useLearningPathsStore.setState({ userId: null, ready: false, records: {} });
}
