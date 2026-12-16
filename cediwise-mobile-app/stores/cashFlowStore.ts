import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

import { enqueueMutation } from "@/utils/budgetStorage";
import { flushBudgetQueue } from "@/utils/budgetSync";
import { log } from "@/utils/logger";
import { supabase } from "@/utils/supabase";
import { uuidv4 } from "@/utils/uuid";
import { readProfileFields } from "../utils/profileRead";

const CACHE_PREFIX = "@cediwise_cash_flow:";

function cacheKey(userId: string): string {
  return `${CACHE_PREFIX}${userId}`;
}

type CachedCashFlow = {
  balance: number | null;
  monthlyIncome: number | null;
  monthlyIncomeConfirmedNet?: boolean;
  lastReset: string | null;
};

export type CashFlowStoreState = {
  userId: string | null;
  balance: number | null;
  monthlyIncome: number | null;
  monthlyIncomeConfirmedNet: boolean;
  lastReset: string | null;
  isLoading: boolean;
  isSetup: boolean;
  logoutEpoch: number;
  snapshotRevision: number;
};

export type CashFlowStoreActions = {
  initForUser: (userId: string | null) => Promise<void>;
  refresh: () => Promise<void>;
  setupCashFlow: (params: {
    balance: number;
    monthlyIncome: number;
    paydayDay?: number;
  }) => Promise<void>;
  updateBalance: (balance: number) => Promise<void>;
  resetForLogout: () => Promise<void>;
};

export type CashFlowStore = CashFlowStoreState & CashFlowStoreActions;

const initialState: CashFlowStoreState = {
  userId: null,
  balance: null,
  monthlyIncome: null,
  monthlyIncomeConfirmedNet: false,
  lastReset: null,
  isLoading: false,
  isSetup: false,
  logoutEpoch: 0,
  snapshotRevision: 0,
};

export const useCashFlowStore = create<CashFlowStore>((set, get) => ({
  ...initialState,

  initForUser: async (userId: string | null) => {
    if (!userId) {
      set((state) => ({ ...initialState, logoutEpoch: state.logoutEpoch + 1 }));
      return;
    }
    const ownerChanged = get().userId !== userId;
    set((state) => ownerChanged
      ? {
          ...initialState,
          userId,
          isLoading: true,
          logoutEpoch: state.logoutEpoch + 1,
        }
      : { userId, isLoading: true });
    await get().refresh();
  },

  refresh: async () => {
    const { userId } = get();
    if (!userId) {
      set({ isLoading: false });
      return;
    }
    // Track current logout epoch to guard against mid-refresh logout races
    const currentEpoch = get().logoutEpoch;
    const requestSnapshotRevision = get().snapshotRevision;

    const startUserId = userId;
    set({ isLoading: true });

    // Load from AsyncStorage cache first
    try {
      const raw = await AsyncStorage.getItem(cacheKey(startUserId));
      if (get().userId !== startUserId || get().logoutEpoch !== currentEpoch) return;
      if (get().snapshotRevision !== requestSnapshotRevision) {
        set({ isLoading: false });
        return;
      }
      if (raw) {
        const cached = JSON.parse(raw) as CachedCashFlow;
        const isSetup =
          cached.balance != null && cached.monthlyIncome != null;
        set({
          balance: cached.balance,
          monthlyIncome: cached.monthlyIncome,
          monthlyIncomeConfirmedNet: cached.monthlyIncomeConfirmedNet === true,
          lastReset: cached.lastReset,
          isSetup,
          isLoading: false,
        });
        // fall through to fetch remote to refresh data
      }
    } catch {
      // ignore
    }

    if (
      get().userId !== startUserId ||
      get().logoutEpoch !== currentEpoch
    ) return;
    if (get().snapshotRevision !== requestSnapshotRevision) {
      set({ isLoading: false });
      return;
    }

    // Fetch from Supabase
    if (!supabase) {
      set({ isLoading: false });
      return;
    }

    try {
      const { data, error } = await readProfileFields(startUserId, ["cash_flow_balance", "cash_flow_monthly_income", "cash_flow_last_reset", "stable_salary"]);

        // If user logged out during the fetch, skip applying updates
        if (
          get().userId !== startUserId ||
          get().logoutEpoch !== currentEpoch ||
          get().snapshotRevision !== requestSnapshotRevision
        ) return;
        if (error || !data) {
          set({ isLoading: false });
          return;
        }

      const balance =
        data.cash_flow_balance != null
          ? Number(data.cash_flow_balance)
          : null;
      const currentState = get();
      const remoteCashFlowIncome = data.cash_flow_monthly_income != null
        ? Number(data.cash_flow_monthly_income)
        : null;
      const remoteIncome = remoteCashFlowIncome ??
        (data.stable_salary != null ? Number(data.stable_salary) : null);
      const remoteLastReset = (data.cash_flow_last_reset as string | null) ?? null;
      const currentSnapshotTime = currentState.lastReset ? Date.parse(currentState.lastReset) : NaN;
      const remoteSnapshotTime = remoteLastReset ? Date.parse(remoteLastReset) : NaN;
      const remoteSnapshotIsNewer =
        Number.isFinite(remoteSnapshotTime) &&
        (!Number.isFinite(currentSnapshotTime) || remoteSnapshotTime > currentSnapshotTime);
      const hasLocalNetConfirmation =
        currentState.userId === startUserId &&
        currentState.monthlyIncomeConfirmedNet &&
        (!remoteSnapshotIsNewer || remoteCashFlowIncome === currentState.monthlyIncome);
      // A local confirmation remains bound to the exact locally entered amount;
      // never transfer it to a different or legacy remote value.
      const monthlyIncomeFromProfile = hasLocalNetConfirmation
        ? currentState.monthlyIncome
        : remoteIncome;
      const monthlyIncomeConfirmedNet = hasLocalNetConfirmation;
      const preserveNewerLocalSnapshot =
        Number.isFinite(currentSnapshotTime) &&
        (!Number.isFinite(remoteSnapshotTime) || currentSnapshotTime > remoteSnapshotTime);
      const balanceFromProfile = preserveNewerLocalSnapshot
        ? currentState.balance
        : balance;
      const lastReset = preserveNewerLocalSnapshot
        ? currentState.lastReset
        : remoteLastReset;
      const isSetup = balanceFromProfile != null && monthlyIncomeFromProfile != null;
      // Guard against logout during async work
      if (get().userId !== startUserId || get().logoutEpoch !== currentEpoch) return;
      set({
        balance: balanceFromProfile,
        monthlyIncome: monthlyIncomeFromProfile,
        monthlyIncomeConfirmedNet,
        lastReset,
        isSetup,
      });

      await AsyncStorage.setItem(
        cacheKey(startUserId),
        JSON.stringify({
          balance: balanceFromProfile,
          monthlyIncome: monthlyIncomeFromProfile,
          monthlyIncomeConfirmedNet,
          lastReset,
        } satisfies CachedCashFlow)
      );
    } catch (err) {
      log.error("cashFlowStore.refresh failed:", err);
    } finally {
      // If user logged out mid-refresh, skip finalizing this refresh
      if (get().userId === startUserId && get().logoutEpoch === currentEpoch) {
        set({ isLoading: false });
      }
    }
  },

  setupCashFlow: async ({ balance, monthlyIncome, paydayDay }) => {
    const { userId } = get();
    if (!userId) throw new Error("User not authenticated");

    const now = new Date().toISOString();

    set({
      balance,
      monthlyIncome,
      monthlyIncomeConfirmedNet: true,
      lastReset: now,
      isSetup: true,
      snapshotRevision: get().snapshotRevision + 1,
    });

    await AsyncStorage.setItem(
      cacheKey(userId),
      JSON.stringify({
        balance,
        monthlyIncome,
        monthlyIncomeConfirmedNet: true,
        lastReset: now,
      } satisfies CachedCashFlow)
    );

    const profilePayload: Record<string, unknown> = {
      id: userId,
      cash_flow_balance: balance,
      cash_flow_monthly_income: monthlyIncome,
      cash_flow_last_reset: now,
      updated_at: now,
    };

    if (paydayDay != null) {
      profilePayload.payday_day = paydayDay;
    }

    await enqueueMutation(userId, {
      id: uuidv4(),
      userId,
      createdAt: now,
      kind: "upsert_profile",
      payload: profilePayload,
    });

    await flushBudgetQueue(userId);
  },

  updateBalance: async (balance: number) => {
    const { userId, monthlyIncome } = get();
    if (!userId) throw new Error("User not authenticated");

    const now = new Date().toISOString();

    set({
      balance,
      lastReset: now,
      snapshotRevision: get().snapshotRevision + 1,
    });

    await AsyncStorage.setItem(
      cacheKey(userId),
      JSON.stringify({
        balance,
        monthlyIncome,
        monthlyIncomeConfirmedNet: get().monthlyIncomeConfirmedNet,
        lastReset: now,
      } satisfies CachedCashFlow)
    );

    await enqueueMutation(userId, {
      id: uuidv4(),
      userId,
      createdAt: now,
      kind: "upsert_profile",
      payload: {
        id: userId,
        cash_flow_balance: balance,
        cash_flow_last_reset: now,
        updated_at: now,
      },
    });

    await flushBudgetQueue(userId);
  },

  resetForLogout: (): Promise<void> => {
    const { userId } = get();
    if (userId) {
      // Fire-and-forget remove to minimize logout latency in tests
      AsyncStorage.removeItem(cacheKey(userId)).catch(() => {});
    }
    // bump epoch to invalidate any pending refreshes and reset state
    set((state) => ({
      ...initialState,
      logoutEpoch: state.logoutEpoch + 1,
    }));
    return Promise.resolve();
  },
}));
