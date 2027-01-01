/** @jest-environment node */

import { useProfileVitalsStore } from "../profileVitalsStore";
import type { ProfileVitals } from "@/utils/profileVitals";

let deferred: { resolve: (v: any) => void; promise: Promise<any> };

const mockReadProfileVitalsCache = jest.fn();
const mockReadPersonalizationStatusCache = jest.fn();
const mockFetchProfileVitalsRemote = jest.fn();
const mockWriteProfileVitalsCache = jest.fn().mockResolvedValue(undefined);

jest.mock("@/utils/profileVitals", () => ({
  readProfileVitalsCache: (...args: any[]) => mockReadProfileVitalsCache(...args),
  readPersonalizationStatusCache: (...args: any[]) => mockReadPersonalizationStatusCache(...args),
  fetchProfileVitalsRemote: (...args: any[]) =>
    mockFetchProfileVitalsRemote(...args),
  writeProfileVitalsCache: (...args: any[]) =>
    mockWriteProfileVitalsCache(...args),
}));

describe("profileVitalsStore logout race", () => {
  beforeEach(() => {
    let resolve: (v: any) => void;
    deferred = {
      promise: new Promise<any>((res) => {
        resolve = res;
      }),
      resolve: null as any,
    };
    deferred.resolve = resolve!;

    mockReadProfileVitalsCache.mockResolvedValue(null);
    mockReadPersonalizationStatusCache.mockResolvedValue(null);
    mockFetchProfileVitalsRemote.mockReturnValue(deferred.promise);
    mockReadProfileVitalsCache.mockClear();
    mockReadPersonalizationStatusCache.mockClear();
    mockFetchProfileVitalsRemote.mockClear();
    mockWriteProfileVitalsCache.mockClear();

    useProfileVitalsStore.setState({
      userId: null,
      vitals: null,
      isLoading: true,
    });
  });

  it("does not overwrite cleared state when logout happens during refresh", async () => {
    useProfileVitalsStore.setState({ userId: "user-A", vitals: null });
    const refreshPromise = useProfileVitalsStore.getState().refresh();

    useProfileVitalsStore.getState().initForUser(null);

    deferred.resolve({
      setup_completed: true,
      payday_day: 15,
      interests: [],
      stable_salary: 5000,
      auto_tax: true,
      side_income: 0,
      rent: 1000,
      tithe_remittance: 0,
      debt_obligations: 0,
      utilities_mode: "general",
      utilities_total: 100,
      utilities_ecg: 0,
      utilities_water: 0,
      primary_goal: null,
      strategy: null,
      needs_pct: null,
      wants_pct: null,
      savings_pct: null,
      life_stage: null,
      spending_style: null,
      financial_priority: null,
      income_frequency: "monthly",
      dependents_count: 0,
      profile_version: 1,
    });

    await refreshPromise;

    const state = useProfileVitalsStore.getState();
    expect(state.userId).toBeNull();
    expect(state.vitals).toBeNull();
  });

  it("ends uncached profile loading with an unavailable error when the remote read stalls", async () => {
    jest.useFakeTimers();
    try {
      useProfileVitalsStore.setState({ userId: "user-A", vitals: null, isLoading: true, lastError: null });
      mockFetchProfileVitalsRemote.mockReturnValue(new Promise(() => {}));

      void useProfileVitalsStore.getState().refresh();
      await jest.advanceTimersByTimeAsync(5_000);

      const state = useProfileVitalsStore.getState();
      expect(state.isLoading).toBe(false);
      expect(state.vitals).toBeNull();
      expect(state.lastError).toMatch(/timed out/i);
    } finally {
      jest.useRealTimers();
    }
  });

  it("deduplicates a refresh after cached profile values end the loading state", async () => {
    const currentVitals: ProfileVitals = {
      setup_completed: false,
      payday_day: 15,
      interests: [],
      stable_salary: 5000,
      auto_tax: true,
      side_income: 0,
      rent: 1000,
      tithe_remittance: 0,
      debt_obligations: 0,
      utilities_mode: "general",
      utilities_total: 100,
      utilities_ecg: 0,
      utilities_water: 0,
      primary_goal: null,
      strategy: null,
      needs_pct: null,
      wants_pct: null,
      savings_pct: null,
      life_stage: null,
      spending_style: null,
      financial_priority: null,
      income_frequency: "monthly",
      dependents_count: 0,
      profile_version: 1,
    };
    useProfileVitalsStore.setState({ userId: "user-A", vitals: null, isLoading: true, lastError: null });

    const firstRefresh = useProfileVitalsStore.getState().refresh();
    for (let attempt = 0; attempt < 5 && mockFetchProfileVitalsRemote.mock.calls.length === 0; attempt += 1) {
      await Promise.resolve();
    }
    expect(mockFetchProfileVitalsRemote).toHaveBeenCalledTimes(1);
    useProfileVitalsStore.setState({ vitals: currentVitals, isLoading: false });
    const secondRefresh = useProfileVitalsStore.getState().refreshIfStale();
    expect(mockFetchProfileVitalsRemote).toHaveBeenCalledTimes(1);
    deferred.resolve(currentVitals);
    await Promise.all([firstRefresh, secondRefresh]);

    expect(useProfileVitalsStore.getState().vitals?.setup_completed).toBe(false);
    expect(useProfileVitalsStore.getState().lastError).toBeNull();
  });

  it("preserves local profile values while setup is waiting to sync", async () => {
    const localVitals: ProfileVitals = {
      setup_completed: true,
      payday_day: 10,
      interests: [],
      stable_salary: 8000,
      auto_tax: false,
      side_income: 0,
      rent: 1200,
      tithe_remittance: 0,
      debt_obligations: 0,
      utilities_mode: "general",
      utilities_total: 150,
      utilities_ecg: 0,
      utilities_water: 0,
      primary_goal: null,
      strategy: null,
      needs_pct: 50,
      wants_pct: 30,
      savings_pct: 20,
      life_stage: null,
      spending_style: null,
      financial_priority: null,
      income_frequency: "monthly",
      dependents_count: 0,
      profile_version: 1,
    };
    const staleRemote = { ...localVitals, setup_completed: false, stable_salary: 5000, rent: 700 };
    mockReadProfileVitalsCache.mockResolvedValueOnce({ vitals: localVitals, updatedAt: "2026-12-04T00:00:00.000Z" });
    mockReadPersonalizationStatusCache.mockResolvedValueOnce({ setupCompleted: true, serverSetupCompleted: false });
    mockFetchProfileVitalsRemote.mockResolvedValueOnce(staleRemote);
    useProfileVitalsStore.setState({ userId: "user-A", vitals: null, isLoading: true, lastError: null });

    await useProfileVitalsStore.getState().refresh();

    expect(useProfileVitalsStore.getState().vitals).toMatchObject({
      setup_completed: true,
      stable_salary: 8000,
      rent: 1200,
    });
  });

  it("reports a new account with no profile row, and forgets that for the next user", async () => {
    useProfileVitalsStore.setState({ userId: "user-A", vitals: null, isLoading: true, lastError: null, notCreated: false });
    mockFetchProfileVitalsRemote.mockResolvedValueOnce(null);
    await useProfileVitalsStore.getState().refresh({ force: true });
    expect(useProfileVitalsStore.getState()).toMatchObject({ notCreated: true, lastError: null, isLoading: false });

    await useProfileVitalsStore.getState().initForUser(null);
    expect(useProfileVitalsStore.getState().notCreated).toBe(false);
  });

  it("does not offer setup again when this device already finished it", async () => {
    mockReadPersonalizationStatusCache.mockResolvedValueOnce({ setupCompleted: true, serverSetupCompleted: true });
    mockFetchProfileVitalsRemote.mockResolvedValueOnce(null);
    useProfileVitalsStore.setState({ userId: "user-A", vitals: null, isLoading: true, lastError: null, notCreated: false });
    await useProfileVitalsStore.getState().refresh({ force: true });
    expect(useProfileVitalsStore.getState()).toMatchObject({ notCreated: false, lastError: "Profile data is unavailable" });
  });

  it("forces a fresh profile read after a setup mutation", async () => {
    const latestVitals: ProfileVitals = {
      setup_completed: true,
      payday_day: 15,
      interests: [],
      stable_salary: 9000,
      auto_tax: true,
      side_income: 0,
      rent: 1300,
      tithe_remittance: 0,
      debt_obligations: 0,
      utilities_mode: "general",
      utilities_total: 150,
      utilities_ecg: 0,
      utilities_water: 0,
      primary_goal: null,
      strategy: null,
      needs_pct: 50,
      wants_pct: 30,
      savings_pct: 20,
      life_stage: null,
      spending_style: null,
      financial_priority: null,
      income_frequency: "monthly",
      dependents_count: 0,
      profile_version: 1,
    };
    useProfileVitalsStore.setState({ userId: "user-A", vitals: null, isLoading: true, lastError: null });
    const oldRefresh = useProfileVitalsStore.getState().refresh();
    for (let attempt = 0; attempt < 5 && mockFetchProfileVitalsRemote.mock.calls.length === 0; attempt += 1) {
      await Promise.resolve();
    }
    mockFetchProfileVitalsRemote.mockResolvedValue(latestVitals);
    const forcedRefresh = useProfileVitalsStore.getState().refresh({ force: true });
    for (let attempt = 0; attempt < 5 && mockFetchProfileVitalsRemote.mock.calls.length < 2; attempt += 1) {
      await Promise.resolve();
    }
    expect(mockFetchProfileVitalsRemote.mock.calls.length).toBeGreaterThanOrEqual(2);
    await forcedRefresh;
    deferred.resolve({ ...latestVitals, stable_salary: 1000 });
    await oldRefresh;

    expect(useProfileVitalsStore.getState().vitals?.stable_salary).toBe(9000);
  });

  it("invalidates a startup response that arrives after a local setup save", async () => {
    const localVitals: ProfileVitals = {
      setup_completed: true,
      payday_day: 10,
      interests: [],
      stable_salary: 8500,
      auto_tax: false,
      side_income: 0,
      rent: 1100,
      tithe_remittance: 0,
      debt_obligations: 0,
      utilities_mode: "general",
      utilities_total: 100,
      utilities_ecg: 0,
      utilities_water: 0,
      primary_goal: null,
      strategy: null,
      needs_pct: 55,
      wants_pct: 25,
      savings_pct: 20,
      life_stage: null,
      spending_style: null,
      financial_priority: null,
      income_frequency: "monthly",
      dependents_count: 0,
      profile_version: 1,
    };
    useProfileVitalsStore.setState({ userId: "user-A", vitals: null, isLoading: true, lastError: null });
    const startupRead = useProfileVitalsStore.getState().refresh();
    for (let attempt = 0; attempt < 5 && mockFetchProfileVitalsRemote.mock.calls.length === 0; attempt += 1) {
      await Promise.resolve();
    }
    const save = useProfileVitalsStore.getState().saveLocalVitals("user-A", localVitals);
    await save;
    deferred.resolve({ ...localVitals, setup_completed: false, stable_salary: 4000, rent: 500 });
    await startupRead;

    expect(useProfileVitalsStore.getState().vitals).toMatchObject({ stable_salary: 8500, rent: 1100 });
    expect(mockWriteProfileVitalsCache).toHaveBeenCalledTimes(1);
    expect(mockWriteProfileVitalsCache).toHaveBeenCalledWith("user-A", localVitals, { required: true });
  });

  it("does not cancel the current account refresh for a late save from another account", async () => {
    const accountBVitals: ProfileVitals = {
      setup_completed: true,
      payday_day: 15,
      interests: [],
      stable_salary: 7000,
      auto_tax: true,
      side_income: 0,
      rent: 900,
      tithe_remittance: 0,
      debt_obligations: 0,
      utilities_mode: "general",
      utilities_total: 100,
      utilities_ecg: 0,
      utilities_water: 0,
      primary_goal: null,
      strategy: null,
      needs_pct: 50,
      wants_pct: 30,
      savings_pct: 20,
      life_stage: null,
      spending_style: null,
      financial_priority: null,
      income_frequency: "monthly",
      dependents_count: 0,
      profile_version: 1,
    };
    useProfileVitalsStore.setState({ userId: "user-B", vitals: null, isLoading: true, lastError: null });
    const accountBRefresh = useProfileVitalsStore.getState().refresh();
    for (let attempt = 0; attempt < 5 && mockFetchProfileVitalsRemote.mock.calls.length === 0; attempt += 1) {
      await Promise.resolve();
    }
    await useProfileVitalsStore.getState().saveLocalVitals("user-A", accountBVitals);
    deferred.resolve(accountBVitals);
    await accountBRefresh;

    expect(useProfileVitalsStore.getState().userId).toBe("user-B");
    expect(useProfileVitalsStore.getState().vitals?.stable_salary).toBe(7000);
  });

  it("ends loading with an error when cache access rejects", async () => {
    useProfileVitalsStore.setState({ userId: "user-A", vitals: null, isLoading: true, lastError: null });
    mockReadProfileVitalsCache.mockRejectedValueOnce(new Error("device storage unavailable"));

    await useProfileVitalsStore.getState().refresh();

    expect(useProfileVitalsStore.getState().isLoading).toBe(false);
    expect(useProfileVitalsStore.getState().lastError).toBe("device storage unavailable");
  });
});
