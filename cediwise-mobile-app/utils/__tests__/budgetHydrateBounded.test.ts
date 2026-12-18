jest.mock("../connectivity", () => ({ isOnline: jest.fn(async () => true) }));
jest.mock("../supabase", () => ({
  supabase: {
    from: jest.fn((table: string) => {
      const query: any = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: { id: "user-A", payday_day: 1, interests: [] }, error: null }),
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve({ data: table === "income_sources" ? [] : null, error: null }).then(resolve),
      };
      return query;
    }),
  },
}));
jest.mock("../budgetHistoryApi", () => ({
  readBudgetHistorySetup: jest.fn(async () => ({ revision: "7", cycles: [], categories: [] })),
  readBudgetHistoryPage: jest.fn(),
  readBudgetHistoryRevision: jest.fn(async (revision: string) => revision),
  resolveBudgetHistoryWindow: jest.fn(() => ({
    windowStart: "2026-01-01T00:00:00.000Z",
    windowEnd: "2026-04-01T00:00:00.000Z",
    cycleIds: [],
  })),
}));
jest.mock("../budgetStorage", () => ({
  loadBudgetHydrationSnapshot: jest.fn(),
  loadBudgetState: jest.fn(),
  enqueueMutation: jest.fn(async () => undefined),
}));
jest.mock("../budgetHistoryCache", () => ({
  initializeBudgetHistoryFirstPage: jest.fn(async () => undefined),
  resumeHistoryStage: jest.fn(async () => undefined),
  readAndCommitHistoryPage: jest.fn(async () => undefined),
  replaceConfirmedWindow: jest.fn(async () => undefined),
  suspendStagedBudgetProjection: jest.fn(async () => undefined),
}));
jest.mock("../budgetHydrateSession", () => ({
  beginBudgetHydrationSession: jest.fn(() => 1),
  isBudgetHydrationSessionActive: jest.fn(() => false),
}));

import { hydrateBudgetStateFromRemote } from "../budgetHydrate";
import { isOnline } from "../connectivity";
import { readBudgetHistoryPage, readBudgetHistorySetup } from "../budgetHistoryApi";
import { initializeBudgetHistoryFirstPage } from "../budgetHistoryCache";
import { loadBudgetHydrationSnapshot } from "../budgetStorage";
import { isBudgetHydrationSessionActive } from "../budgetHydrateSession";
import { suspendStagedBudgetProjection } from "../budgetHistoryCache";

const snapshot = {
  state: {
    version: 1 as const,
    userId: "user-A",
    persistenceRevision: 3,
    prefs: { budgetEngineMode: "manual_off" as const },
    incomeSources: [],
    cycles: [],
    categories: [],
    transactions: [],
    updatedAt: "2026-01-01T00:00:00.000Z",
    historyStage: null,
  },
  queue: { version: 1 as const, userId: "user-A", items: [], updatedAt: "2026-01-01T00:00:00.000Z" },
};

function page(hasMore: boolean) {
  return {
    revision: "7",
    rows: [],
    nextCursor: hasMore ? { value: "2026-02-01T00:00:00.000Z", id: "22222222-2222-4222-8222-222222222222" } : null,
    hasMore,
    request: {
      expectedRevision: "7", cursor: null, search: null, bucket: null, cycleId: null,
      windowStart: "2026-01-01T00:00:00.000Z", windowEnd: "2026-04-01T00:00:00.000Z",
      monthStart: null, monthEnd: null, timeZone: "UTC",
    },
  };
}

describe("bounded budget startup hydration", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (loadBudgetHydrationSnapshot as jest.Mock).mockResolvedValue(snapshot);
    (readBudgetHistorySetup as jest.Mock).mockResolvedValue({ revision: "7", cycles: [], categories: [] });
    (readBudgetHistoryPage as jest.Mock).mockResolvedValue(page(false));
    (isBudgetHydrationSessionActive as jest.Mock).mockReturnValue(true);
    (jest.requireMock("../budgetStorage").loadBudgetState as jest.Mock).mockResolvedValue({
      ...snapshot.state,
      historyStage: { generation: 1, revision: "7", windowStart: "2026-01-01T00:00:00.000Z", windowEnd: "2026-04-01T00:00:00.000Z", cycleIds: [], rows: [], cursor: null, hasMore: false },
    });
  });

  it("coalesces concurrent same-account startup hydration requests", async () => {
    const first = hydrateBudgetStateFromRemote("user-A");
    const second = hydrateBudgetStateFromRemote("user-A");
    expect(second).toBe(first);
    await expect(Promise.all([first, second])).resolves.toEqual([
      { ok: true, hydrated: true },
      { ok: true, hydrated: true },
    ]);
    expect(jest.requireMock("../budgetHydrateSession").beginBudgetHydrationSession).toHaveBeenCalledTimes(1);
    expect(suspendStagedBudgetProjection).toHaveBeenCalledTimes(1);
    expect(readBudgetHistoryPage).toHaveBeenCalledTimes(1);
  });

  it("publishes a first page before waiting for the background fill", async () => {
    let unblock!: () => void;
    const pendingFill = new Promise<void>((resolve) => { unblock = resolve; });
    const cache = jest.requireMock("../budgetHistoryCache");
    cache.readAndCommitHistoryPage.mockReturnValue(pendingFill);
    (readBudgetHistoryPage as jest.Mock).mockResolvedValue(page(true));
    (jest.requireMock("../budgetStorage").loadBudgetState as jest.Mock).mockResolvedValue({
      ...snapshot.state,
      historyStage: { generation: 1, revision: "7", windowStart: "2026-01-01T00:00:00.000Z", windowEnd: "2026-04-01T00:00:00.000Z", cycleIds: [], rows: [], cursor: null, hasMore: true },
    });

    await expect(hydrateBudgetStateFromRemote("user-A")).resolves.toMatchObject({ ok: true, hydrated: true });
    expect(initializeBudgetHistoryFirstPage).toHaveBeenCalledWith(
      "user-A", 1, expect.objectContaining({ userId: "user-A", prefs: expect.objectContaining({ budgetEngineMode: "manual_off" }) }),
      snapshot.queue, expect.any(Object), "7", expect.any(Object), expect.objectContaining({ hasMore: true }), "replace",
    );
    (isBudgetHydrationSessionActive as jest.Mock).mockReturnValue(false);
    unblock();
  });

  it("restarts setup after a first-page revision mismatch", async () => {
    (readBudgetHistorySetup as jest.Mock)
      .mockResolvedValueOnce({ revision: "6", cycles: [], categories: [] })
      .mockResolvedValueOnce({ revision: "7", cycles: [], categories: [] });
    (readBudgetHistoryPage as jest.Mock)
      .mockRejectedValueOnce({ code: "40001", message: "revision changed" })
      .mockResolvedValueOnce(page(false));

    await expect(hydrateBudgetStateFromRemote("user-A")).resolves.toMatchObject({ ok: true, hydrated: true });
    expect(readBudgetHistorySetup).toHaveBeenCalledTimes(2);
    expect(readBudgetHistoryPage).toHaveBeenCalledTimes(2);
  });

  it("does not persist a late first page after its hydration session is invalidated", async () => {
    let markStarted!: () => void;
    let resolvePage!: (result: ReturnType<typeof page>) => void;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    (readBudgetHistoryPage as jest.Mock).mockImplementation(() => {
      markStarted();
      return new Promise((resolve) => { resolvePage = resolve; });
    });
    const hydration = hydrateBudgetStateFromRemote("user-A");
    await started;
    (isBudgetHydrationSessionActive as jest.Mock).mockReturnValue(false);
    resolvePage(page(false));

    await expect(hydration).resolves.toMatchObject({ ok: true, hydrated: false });
    expect(initializeBudgetHistoryFirstPage).not.toHaveBeenCalled();
  });

  it("does not publish partial status after a newer hydration supersedes its cache commit", async () => {
    let markStarted!: () => void;
    let resolveCommit!: () => void;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    const pendingCommit = new Promise<void>((resolve) => { resolveCommit = resolve; });
    (initializeBudgetHistoryFirstPage as jest.Mock).mockImplementationOnce(() => {
      markStarted();
      return pendingCommit;
    });
    const onStatus = jest.fn();
    const hydration = hydrateBudgetStateFromRemote("user-A", { onStatus });
    await started;
    (isBudgetHydrationSessionActive as jest.Mock).mockReturnValue(false);
    resolveCommit();

    await expect(hydration).resolves.toMatchObject({ ok: true, hydrated: false });
    expect(onStatus).not.toHaveBeenCalledWith("partial", null);
  });

  it("suspends an older projection before an offline retry supersedes its page fill", async () => {
    let currentGeneration = 0;
    (jest.requireMock("../budgetHydrateSession").beginBudgetHydrationSession as jest.Mock)
      .mockImplementation(() => ++currentGeneration);
    (isBudgetHydrationSessionActive as jest.Mock).mockImplementation((userId: string, generation: number) => generation === currentGeneration);
    (isOnline as jest.Mock).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    (readBudgetHistoryPage as jest.Mock).mockResolvedValue(page(true));

    let markFillStarted!: () => void;
    let resolveFill!: () => void;
    const fillStarted = new Promise<void>((resolve) => { markFillStarted = resolve; });
    const pendingFill = new Promise<void>((resolve) => { resolveFill = resolve; });
    (jest.requireMock("../budgetHistoryCache").readAndCommitHistoryPage as jest.Mock).mockImplementationOnce(() => {
      markFillStarted();
      return pendingFill;
    });
    (jest.requireMock("../budgetStorage").loadBudgetState as jest.Mock).mockResolvedValue({
      ...snapshot.state,
      historyStage: { generation: 1, revision: "7", windowStart: "2026-01-01T00:00:00.000Z", windowEnd: "2026-04-01T00:00:00.000Z", cycleIds: [], rows: [], cursor: null, hasMore: true },
    });

    const first = await hydrateBudgetStateFromRemote("user-A");
    expect(first).toMatchObject({ ok: true, hydrated: true });
    await fillStarted;
    const retry = await hydrateBudgetStateFromRemote("user-A");
    expect(retry).toMatchObject({ ok: true, hydrated: false, reason: "offline" });
    expect(suspendStagedBudgetProjection).toHaveBeenCalledTimes(2);
    resolveFill();
    await Promise.resolve();

    (jest.requireMock("../budgetHydrateSession").beginBudgetHydrationSession as jest.Mock).mockReset().mockReturnValue(1);
    (isBudgetHydrationSessionActive as jest.Mock).mockReset().mockReturnValue(true);
    (isOnline as jest.Mock).mockReset().mockResolvedValue(true);
  });

  it("rejects setup rows returned for a different signed-in account", async () => {
    (readBudgetHistorySetup as jest.Mock).mockResolvedValue({
      revision: "7",
      cycles: [{ id: "cycle-B", user_id: "user-B" }],
      categories: [],
    });

    await expect(hydrateBudgetStateFromRemote("user-A")).resolves.toMatchObject({
      ok: false,
      error: "Budget history setup belongs to another account",
    });
    expect(initializeBudgetHistoryFirstPage).not.toHaveBeenCalled();
  });

  it("captures the local snapshot after suspending a staged projection", async () => {
    const afterRollback = {
      ...snapshot,
      state: { ...snapshot.state, persistenceRevision: 4, prefs: { budgetEngineMode: "recommend_only" as const } },
    };
    (suspendStagedBudgetProjection as jest.Mock).mockImplementationOnce(async () => {
      (loadBudgetHydrationSnapshot as jest.Mock).mockResolvedValueOnce(afterRollback);
    });

    await expect(hydrateBudgetStateFromRemote("user-A")).resolves.toMatchObject({ ok: true, hydrated: true });

    expect((initializeBudgetHistoryFirstPage as jest.Mock).mock.calls[0][2].persistenceRevision).toBe(4);
    expect((initializeBudgetHistoryFirstPage as jest.Mock).mock.calls[0][2].prefs.budgetEngineMode).toBe("recommend_only");
  });
});
