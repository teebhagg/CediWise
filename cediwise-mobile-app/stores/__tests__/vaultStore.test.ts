/** @jest-environment node */

/**
 * Tests for stores/vaultStore.ts — init, refresh, rollover deposit, initial balance,
 * logout race, and backfill idempotency.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import type { BudgetCycle, BudgetMutation, BudgetState, BudgetTransaction, VaultDeposit } from "@/types/budget";
import { saveBudgetQueue } from "@/utils/budgetStorage";
import { computeVaultTotal } from "@/utils/vaultCalculator";
import { useBudgetStore } from "../budgetStore";
import { useRecurringExpensesStore } from "../recurringExpensesStore";
import { useVaultStore } from "../vaultStore";

const mockEnqueueMutation = jest.fn();
const mockFlushUntil = jest.fn().mockResolvedValue({ ok: true });
const mockReadBudgetCycleTotals = jest.fn();
const mockReadBudgetRolloverIncomeRevision = jest.fn();

jest.mock("@/utils/budgetAggregateApi", () => ({
  readBudgetCycleTotals: (...args: unknown[]) => mockReadBudgetCycleTotals(...args),
  readBudgetRolloverIncomeRevision: (...args: unknown[]) => mockReadBudgetRolloverIncomeRevision(...args),
}));

jest.mock("@/utils/budgetStorage", () => {
  const actual = jest.requireActual<typeof import("@/utils/budgetStorage")>(
    "@/utils/budgetStorage",
  );
  return {
    ...actual,
    enqueueMutation: (...args: unknown[]) => mockEnqueueMutation(...args),
  };
});

jest.mock("@/utils/budgetSync", () => ({
  flushBudgetQueueUntilMutationIdsCleared: (...args: unknown[]) =>
    mockFlushUntil(...args),
}));

// The logout reset loads every store, and feature flags pull in native Expo modules.
jest.mock("@/utils/featureFlags", () => ({
  isValueFirstOnboardingEnabled: jest.fn().mockResolvedValue(false),
}));

jest.mock("@/services/androidSmsListener", () => ({
  stopMoMoSmsListener: jest.fn(),
}));

jest.mock("@/services/androidMoMoQueue", () => ({
  stopAndClearNativeMoMoCapture: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("@/utils/incomeCalculations", () => ({
  getMonthlyDisposableIncome: jest.fn(() => ({
    netIncome: 3000,
    totalRecurringMonthly: 0,
    disposableIncome: 3000,
  })),
}));

let mockSupabase: { from: jest.Mock; rpc?: jest.Mock } | null = null;

jest.mock("@/utils/supabase", () => ({
  get supabase() {
    return mockSupabase;
  },
}));

const CACHE_PREFIX = "@cediwise_vault_deposits:";

function cacheKey(userId: string) {
  return `${CACHE_PREFIX}${userId}`;
}

function makeDeferred() {
  let resolve!: (v: {
    data: Record<string, unknown>[] | null;
    error: null | { message: string };
  }) => void;
  const promise = new Promise<{
    data: Record<string, unknown>[] | null;
    error: null | { message: string };
  }>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function buildVaultSupabaseMock(
  resolveWith: { data: Record<string, unknown>[] | null; error: null | { message: string } },
  deferred?: { promise: Promise<typeof resolveWith> },
) {
  const result = deferred ? deferred.promise : Promise.resolve(resolveWith);
  const order = jest.fn().mockReturnValue(result);
  const eq = jest.fn().mockReturnValue({ order });
  const select = jest.fn().mockReturnValue({ eq });
  const from = jest.fn().mockReturnValue({ select });
  return { from };
}

function buildDeferredVaultSupabaseMock() {
  const deferred = makeDeferred();
  let markStarted!: () => void;
  const queryStarted = new Promise<void>((resolve) => { markStarted = resolve; });
  const order = jest.fn().mockImplementation(() => {
    markStarted();
    return deferred.promise;
  });
  const eq = jest.fn().mockReturnValue({ order });
  const select = jest.fn().mockReturnValue({ eq });
  const from = jest.fn().mockReturnValue({ select });
  return { from, deferred, queryStarted };
}

async function saveQueue(userId: string, items: BudgetMutation[]) {
  await saveBudgetQueue({ version: 1, userId, items, updatedAt: new Date().toISOString() });
}

function cycleBase(overrides: Partial<BudgetCycle> & Pick<BudgetCycle, "id" | "startDate" | "endDate">): BudgetCycle {
  return {
    userId: "user-1",
    paydayDay: 1,
    needsPct: 0.5,
    wantsPct: 0.3,
    savingsPct: 0.2,
    rolloverFromPrevious: { needs: 0, wants: 0, savings: 0 },
    reallocationApplied: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function tx(
  partial: Partial<BudgetTransaction> & Pick<BudgetTransaction, "id" | "cycleId" | "amount">,
): BudgetTransaction {
  return {
    source: "manual",
    userId: partial.userId ?? "user-1",
    cycleId: partial.cycleId,
    bucket: partial.bucket ?? "needs",
    categoryId: partial.categoryId,
    amount: partial.amount,
    note: partial.note,
    occurredAt: partial.occurredAt ?? "2026-05-15T12:00:00.000Z",
    createdAt: partial.createdAt ?? "2026-05-15T12:00:00.000Z",
    debtId: partial.debtId,
    id: partial.id,
  };
}

function budgetStateWithCycles(
  cycles: BudgetCycle[],
  transactions: BudgetTransaction[],
): BudgetState {
  return {
    version: 1,
    userId: "user-1",
    prefs: { paydayDay: 1 },
    incomeSources: [],
    cycles,
    categories: [],
    transactions,
    updatedAt: "2026-06-01T00:00:00.000Z",
  };
}

afterEach(() => {
  jest.useRealTimers();
});

beforeEach(async () => {
  jest.useRealTimers();
  mockSupabase = null;
  mockEnqueueMutation.mockReset();
  mockEnqueueMutation.mockImplementation(async (_userId: string, mut: any) => ({
    ...mut,
    retryCount: 0,
  }));
  mockFlushUntil.mockClear();
  mockFlushUntil.mockResolvedValue({ ok: true });
  mockReadBudgetCycleTotals.mockReset();
  mockReadBudgetCycleTotals.mockImplementation(async (cycleIds: string[], revision: string) => ({
    revision,
    cycles: cycleIds.map((cycleId) => ({ cycleId, total: 500, exactTotal: "500", count: 1 })),
  }));
  mockReadBudgetRolloverIncomeRevision.mockReset().mockResolvedValue("0");
  await AsyncStorage.clear();
  useVaultStore.setState({
    userId: null,
    deposits: [],
    summary: null,
    isLoading: false,
    lastSyncedAt: null,
    lastError: null,
    logoutEpoch: 0,
  });
  useBudgetStore.setState({
    userId: null,
    state: null,
    queue: null,
    isLoading: false,
    isSyncing: false,
    lastSyncRunEndedAt: null,
    retryIn: null,
  });
  useRecurringExpensesStore.setState({
    userId: null,
    recurringExpenses: [],
    isLoading: false,
    error: null,
    budgetQueueFlushError: null,
  });
});

describe("vaultStore.initForUser(null)", () => {
  it("clears vault state and increments logoutEpoch", async () => {
    useVaultStore.setState({
      userId: "user-A",
      deposits: [
        {
          id: "d1",
          userId: "user-A",
          source: "initial",
          amount: 100,
          sourceCycleId: null,
          note: null,
          depositedAt: "2026-01-01T00:00:00.000Z",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      summary: computeVaultTotal([]),
      isLoading: false,
      lastSyncedAt: "2026-01-02T00:00:00.000Z",
      logoutEpoch: 2,
    });

    await useVaultStore.getState().initForUser(null);

    const s = useVaultStore.getState();
    expect(s.userId).toBeNull();
    expect(s.deposits).toEqual([]);
    expect(s.summary).toBeNull();
    expect(s.isLoading).toBe(false);
    expect(s.logoutEpoch).toBe(3);
  });
});

describe("vaultStore.initForUser — cache and remote", () => {
  it("prepares a new owner synchronously and advances epoch on each owner switch", () => {
    useVaultStore.setState({
      userId: "user-A",
      deposits: [{ id: "a-row", userId: "user-A", source: "initial", amount: 20, sourceCycleId: null, note: null, depositedAt: "2026-01-01T00:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z" }],
      summary: computeVaultTotal([]),
      isLoading: false,
      lastSyncedAt: "2026-02-01T00:00:00.000Z",
      logoutEpoch: 4,
    });

    useVaultStore.getState().prepareForUser("user-B");
    const bState = useVaultStore.getState();
    useVaultStore.getState().prepareForUser("user-A");
    const aState = useVaultStore.getState();

    expect(bState.userId).toBe("user-B");
    expect(bState.deposits).toEqual([]);
    expect(bState.isLoading).toBe(true);
    expect(aState.userId).toBe("user-A");
    expect(aState.logoutEpoch).toBeGreaterThan(bState.logoutEpoch);
    expect(aState.isLoading).toBe(true);
  });

  it("uses AsyncStorage cache when supabase is null", async () => {
    const cached = [
      {
        id: "d-cache",
        userId: "user-B",
        source: "initial" as const,
        amount: 250,
        sourceCycleId: null,
        note: null,
        depositedAt: "2026-03-01T00:00:00.000Z",
        createdAt: "2026-03-01T00:00:00.000Z",
      },
    ];
    await AsyncStorage.setItem(cacheKey("user-B"), JSON.stringify(cached));

    await useVaultStore.getState().initForUser("user-B");

    const s = useVaultStore.getState();
    expect(s.deposits).toHaveLength(1);
    expect(s.deposits[0].amount).toBe(250);
    expect(s.summary?.totalBalance).toBe(250);
    expect(s.isLoading).toBe(false);
  });

  it("prefers remote rows over cache when supabase returns data", async () => {
    await AsyncStorage.setItem(
      cacheKey("user-C"),
      JSON.stringify([
        {
          id: "old",
          userId: "user-C",
          source: "initial",
          amount: 1,
          sourceCycleId: null,
          note: null,
          depositedAt: "2026-01-01T00:00:00.000Z",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ]),
    );

    mockSupabase = buildVaultSupabaseMock({
      data: [
        {
          id: "remote-1",
          user_id: "user-C",
          source: "initial",
          amount: 999,
          source_cycle_id: null,
          note: null,
          deposited_at: "2026-02-01T00:00:00.000Z",
          created_at: "2026-02-01T00:00:00.000Z",
        },
      ],
      error: null,
    });

    await useVaultStore.getState().initForUser("user-C");

    expect(useVaultStore.getState().deposits[0].amount).toBe(999);
    expect(useVaultStore.getState().summary?.totalBalance).toBe(999);
  });

  it("treats an empty remote response as authoritative and keeps only pending inserts", async () => {
    const cached = [{ id: "stale", userId: "user-D", source: "initial", amount: 10, sourceCycleId: null, note: null, depositedAt: "2026-01-01T00:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z" }];
    await AsyncStorage.setItem(cacheKey("user-D"), JSON.stringify(cached));
    await saveQueue("user-D", [{ id: "q1", userId: "user-D", createdAt: "2026-02-01T00:00:00.000Z", retryCount: 0, kind: "insert_vault_deposit", payload: { id: "pending", user_id: "user-D", source: "initial", amount: 25, source_cycle_id: null, note: null, deposited_at: "2026-02-01T00:00:00.000Z", created_at: "2026-02-01T00:00:00.000Z" } }]);
    mockSupabase = buildVaultSupabaseMock({ data: [], error: null });

    await useVaultStore.getState().initForUser("user-D");

    expect(useVaultStore.getState().deposits.map((d) => d.id)).toEqual(["pending"]);
    expect(useVaultStore.getState().summary?.totalBalance).toBe(25);
  });

  it("applies pending updates to remote rows and deduplicates a remotely present insert", async () => {
    await AsyncStorage.setItem(cacheKey("user-E"), JSON.stringify([{ id: "stale", userId: "user-E", source: "initial", amount: 300, sourceCycleId: null, note: null, depositedAt: "2025-12-01T00:00:00.000Z", createdAt: "2025-12-01T00:00:00.000Z" }]));
    await saveQueue("user-E", [
      { id: "q1", userId: "user-E", createdAt: "2026-02-01T00:00:00.000Z", retryCount: 0, kind: "update_vault_deposit", payload: { id: "r1", user_id: "user-E", amount: 45, note: "updated" } },
      { id: "q2", userId: "user-E", createdAt: "2026-02-01T00:00:00.000Z", retryCount: 0, kind: "insert_vault_deposit", payload: { id: "r1", user_id: "user-E", source: "initial", amount: 5, source_cycle_id: null, note: null, deposited_at: "2026-02-01T00:00:00.000Z", created_at: "2026-02-01T00:00:00.000Z" } },
    ]);
    mockSupabase = buildVaultSupabaseMock({ data: [{ id: "r1", user_id: "user-E", source: "initial", amount: 10, source_cycle_id: null, note: null, deposited_at: "2026-01-01T00:00:00.000Z", created_at: "2026-01-01T00:00:00.000Z" }], error: null });

    await useVaultStore.getState().initForUser("user-E");

    expect(useVaultStore.getState().deposits).toHaveLength(1);
    expect(useVaultStore.getState().deposits[0]).toMatchObject({ id: "r1", amount: 45, note: "updated" });
    expect(useVaultStore.getState().summary?.totalBalance).toBe(45);
    expect(useVaultStore.getState().deposits.some((d) => d.id === "stale")).toBe(false);
  });

  it("replays multiple queued updates oldest-to-newest", async () => {
    await saveQueue("user-E2", [
      { id: "newest", userId: "user-E2", createdAt: "2026-02-02T00:00:00.000Z", retryCount: 0, kind: "update_vault_deposit", payload: { id: "r2", user_id: "user-E2", amount: 65, note: "newest" } },
      { id: "oldest", userId: "user-E2", createdAt: "2026-02-01T00:00:00.000Z", retryCount: 0, kind: "update_vault_deposit", payload: { id: "r2", user_id: "user-E2", amount: 40, note: "oldest" } },
    ]);
    mockSupabase = buildVaultSupabaseMock({ data: [{ id: "r2", user_id: "user-E2", source: "initial", amount: 10, source_cycle_id: null, note: null, deposited_at: "2026-01-01T00:00:00.000Z", created_at: "2026-01-01T00:00:00.000Z" }], error: null });

    await useVaultStore.getState().initForUser("user-E2");

    expect(useVaultStore.getState().deposits[0]).toMatchObject({ id: "r2", amount: 65, note: "newest" });
    expect(useVaultStore.getState().summary?.totalBalance).toBe(65);
  });

  it("keeps an empty successful startup at zero despite ended cycles", async () => {
    jest.useFakeTimers({ now: new Date("2026-06-15T12:00:00.000Z") });
    const ended = cycleBase({ id: "cycle-ended-empty", userId: "user-empty", startDate: "2026-05-01", endDate: "2026-05-31" });
    const active = cycleBase({ id: "cycle-active-empty", userId: "user-empty", startDate: "2026-06-01", endDate: "2026-06-30" });
    await AsyncStorage.setItem(cacheKey("user-empty"), JSON.stringify([{ id: "stale-rollover", userId: "user-empty", source: "cycle_rollover", amount: 200, sourceCycleId: ended.id, note: null, depositedAt: "2026-05-31T23:59:59.000Z", createdAt: "2026-05-31T23:59:59.000Z" }]));
    useBudgetStore.setState({ state: budgetStateWithCycles([active, ended], [tx({ id: "t-empty", cycleId: ended.id, amount: 500, userId: "user-empty" })]) });
    mockSupabase = buildVaultSupabaseMock({ data: [], error: null });

    await useVaultStore.getState().initForUser("user-empty");

    expect(useVaultStore.getState().deposits).toEqual([]);
    expect(useVaultStore.getState().summary?.totalBalance).toBe(0);
    expect(mockEnqueueMutation).not.toHaveBeenCalled();
  });

  it.each([
    ["null data", { data: null, error: null }],
    ["query error", { data: null, error: { message: "offline" } }],
  ])("retains cached deposits and sync time on %s", async (_label, response) => {
    const cached = [{ id: "cached", userId: "user-F", source: "initial", amount: 80, sourceCycleId: null, note: null, depositedAt: "2026-01-01T00:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z" }];
    await AsyncStorage.setItem(cacheKey("user-F"), JSON.stringify(cached));
    useVaultStore.setState({ userId: "user-F", lastSyncedAt: "2026-02-01T00:00:00.000Z" });
    mockSupabase = buildVaultSupabaseMock(response);

    await useVaultStore.getState().initForUser("user-F");

    expect(useVaultStore.getState().deposits.map((d) => d.id)).toEqual(["cached"]);
    expect(useVaultStore.getState().summary?.totalBalance).toBe(80);
    expect(useVaultStore.getState().lastSyncedAt).toBe("2026-02-01T00:00:00.000Z");
    expect(useVaultStore.getState().lastError).toBeTruthy();
  });
});

describe("vaultStore.addCycleRolloverDeposit", () => {
  it("inserts optimistically, enqueues sync, and ignores duplicate cycle", async () => {
    useVaultStore.setState({
      userId: "user-1",
      deposits: [],
      summary: computeVaultTotal([]),
      isLoading: false,
      lastSyncedAt: null,
      logoutEpoch: 0,
    });

    await useVaultStore.getState().addCycleRolloverDeposit({
      userId: "user-1",
      sourceCycleId: "cycle-x",
      amount: 150,
      expectedHistoryRevision: "7",
      expectedIncomeRevision: "2",
      disposableIncome: 200,
    });

    expect(useVaultStore.getState().deposits).toHaveLength(1);
    expect(useVaultStore.getState().summary?.totalFromRollovers).toBe(150);
    expect(mockEnqueueMutation).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({ kind: "insert_vault_deposit" }),
    );
    expect(mockFlushUntil).toHaveBeenCalled();

    mockEnqueueMutation.mockClear();
    await useVaultStore.getState().addCycleRolloverDeposit({
      userId: "user-1",
      sourceCycleId: "cycle-x",
      amount: 200,
      expectedHistoryRevision: "7",
      expectedIncomeRevision: "2",
      disposableIncome: 250,
    });
    expect(mockEnqueueMutation).not.toHaveBeenCalled();
    expect(useVaultStore.getState().deposits).toHaveLength(1);
  });

  it("ignores when store userId does not match", async () => {
    useVaultStore.setState({
      userId: "user-1",
      deposits: [],
      summary: computeVaultTotal([]),
      isLoading: false,
      lastSyncedAt: null,
      logoutEpoch: 0,
    });

    await useVaultStore.getState().addCycleRolloverDeposit({
      userId: "other",
      sourceCycleId: "c1",
      amount: 50,
      expectedHistoryRevision: "7",
      expectedIncomeRevision: "2",
      disposableIncome: 100,
    });

    expect(useVaultStore.getState().deposits).toHaveLength(0);
    expect(mockEnqueueMutation).not.toHaveBeenCalled();
  });
});

describe("vaultStore.setInitialBalance", () => {
  it("does not enqueue profile or deposit mutations while a prepared user is loading", async () => {
    useVaultStore.getState().prepareForUser("user-prepared");

    await useVaultStore.getState().setInitialBalance(900);

    expect(useVaultStore.getState().isLoading).toBe(true);
    expect(useVaultStore.getState().deposits).toEqual([]);
    expect(mockEnqueueMutation).not.toHaveBeenCalled();
  });

  it("creates initial deposit then updates same row on second save", async () => {
    useVaultStore.setState({
      userId: "user-1",
      deposits: [],
      summary: computeVaultTotal([]),
      isLoading: false,
      lastSyncedAt: null,
      logoutEpoch: 0,
    });

    await useVaultStore.getState().setInitialBalance(1000);
    expect(useVaultStore.getState().deposits.filter((d) => d.source === "initial")).toHaveLength(1);
    expect(useVaultStore.getState().summary?.initialBalance).toBe(1000);
    expect(mockEnqueueMutation).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({ kind: "upsert_profile" }),
    );
    expect(mockEnqueueMutation).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({ kind: "insert_vault_deposit" }),
    );

    const initialId = useVaultStore.getState().deposits.find((d) => d.source === "initial")!.id;
    mockEnqueueMutation.mockClear();

    await useVaultStore.getState().setInitialBalance(750);
    const after = useVaultStore.getState().deposits.find((d) => d.source === "initial");
    expect(after?.id).toBe(initialId);
    expect(after?.amount).toBe(750);
    expect(mockEnqueueMutation).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({ kind: "update_vault_deposit" }),
    );
  });
});

describe("vaultStore.moveKeptMoney", () => {
  const initial = { id: "init", userId: "user-1", source: "initial" as const, amount: 1000, depositedAt: "2026-10-01T00:00:00Z", createdAt: "2026-10-01T00:00:00Z" };
  const row = { id: "kept", user_id: "user-1", source: "cycle_rollover", amount: 400, source_cycle_id: "dec", note: "Kept for slow months", deposited_at: "2026-12-31T00:00:00Z", created_at: "2026-12-31T00:00:00Z" };
  const withReply = (data: unknown, error: unknown = null) => {
    const rpc = jest.fn().mockResolvedValue({ data, error });
    mockSupabase = { from: jest.fn(), rpc };
    useVaultStore.setState({ userId: "user-1", deposits: [initial], summary: computeVaultTotal([initial]), isLoading: false });
    return rpc;
  };

  it("counts the money once, however often it is moved, and leaves the starting balance alone", async () => {
    const rpc = withReply(row);
    await useVaultStore.getState().moveKeptMoney("dec", 400);
    await useVaultStore.getState().moveKeptMoney("dec", 400);
    expect(rpc).toHaveBeenCalledWith("move_kept_money", { p_source_cycle_id: "dec", p_amount: 400 });
    expect(useVaultStore.getState().summary).toMatchObject({ totalBalance: 1400, initialBalance: 1000 });
    expect(mockEnqueueMutation).not.toHaveBeenCalled();
  });

  it.each([
    ["the server refuses", null, { message: "the kept amount has changed" }],
    ["the reply is for another account", { ...row, user_id: "user-2" }, null],
    ["the reply is empty", null, null],
  ])("changes nothing when %s", async (_label, data, error) => {
    withReply(data, error);
    await expect(useVaultStore.getState().moveKeptMoney("dec", 400)).rejects.toBeTruthy();
    expect(useVaultStore.getState().deposits).toEqual([initial]);
  });
});

describe("vaultStore.setInitialBalance — flush failure", () => {
  it("throws and restores deposits when sync fails", async () => {
    mockFlushUntil.mockResolvedValue({ ok: false, error: "network down" });
    const initialRow = {
      id: "init-1",
      userId: "user-1",
      source: "initial" as const,
      amount: 100,
      sourceCycleId: null,
      note: null,
      depositedAt: "2026-01-01T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    useVaultStore.setState({
      userId: "user-1",
      deposits: [initialRow],
      summary: computeVaultTotal([initialRow]),
      isLoading: false,
      lastSyncedAt: null,
      logoutEpoch: 0,
    });

    await expect(useVaultStore.getState().setInitialBalance(500)).rejects.toThrow(
      "network down",
    );
    expect(useVaultStore.getState().deposits[0].amount).toBe(100);
  });
});

describe("vaultStore.addCycleRolloverDeposit — flush failure", () => {
  it("rolls back optimistic deposit when sync fails", async () => {
    mockFlushUntil.mockResolvedValue({ ok: false, error: "write failed" });
    useVaultStore.setState({
      userId: "user-1",
      deposits: [],
      summary: computeVaultTotal([]),
      isLoading: false,
      lastSyncedAt: null,
      logoutEpoch: 0,
    });

    await expect(useVaultStore.getState().addCycleRolloverDeposit({
      userId: "user-1",
      sourceCycleId: "cycle-z",
      amount: 42,
      expectedHistoryRevision: "7",
      expectedIncomeRevision: "2",
      disposableIncome: 100,
    })).rejects.toThrow("write failed");

    expect(useVaultStore.getState().deposits).toHaveLength(0);
    expect(mockEnqueueMutation).toHaveBeenCalled();
  });

  it("keeps an ambiguous rollover pending for idempotent retry", async () => {
    mockFlushUntil.mockResolvedValue({ ok: false, retryable: true, error: "network unavailable" });
    useVaultStore.setState({
      userId: "user-1",
      deposits: [],
      summary: computeVaultTotal([]),
      isLoading: false,
      lastSyncedAt: null,
      logoutEpoch: 0,
    });

    await expect(useVaultStore.getState().addCycleRolloverDeposit({
      userId: "user-1",
      sourceCycleId: "cycle-z",
      amount: 42,
      expectedHistoryRevision: "7",
      expectedIncomeRevision: "2",
      disposableIncome: 100,
    })).rejects.toThrow("network unavailable");

    expect(useVaultStore.getState().deposits).toHaveLength(1);
  });
});

describe("vaultStore.refreshFromRemote", () => {
  it("replaces local deposits when remote returns rows", async () => {
    useVaultStore.setState({
      userId: "user-1",
      deposits: [],
      summary: computeVaultTotal([]),
      isLoading: false,
      lastSyncedAt: null,
      logoutEpoch: 0,
    });

    mockSupabase = buildVaultSupabaseMock({
      data: [
        {
          id: "r1",
          user_id: "user-1",
          source: "cycle_rollover",
          amount: 88,
          source_cycle_id: "c1",
          note: null,
          deposited_at: "2026-04-10T00:00:00.000Z",
          created_at: "2026-04-10T00:00:00.000Z",
        },
      ],
      error: null,
    });

    await useVaultStore.getState().refreshFromRemote();
    expect(useVaultStore.getState().deposits).toHaveLength(1);
    expect(useVaultStore.getState().summary?.totalFromRollovers).toBe(88);
  });

  it("clears confirmed deposits on an empty successful response", async () => {
    useVaultStore.setState({ userId: "user-1", deposits: [{ id: "old", userId: "user-1", source: "initial", amount: 88, sourceCycleId: null, note: null, depositedAt: "2026-01-01T00:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z" }], summary: computeVaultTotal([]), isLoading: false, lastSyncedAt: null, logoutEpoch: 0 });
    mockSupabase = buildVaultSupabaseMock({ data: [], error: null });

    await useVaultStore.getState().refreshFromRemote();

    expect(useVaultStore.getState().deposits).toEqual([]);
    expect(useVaultStore.getState().summary?.totalBalance).toBe(0);
  });

  it("preserves current deposits and successful-sync timestamp on failure", async () => {
    const current = [{ id: "kept", userId: "user-1", source: "initial" as const, amount: 88, sourceCycleId: null, note: null, depositedAt: "2026-01-01T00:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z" }];
    useVaultStore.setState({ userId: "user-1", deposits: current, summary: computeVaultTotal(current), isLoading: false, lastSyncedAt: "2026-02-01T00:00:00.000Z", logoutEpoch: 0 });
    mockSupabase = buildVaultSupabaseMock({ data: null, error: { message: "offline" } });

    await useVaultStore.getState().refreshFromRemote();

    expect(useVaultStore.getState().deposits).toEqual(current);
    expect(useVaultStore.getState().lastSyncedAt).toBe("2026-02-01T00:00:00.000Z");
    expect(useVaultStore.getState().lastError).toBe("offline");
  });

  it("does not apply a stale refresh after switching accounts", async () => {
    const remote = buildDeferredVaultSupabaseMock();
    mockSupabase = remote;
    useVaultStore.setState({ userId: "user-A", deposits: [], summary: computeVaultTotal([]), isLoading: false, lastSyncedAt: null, logoutEpoch: 0 });
    await AsyncStorage.setItem(cacheKey("user-A"), JSON.stringify([{ id: "a-cache", userId: "user-A", source: "initial", amount: 4, sourceCycleId: null, note: null, depositedAt: "2026-01-01T00:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z" }]));
    const refresh = useVaultStore.getState().refreshFromRemote();
    await remote.queryStarted;
    useVaultStore.setState({ userId: "user-B", deposits: [], summary: computeVaultTotal([]), lastSyncedAt: null, logoutEpoch: 0 });
    remote.deferred.resolve({ data: [{ id: "A-only", user_id: "user-A", source: "initial", amount: 999, source_cycle_id: null, note: null, deposited_at: "2026-01-01T00:00:00.000Z", created_at: "2026-01-01T00:00:00.000Z" }], error: null });

    await refresh;

    expect(useVaultStore.getState().userId).toBe("user-B");
    expect(useVaultStore.getState().deposits).toEqual([]);
    expect(JSON.parse((await AsyncStorage.getItem(cacheKey("user-A"))) ?? "[]").map((d: { id: string }) => d.id)).toEqual(["a-cache"]);
  });

  it("does not apply a stale refresh after logout", async () => {
    const remote = buildDeferredVaultSupabaseMock();
    mockSupabase = remote;
    useVaultStore.setState({ userId: "user-A", deposits: [], summary: computeVaultTotal([]), isLoading: false, lastSyncedAt: null, logoutEpoch: 0 });
    const refresh = useVaultStore.getState().refreshFromRemote();
    await remote.queryStarted;
    useVaultStore.getState().resetForLogout();
    remote.deferred.resolve({ data: [{ id: "A-only", user_id: "user-A", source: "initial", amount: 999, source_cycle_id: null, note: null, deposited_at: "2026-01-01T00:00:00.000Z", created_at: "2026-01-01T00:00:00.000Z" }], error: null });

    await refresh;

    expect(useVaultStore.getState().userId).toBeNull();
    expect(useVaultStore.getState().deposits).toEqual([]);
  });

  it("shared logout reset invalidates an in-flight fetch before the vault cache is cleared", async () => {
    const { resetStoresOnLogout } = await import("@/utils/resetStoresOnLogout");
    const remote = buildDeferredVaultSupabaseMock();
    mockSupabase = remote;
    const cached: VaultDeposit[] = [{ id: "cached-before-logout", userId: "user-logout", source: "initial", amount: 30, sourceCycleId: null, note: null, depositedAt: "2026-01-01T00:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z" }];
    useVaultStore.setState({ userId: "user-logout", deposits: cached, summary: computeVaultTotal(cached), isLoading: false, lastSyncedAt: null, logoutEpoch: 0 });
    await AsyncStorage.setItem(cacheKey("user-logout"), JSON.stringify(cached));
    const refresh = useVaultStore.getState().refreshFromRemote();
    await remote.queryStarted;

    await resetStoresOnLogout();
    await AsyncStorage.removeItem(cacheKey("user-logout"));
    remote.deferred.resolve({ data: [{ id: "late", user_id: "user-logout", source: "initial", amount: 999, source_cycle_id: null, note: null, deposited_at: "2026-02-01T00:00:00.000Z", created_at: "2026-02-01T00:00:00.000Z" }], error: null });
    await refresh;

    expect(useVaultStore.getState().userId).toBeNull();
    expect(useVaultStore.getState().deposits).toEqual([]);
    expect(await AsyncStorage.getItem(cacheKey("user-logout"))).toBeNull();
  });
});

describe("vaultStore logout race", () => {
  it("does not apply startup results after a direct account switch", async () => {
    const remote = buildDeferredVaultSupabaseMock();
    mockSupabase = remote;
    await AsyncStorage.setItem(cacheKey("user-A"), JSON.stringify([{ id: "a-cache", userId: "user-A", source: "initial", amount: 4, sourceCycleId: null, note: null, depositedAt: "2026-01-01T00:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z" }]));
    const init = useVaultStore.getState().initForUser("user-A");
    await remote.queryStarted;
    useVaultStore.setState({ userId: "user-B", deposits: [], summary: computeVaultTotal([]), isLoading: true, lastSyncedAt: null, logoutEpoch: 0 });
    remote.deferred.resolve({ data: [{ id: "A-only", user_id: "user-A", source: "initial", amount: 999, source_cycle_id: null, note: null, deposited_at: "2026-01-01T00:00:00.000Z", created_at: "2026-01-01T00:00:00.000Z" }], error: null });

    await init;

    expect(useVaultStore.getState().userId).toBe("user-B");
    expect(useVaultStore.getState().deposits).toEqual([]);
    expect(JSON.parse((await AsyncStorage.getItem(cacheKey("user-A"))) ?? "[]").map((d: { id: string }) => d.id)).toEqual(["a-cache"]);
  });

  it("does not apply remote init after resetForLogout bumped epoch", async () => {
    const remote = buildDeferredVaultSupabaseMock();
    mockSupabase = remote;
    await AsyncStorage.setItem(cacheKey("user-1"), JSON.stringify([{ id: "user-cache", userId: "user-1", source: "initial", amount: 5, sourceCycleId: null, note: null, depositedAt: "2026-01-01T00:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z" }]));

    jest.useFakeTimers({ now: new Date("2026-06-15T12:00:00.000Z") });

    const active = cycleBase({
      id: "cycle-active",
      startDate: "2026-06-01",
      endDate: "2026-06-30",
    });
    const ended = cycleBase({
      id: "cycle-ended",
      startDate: "2026-05-01",
      endDate: "2026-05-31",
    });
    useBudgetStore.setState({
      state: budgetStateWithCycles(
        [active, ended],
        [tx({ id: "t1", cycleId: "cycle-ended", amount: 500 })],
      ),
    });

    const p = useVaultStore.getState().initForUser("user-1");
    await remote.queryStarted;
    useVaultStore.getState().resetForLogout();
    remote.deferred.resolve({
      data: [
        {
          id: "stale",
          user_id: "user-1",
          source: "initial",
          amount: 99999,
          source_cycle_id: null,
          note: null,
          deposited_at: "2026-01-01T00:00:00.000Z",
          created_at: "2026-01-01T00:00:00.000Z",
        },
      ],
      error: null,
    });
    await p;

    const s = useVaultStore.getState();
    expect(s.userId).toBeNull();
    expect(s.deposits).toEqual([]);
    expect(JSON.parse((await AsyncStorage.getItem(cacheKey("user-1"))) ?? "[]").map((d: { id: string }) => d.id)).toEqual(["user-cache"]);
  });
});

describe("vaultStore backfill idempotency", () => {
  it("second init does not enqueue duplicate rollover for same ended cycle", async () => {
    jest.useFakeTimers({ now: new Date("2026-06-15T12:00:00.000Z") });
    mockSupabase = buildVaultSupabaseMock({ data: [{ id: "existing", user_id: "user-1", source: "initial", amount: 1, source_cycle_id: null, note: null, deposited_at: "2026-01-01T00:00:00.000Z", created_at: "2026-01-01T00:00:00.000Z" }], error: null });

    const active = cycleBase({
      id: "00000000-0000-4000-8000-000000000001",
      startDate: "2026-06-01",
      endDate: "2026-06-30",
    });
    const ended = cycleBase({
      id: "00000000-0000-4000-8000-000000000002",
      startDate: "2026-05-01",
      endDate: "2026-05-31",
    });
    useBudgetStore.setState({
      state: budgetStateWithCycles(
        [active, ended],
        [tx({ id: "t1", cycleId: ended.id, amount: 500 })],
      ),
      userId: "user-1",
      queue: { version: 1, userId: "user-1", items: [], updatedAt: "2026-06-01T00:00:00.000Z" },
    });
    useBudgetStore.getState().state!.historyCoverage = {
      revision: "7", windowStart: "2026-03-01", windowEnd: "2026-06-15", state: "complete",
    };

    await useVaultStore.getState().initForUser("user-1");
    const insertCalls = mockEnqueueMutation.mock.calls.filter(
      (c) => (c[1] as { kind: string }).kind === "insert_vault_deposit",
    );
    expect(insertCalls.length).toBeGreaterThanOrEqual(1);
    const rolloverInserts = insertCalls.filter(
      (c) =>
        (c[1] as { payload: { source?: string } }).payload?.source === "cycle_rollover",
    );
    expect(rolloverInserts.length).toBe(1);
    expect(mockReadBudgetCycleTotals).toHaveBeenCalledWith([ended.id], "7");

    const insertedPayload = (rolloverInserts[0][1] as { payload: Record<string, unknown> }).payload;
    mockSupabase = buildVaultSupabaseMock({ data: [{
      id: insertedPayload.id,
      user_id: insertedPayload.user_id,
      source: insertedPayload.source,
      amount: insertedPayload.amount,
      source_cycle_id: insertedPayload.source_cycle_id,
      note: insertedPayload.note,
      deposited_at: insertedPayload.deposited_at,
      created_at: insertedPayload.created_at,
    }], error: null });

    mockEnqueueMutation.mockClear();
    await useVaultStore.getState().initForUser("user-1");
    const after = mockEnqueueMutation.mock.calls.filter(
      (c) => (c[1] as { kind: string }).kind === "insert_vault_deposit",
    );
    expect(after.length).toBe(0);
  });

  it.each([
    ["the person switched automatic saving off", "recommend_only", 1],
    ["nothing was logged in the cycle", "auto_apply_safe_rules", 0],
  ] as const)("adds nothing to Savings when %s", async (_why, mode, count) => {
    jest.useFakeTimers({ now: new Date("2026-06-15T12:00:00.000Z") });
    mockSupabase = buildVaultSupabaseMock({ data: [], error: null });
    mockReadBudgetCycleTotals.mockImplementation(async (ids: string[], revision: string) => ({
      revision, cycles: ids.map((cycleId) => ({ cycleId, total: count * 500, exactTotal: String(count * 500), count })),
    }));
    const active = cycleBase({ id: "00000000-0000-4000-8000-000000000001", startDate: "2026-06-01", endDate: "2026-06-30" });
    const ended = cycleBase({ id: "00000000-0000-4000-8000-000000000002", startDate: "2026-05-01", endDate: "2026-05-31" });
    const state = budgetStateWithCycles([active, ended], []);
    state.prefs = { ...state.prefs, budgetEngineMode: mode };
    state.historyCoverage = { revision: "7", windowStart: "2026-03-01", windowEnd: "2026-06-15", state: "complete" };
    useBudgetStore.setState({ userId: "user-1", state, queue: { version: 1, userId: "user-1", items: [], updatedAt: "" } });

    await useVaultStore.getState().initForUser("user-1");

    expect(mockEnqueueMutation).not.toHaveBeenCalled();
    expect(useVaultStore.getState().deposits).toEqual([]);
  });

  it("does not save an undone cycle again", async () => {
    jest.useFakeTimers({ now: new Date("2026-06-15T12:00:00.000Z") });
    const active = cycleBase({ id: "00000000-0000-4000-8000-000000000001", startDate: "2026-06-01", endDate: "2026-06-30" });
    const ended = cycleBase({ id: "00000000-0000-4000-8000-000000000002", startDate: "2026-05-01", endDate: "2026-05-31" });
    // Undo keeps the row at zero.
    mockSupabase = buildVaultSupabaseMock({ data: [{ id: "undone", user_id: "user-1", source: "cycle_rollover", amount: 0, source_cycle_id: ended.id, note: null, deposited_at: "2026-06-01T00:00:00.000Z", created_at: "2026-06-01T00:00:00.000Z" }], error: null });
    const state = budgetStateWithCycles([active, ended], [tx({ id: "t1", cycleId: ended.id, amount: 500 })]);
    state.historyCoverage = { revision: "7", windowStart: "2026-03-01", windowEnd: "2026-06-15", state: "complete" };
    useBudgetStore.setState({ userId: "user-1", state, queue: { version: 1, userId: "user-1", items: [], updatedAt: "" } });

    await useVaultStore.getState().initForUser("user-1");

    expect(mockEnqueueMutation).not.toHaveBeenCalled();
    expect(useVaultStore.getState().summary?.totalBalance ?? 0).toBe(0);
  });

  it("does not backfill without a revision-bound exact aggregate", async () => {
    jest.useFakeTimers({ now: new Date("2026-06-15T12:00:00.000Z") });
    mockSupabase = buildVaultSupabaseMock({ data: [], error: null });
    const active = cycleBase({ id: "00000000-0000-4000-8000-000000000001", startDate: "2026-06-01", endDate: "2026-06-30" });
    const ended = cycleBase({ id: "00000000-0000-4000-8000-000000000002", startDate: "2026-05-01", endDate: "2026-05-31" });
    const state = budgetStateWithCycles([active, ended], [tx({ id: "t1", cycleId: ended.id, amount: 1 })]);
    state.historyCoverage = { windowStart: "2026-03-01", windowEnd: "2026-06-15", state: "unverified" };
    useBudgetStore.setState({ userId: "user-1", state, queue: { version: 1, userId: "user-1", items: [], updatedAt: "" } });

    await useVaultStore.getState().initForUser("user-1");

    expect(mockReadBudgetCycleTotals).not.toHaveBeenCalled();
    expect(mockEnqueueMutation.mock.calls.filter((call) => (call[1] as { kind: string }).kind === "insert_vault_deposit")).toHaveLength(0);
  });

  it("does not backfill while transaction mutations are pending", async () => {
    jest.useFakeTimers({ now: new Date("2026-06-15T12:00:00.000Z") });
    mockSupabase = buildVaultSupabaseMock({ data: [], error: null });
    const active = cycleBase({ id: "00000000-0000-4000-8000-000000000001", startDate: "2026-06-01", endDate: "2026-06-30" });
    const ended = cycleBase({ id: "00000000-0000-4000-8000-000000000002", startDate: "2026-05-01", endDate: "2026-05-31" });
    const state = budgetStateWithCycles([active, ended], []);
    state.historyCoverage = { revision: "7", windowStart: "2026-03-01", windowEnd: "2026-06-15", state: "complete" };
    useBudgetStore.setState({
      userId: "user-1", state,
      queue: { version: 1, userId: "user-1", items: [{ id: "pending", userId: "user-1", kind: "insert_transaction", payload: {}, createdAt: "now", retryCount: 0 }], updatedAt: "" },
    });

    await useVaultStore.getState().initForUser("user-1");

    expect(mockReadBudgetCycleTotals).not.toHaveBeenCalled();
    expect(mockEnqueueMutation.mock.calls.filter((call) => (call[1] as { kind: string }).kind === "insert_vault_deposit")).toHaveLength(0);
  });
});
