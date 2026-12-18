/** @jest-environment node */

import { useBudgetStore } from "../budgetStore";

let deferredState: { resolve: (v: any) => void; promise: Promise<any> };
let deferredQueue: { resolve: (v: any) => void; promise: Promise<any> };

const mockLoadBudgetState = jest.fn();
const mockLoadBudgetQueue = jest.fn();
const mockSaveBudgetState = jest.fn();

jest.mock("@/utils/budgetStorage", () => ({
  BUDGET_CHANGED_EVENT: "cediwise_budget_changed",
  createEmptyBudgetState: jest.fn((userId: string) => ({
    version: 1,
    userId,
    prefs: {},
    incomeSources: [],
    cycles: [],
    categories: [],
    transactions: [],
    updatedAt: new Date().toISOString(),
  })),
  createEmptyQueue: jest.fn((userId: string) => ({
    version: 1,
    userId,
    items: [],
    updatedAt: new Date().toISOString(),
  })),
  loadBudgetState: (...args: any[]) => mockLoadBudgetState(...args),
  loadBudgetQueue: (...args: any[]) => mockLoadBudgetQueue(...args),
  loadBudgetStateAndQueue: async (...args: any[]) => {
    const [state, queue] = await Promise.all([mockLoadBudgetState(...args), mockLoadBudgetQueue(...args)]);
    return { state, queue };
  },
  saveBudgetState: (...args: any[]) => mockSaveBudgetState(...args),
}));

function makeDeferred() {
  let resolve: (v: any) => void;
  const promise = new Promise<any>((res) => {
    resolve = res;
  });
  return { promise, resolve: resolve! };
}

describe("budgetStore logout race", () => {
  beforeEach(() => {
    deferredState = makeDeferred();
    deferredQueue = makeDeferred();
    mockLoadBudgetState.mockReturnValue(deferredState.promise);
    mockLoadBudgetQueue.mockReturnValue(deferredQueue.promise);
    mockSaveBudgetState.mockReset().mockResolvedValue(undefined);

    useBudgetStore.setState({
      userId: null,
      state: null,
      queue: null,
      isLoading: true,
    });
  });

  it("does not overwrite cleared state when logout happens during reload", async () => {
    const emptyState = {
      version: 1,
      userId: "user-A",
      prefs: {},
      incomeSources: [],
      cycles: [],
      categories: [],
      transactions: [],
      updatedAt: new Date().toISOString(),
    };
    const emptyQueue = {
      version: 1,
      userId: "user-A",
      items: [],
      updatedAt: new Date().toISOString(),
    };

    useBudgetStore.setState({ userId: "user-A", state: null, queue: null });
    const reloadPromise = useBudgetStore.getState().reload();

    useBudgetStore.getState().initForUser(null);

    deferredState.resolve(emptyState);
    deferredQueue.resolve(emptyQueue);

    await reloadPromise;

    const state = useBudgetStore.getState();
    expect(state.userId).toBeNull();
    expect(state.state).toBeNull();
    expect(state.queue).toBeNull();
  });

  it("does not overwrite cleared state when logout happens during initForUser", async () => {
    const emptyState = {
      version: 1,
      userId: "user-A",
      prefs: {},
      incomeSources: [],
      cycles: [],
      categories: [],
      transactions: [],
      updatedAt: new Date().toISOString(),
    };
    const emptyQueue = {
      version: 1,
      userId: "user-A",
      items: [],
      updatedAt: new Date().toISOString(),
    };

    const initPromise = useBudgetStore.getState().initForUser("user-A");

    useBudgetStore.getState().initForUser(null);

    deferredState.resolve(emptyState);
    deferredQueue.resolve(emptyQueue);

    await initPromise;

    const state = useBudgetStore.getState();
    expect(state.userId).toBeNull();
    expect(state.state).toBeNull();
    expect(state.queue).toBeNull();
  });

  it("keeps a newer in-memory snapshot when an older persistence request fails", async () => {
    const initial = { version: 1, userId: "user-A", prefs: {}, incomeSources: [], cycles: [], categories: [], transactions: [], updatedAt: "now" };
    const optimistic = { ...initial, prefs: { paydayDay: 10 } };
    const newer = { ...initial, prefs: { paydayDay: 15 } };
    let rejectSave!: (error: Error) => void;
    mockSaveBudgetState.mockReturnValue(new Promise((_resolve, reject) => { rejectSave = reject; }));
    useBudgetStore.setState({ userId: "user-A", state: initial as any });

    const pending = useBudgetStore.getState().persistState(optimistic as any);
    useBudgetStore.setState({ state: newer as any });
    rejectSave(new Error("disk write failed"));

    await expect(pending).rejects.toThrow("disk write failed");
    expect(useBudgetStore.getState().state).toBe(newer);
  });

  it("publishes the canonical persisted snapshot after a successful write", async () => {
    const initial = { version: 1, userId: "user-A", prefs: {}, incomeSources: [], cycles: [], categories: [], transactions: [], updatedAt: "before" };
    const optimistic = { ...initial, prefs: { paydayDay: 10 } };
    const persisted = { ...optimistic, persistenceRevision: 1, updatedAt: "after", historyCoverage: { windowStart: "", windowEnd: "", state: "stale" } };
    mockSaveBudgetState.mockResolvedValue(persisted);
    useBudgetStore.setState({ userId: "user-A", state: initial as any });

    await useBudgetStore.getState().persistState(optimistic as any);

    expect(useBudgetStore.getState().state).toEqual(persisted);
  });
});
