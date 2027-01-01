import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

import { readCycleRollovers, type CycleRollover } from "@/utils/budgetCycleAutoRollover";

export type LoggedBill = { id: string; name: string; amount: number; date: string; loggedAt: string; undone: boolean };

type Saved = {
  /** Off until the person turns it on. */
  autoLogBills: boolean;
  /** Bill dates already logged or skipped, by entry id. */
  handled: string[];
  /** Bills the app logged by itself, newest first. */
  loggedBills: LoggedBill[];
  /** Everything recorded up to here has been shown. */
  seenUntil: string | null;
  /** Kinds of smart tip marked "Not useful", and until when. */
  mutedTips: Record<string, string>;
  /** The week of the last Autopilot recap that was closed. */
  recapSeen: string | null;
};

const EMPTY: Saved = { autoLogBills: false, handled: [], loggedBills: [], seenUntil: null, mutedTips: {}, recapSeen: null };
const storageKey = (userId: string) => `@cediwise_automation:${userId}`;

type AutomationStore = Saved & {
  userId: string | null;
  ready: boolean;
  /** The budget was read from the account since the app opened. Nothing is logged automatically before that. */
  budgetFresh: boolean;
  /** From the account, so work done by another phone shows here too. */
  rollovers: CycleRollover[];
  init: (userId: string | null) => Promise<void>;
  refresh: () => Promise<void>;
  save: (change: (saved: Saved) => Partial<Saved>) => void;
};

let writes = Promise.resolve();

/** What the app did by itself, and which of it this person has seen. */
export const useAutomationStore = create<AutomationStore>((set, get) => ({
  ...EMPTY, userId: null, ready: false, budgetFresh: false, rollovers: [],
  init: async (userId) => {
    if (get().userId === userId && get().ready) return;
    set({ ...EMPTY, userId, ready: false, budgetFresh: false, rollovers: [] });
    if (!userId) return;
    let saved: Partial<Saved> = {};
    try {
      await writes;
      const raw = await AsyncStorage.getItem(storageKey(userId));
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) saved = parsed as Partial<Saved>;
    } catch {
      // An unreadable copy starts again with everything off.
    }
    if (get().userId === userId && !get().ready) set({ ...EMPTY, ...saved, ready: true });
  },
  refresh: async () => {
    const { userId } = get();
    if (!userId) return;
    const rollovers = await readCycleRollovers();
    if (rollovers && get().userId === userId) set({ rollovers });
  },
  save: (change) => {
    const { userId, ready, autoLogBills, handled, loggedBills, seenUntil, mutedTips, recapSeen } = get();
    if (!userId || !ready) return;
    const next = { autoLogBills, handled, loggedBills, seenUntil, mutedTips, recapSeen };
    Object.assign(next, change(next));
    // Bill dates are only looked at for a week, so old ones can go.
    next.handled = [...new Set(next.handled)].slice(-300);
    next.loggedBills = next.loggedBills.slice(0, 50);
    set(next);
    // One write at a time, so an older copy never lands last.
    writes = writes.then(() => AsyncStorage.setItem(storageKey(userId), JSON.stringify(next))).catch(() => undefined);
  },
}));

export async function clearAutomationForDeletedAccount(userId: string): Promise<void> {
  await writes;
  await AsyncStorage.removeItem(storageKey(userId));
  if (useAutomationStore.getState().userId === userId) void useAutomationStore.getState().init(null);
}
