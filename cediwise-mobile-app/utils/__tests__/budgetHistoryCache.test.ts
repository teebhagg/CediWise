const storage = new Map<string, string>();
const asyncStorage = require("@react-native-async-storage/async-storage").default;

jest.mock("react-native", () => ({ DeviceEventEmitter: { emit: jest.fn() } }));
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => storage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { storage.set(key, value); }),
    removeItem: jest.fn(async (key: string) => { storage.delete(key); }),
    multiRemove: jest.fn(async (keys: string[]) => { keys.forEach((key) => storage.delete(key)); }),
  },
}));
jest.mock("../supabase", () => ({ supabase: { rpc: jest.fn() } }));

import { supabase } from "../supabase";
import { commitBudgetMutations, createEmptyBudgetState, enqueueMutation, finalizeBudgetMutationProjection, loadBudgetHydrationSnapshot, loadBudgetQueue, loadBudgetState, loadBudgetStateAndQueue, removeQueuedMutation, replayBudgetMutationIntents, saveBudgetState } from "../budgetStorage";
import {
  beginHistoryStage,
  commitHistoryStage,
  initializeBudgetHistoryFirstPage,
  readAndCommitHistoryPage,
  replaceConfirmedWindow,
  resumeHistoryStage,
  suspendHistoryStage,
  suspendStagedBudgetProjection,
} from "../budgetHistoryCache";
import { activateBudgetHistoryGeneration, invalidateBudgetHistoryGeneration } from "../budgetHistoryGeneration";
import { withBudgetHistoryOperationLock } from "../budgetHistoryOperationLock";
import type { BudgetCategory, BudgetCycle, BudgetState } from "../../types/budget";

const rpc = supabase!.rpc as jest.Mock;
const USER = "11111111-1111-4111-8111-111111111111";
const CYCLE = "22222222-2222-4222-8222-222222222222";
const WINDOW = { windowStart: "2026-03-01T00:00:00.000Z", windowEnd: "2026-05-30T00:00:00.000Z", cycleIds: [CYCLE] };
const request = (cursor: { value: string; id: string } | null = null) => ({
  expectedRevision: "7", cursor, search: null, bucket: null, cycleId: CYCLE,
  windowStart: WINDOW.windowStart, windowEnd: WINDOW.windowEnd, monthStart: null, monthEnd: null, timeZone: "UTC",
});

function transaction(id: string, occurredAt: string, cycleId = CYCLE, categoryId: string | null = null) {
  return { id, userId: USER, cycleId, bucket: "needs" as const, categoryId, amount: 5, occurredAt, source: "manual" as const, debtId: null, createdAt: occurredAt };
}

describe("revision-bound budget history cache", () => {
  beforeEach(() => { storage.clear(); rpc.mockReset(); invalidateBudgetHistoryGeneration(); });

  it("loads pre-coverage JSON as unverified without changing its transactions", async () => {
    const original = createEmptyBudgetState(USER);
    original.transactions = [transaction("legacy", "2026-04-01T12:00:00.000Z")];
    const { historyCoverage: _coverage, historyStage: _stage, historyConfirmedIds: _ids, ...legacy } = original;
    storage.set(`@cediwise_budget_state:${USER}`, JSON.stringify(legacy));
    const loaded = await loadBudgetState(USER);
    expect(loaded.transactions).toEqual(original.transactions);
    expect(loaded.historyCoverage).toEqual({ windowStart: "", windowEnd: "", state: "unverified" });
  });

  it("restores an interrupted partial scan before cold-start state is returned while preserving its cursor", async () => {
    const confirmed = createEmptyBudgetState(USER);
    const oldRow = transaction("confirmed-row", "2026-04-01T12:00:00.000Z");
    confirmed.transactions = [oldRow];
    const stagedRow = transaction("staged-row", "2026-04-02T12:00:00.000Z");
    const partial = {
      ...confirmed,
      transactions: [oldRow, stagedRow],
      historyCoverage: { revision: "7", windowStart: WINDOW.windowStart, windowEnd: WINDOW.windowEnd, state: "partial" as const },
      historyStage: {
        generation: 40, revision: "7", windowStart: WINDOW.windowStart, windowEnd: WINDOW.windowEnd,
        cycleIds: [CYCLE], rows: [stagedRow], projectedRows: [stagedRow], previousRows: [], insertedIds: [stagedRow.id],
        previousSetup: { prefs: confirmed.prefs, incomeSources: [], cycles: [], categories: [] },
        remoteSetup: { prefs: confirmed.prefs, incomeSources: [], cycles: [], categories: [] },
        cursor: { value: stagedRow.occurredAt, id: stagedRow.id }, hasMore: true,
      },
    };
    storage.set(`@cediwise_budget_state:${USER}`, JSON.stringify(partial));

    const recovered = await loadBudgetStateAndQueue(USER);
    expect(recovered.state.transactions).toEqual([oldRow]);
    expect(recovered.state.historyStage?.cursor).toEqual({ value: stagedRow.occurredAt, id: stagedRow.id });
    expect(recovered.state.historyCoverage?.state).toBe("partial");
    expect(recovered.queue.items).toEqual([]);
  });

  it("replays a durable transaction intent after the process stops before local projection", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    let stateWrites = 0;
    asyncStorage.setItem.mockImplementation(async (key: string, value: string) => {
      if (key === `@cediwise_budget_state:${USER}` && ++stateWrites === 2) {
        throw new Error("simulated state write interruption");
      }
      storage.set(key, value);
    });
    const occurredAt = "2026-04-04T12:00:00.000Z";
    const transactionId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const accepted = await commitBudgetMutations(USER, [{
      id: "queue-id", userId: USER, createdAt: occurredAt, kind: "insert_transaction",
      payload: {
        intent_uuid: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", id: transactionId, user_id: USER,
        cycle_id: CYCLE, bucket: "needs", category_id: null, amount: 42, occurred_at: occurredAt,
        source: "manual", debt_id: null, note: null, created_at: occurredAt,
      },
    }]);
    expect(accepted).toHaveLength(1);
    asyncStorage.setItem.mockImplementation(async (key: string, value: string) => { storage.set(key, value); });

    const recovered = await loadBudgetStateAndQueue(USER);
    expect(recovered.state.transactions).toContainEqual(expect.objectContaining({ id: transactionId, amount: 42 }));
    expect(recovered.queue.items).toEqual([expect.objectContaining({
      id: "queue-id", payload: expect.objectContaining({ intent_uuid: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }),
    })]);
  });

  it("replays transaction and category intents idempotently on repeated startup loads", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    const occurredAt = "2026-04-04T12:00:00.000Z";
    const transactionId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const categoryId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    await commitBudgetMutations(USER, [
      {
        id: "tx-queue", userId: USER, createdAt: occurredAt, kind: "insert_transaction",
        payload: { intent_uuid: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", id: transactionId, user_id: USER, cycle_id: CYCLE, bucket: "needs", category_id: categoryId, amount: 42, occurred_at: occurredAt, source: "manual", created_at: occurredAt },
      },
      {
        id: "category-queue", userId: USER, createdAt: occurredAt, kind: "upsert_category",
        payload: { intent_uuid: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", id: categoryId, user_id: USER, cycle_id: CYCLE, bucket: "needs", name: "Food", limit_amount: 50, is_custom: true },
      },
    ]);

    const first = await loadBudgetStateAndQueue(USER);
    const second = await loadBudgetStateAndQueue(USER);
    expect(first.state.transactions.filter((row) => row.id === transactionId)).toHaveLength(1);
    expect(second.state.transactions.filter((row) => row.id === transactionId)).toHaveLength(1);
    expect(second.state.categories.filter((row) => row.id === categoryId)).toHaveLength(1);
    expect(replayBudgetMutationIntents(first.state, first.queue)).toBe(first.state);
    expect(second.state.persistenceRevision).toBe(first.state.persistenceRevision);
  });

  it("keeps active pages on reload and restores confirmed rows after a cold start", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    await beginHistoryStage(USER, 22, "7", WINDOW);
    const stagedRow = transaction("staged-row", "2026-04-01T12:00:00.000Z");
    const cursor = { value: stagedRow.occurredAt, id: stagedRow.id };
    await commitHistoryStage(USER, 22, "7", {
      revision: "7", rows: [stagedRow], nextCursor: cursor, hasMore: true, request: request(),
    }, null, cursor);
    const before = await loadBudgetState(USER);

    const activeReload = await loadBudgetStateAndQueue(USER);
    expect(activeReload.state.historyStage).toEqual(before.historyStage);
    expect(activeReload.state.transactions).toEqual(before.transactions);

    // A new process has no in-memory generation token, so its persisted stage is inactive.
    invalidateBudgetHistoryGeneration(USER);
    const loaded = await loadBudgetStateAndQueue(USER);

    expect(loaded.state.historyStage).toEqual(before.historyStage);
    expect(loaded.state.transactions).toEqual([]);
    expect(loaded.state.historyStage?.cursor).toEqual(before.historyStage?.cursor);
    expect((await loadBudgetState(USER)).transactions).toEqual([]);
  });

  it("keeps a compatible history stage when an already-projected intent is pending", async () => {
    const state = createEmptyBudgetState(USER);
    const row = transaction("dddddddd-dddd-4ddd-8ddd-dddddddddddd", "2026-04-02T12:00:00.000Z");
    state.transactions = [row];
    await saveBudgetState(state, { skipEmit: true });
    await enqueueMutation(USER, {
      id: "first-row-edit", userId: USER, createdAt: row.occurredAt, kind: "update_transaction",
      payload: { intent_uuid: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", id: row.id, user_id: USER, cycle_id: CYCLE, bucket: row.bucket, category_id: null, amount: 9, occurred_at: row.occurredAt, source: row.source, debt_id: null, created_at: row.createdAt },
    });
    await enqueueMutation(USER, {
      id: "second-row-edit", userId: USER, createdAt: row.occurredAt, kind: "update_transaction",
      payload: { intent_uuid: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", id: row.id, user_id: USER, cycle_id: CYCLE, bucket: row.bucket, category_id: null, amount: row.amount, occurred_at: row.occurredAt, source: row.source, debt_id: null, created_at: row.createdAt },
    });
    await beginHistoryStage(USER, 22, "7", WINDOW);
    const first = transaction("first-page", "2026-04-01T12:00:00.000Z");
    const firstCursor = { value: first.occurredAt, id: first.id };
    await commitHistoryStage(USER, 22, "7", { revision: "7", rows: [first], nextCursor: firstCursor, hasMore: true, request: request() }, null, firstCursor);

    const afterReload = await loadBudgetStateAndQueue(USER);
    expect(afterReload.state.historyStage?.rows.map((item) => item.id)).toEqual([first.id]);
    expect(afterReload.state.transactions).toContainEqual(expect.objectContaining({ id: row.id, amount: row.amount }));
    const next = transaction("second-page", "2026-03-31T12:00:00.000Z");
    await commitHistoryStage(USER, 22, "7", { revision: "7", rows: [next], nextCursor: null, hasMore: false, request: request(firstCursor) }, firstCursor, null);
    expect((await loadBudgetState(USER)).historyStage?.rows.map((item) => item.id)).toEqual([first.id, next.id]);
  });

  it("replays the durable projection before deleting an acknowledged intent", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    const occurredAt = "2026-04-04T12:00:00.000Z";
    await enqueueMutation(USER, {
      id: "acknowledged-tx", userId: USER, createdAt: occurredAt, kind: "insert_transaction",
      payload: { intent_uuid: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", user_id: USER, cycle_id: CYCLE, bucket: "needs", category_id: null, amount: 8, occurred_at: occurredAt, source: "manual", created_at: occurredAt },
    });
    await finalizeBudgetMutationProjection(USER, "acknowledged-tx");
    expect((await loadBudgetState(USER)).transactions).toContainEqual(expect.objectContaining({ amount: 8 }));
    await removeQueuedMutation(USER, "acknowledged-tx");
    expect((await loadBudgetQueue(USER)).items).toHaveLength(0);
    expect((await loadBudgetState(USER)).transactions).toContainEqual(expect.objectContaining({ amount: 8 }));
  });

  it("keeps staged cycle and category dependencies required by a durable expense", async () => {
    const cycleId = "99999999-9999-4999-8999-999999999999";
    const categoryId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab";
    const cycle: BudgetCycle = {
      id: cycleId, userId: USER, startDate: "2026-04-01", endDate: "2026-04-30", paydayDay: 1,
      needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2, rolloverFromPrevious: { needs: 0, wants: 0, savings: 0 },
      reallocationApplied: false, reallocationReason: null, createdAt: "2026-04-01T00:00:00.000Z", updatedAt: "2026-04-01T00:00:00.000Z",
    };
    const category: BudgetCategory = {
      id: categoryId, userId: USER, cycleId, bucket: "needs", name: "Rent", icon: null, limitAmount: 100,
      isCustom: true, parentId: null, sortOrder: 0, suggestedLimit: null, isArchived: false, manualOverride: true,
      createdAt: "2026-04-01T00:00:00.000Z", updatedAt: "2026-04-01T00:00:00.000Z",
    };
    const before = createEmptyBudgetState(USER);
    const projected = {
      ...before,
      cycles: [cycle],
      categories: [category],
      historyStage: {
        generation: 30, revision: "7", windowStart: WINDOW.windowStart, windowEnd: WINDOW.windowEnd,
        cycleIds: [cycleId], rows: [], cursor: null, hasMore: true,
        previousSetup: { prefs: before.prefs, incomeSources: [], cycles: [], categories: [] },
        remoteSetup: { prefs: before.prefs, incomeSources: [], cycles: [cycle], categories: [category] },
      },
    };
    storage.set(`@cediwise_budget_state:${USER}`, JSON.stringify(projected));
    const staged = await loadBudgetState(USER);
    expect(staged.historyStage).not.toBeNull();
    const occurredAt = "2026-04-04T12:00:00.000Z";
    const transactionId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const withExpense = { ...staged, transactions: [transaction(transactionId, occurredAt, cycleId, categoryId)] };
    let interrupted = false;
    asyncStorage.setItem.mockImplementation(async (key: string, value: string) => {
      if (!interrupted && key === `@cediwise_budget_state:${USER}`) {
        interrupted = true;
        throw new Error("simulated crash after durable queue append");
      }
      storage.set(key, value);
    });
    const accepted = await commitBudgetMutations(USER, [{
      id: "dependency-write", userId: USER, createdAt: occurredAt, kind: "insert_transaction",
      payload: { intent_uuid: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", id: transactionId, user_id: USER, cycle_id: cycleId, bucket: "needs", category_id: categoryId, amount: 5, occurred_at: occurredAt, source: "manual", created_at: occurredAt },
    }], withExpense);
    expect(accepted).toHaveLength(1);
    asyncStorage.setItem.mockImplementation(async (key: string, value: string) => { storage.set(key, value); });
    expect((await loadBudgetState(USER)).historyStage).not.toBeNull();

    const recovered = (await loadBudgetStateAndQueue(USER)).state;
    expect(recovered.cycles.map((item) => item.id)).toContain(cycleId);
    expect(recovered.categories.map((item) => item.id)).toContain(categoryId);
    expect(recovered.transactions).toContainEqual(expect.objectContaining({ id: transactionId, categoryId, cycleId }));

    // Exercise the alternative recovery order: a queued intent is flushed before
    // the store performs its normal startup replay.
    storage.set(`@cediwise_budget_state:${USER}`, JSON.stringify(projected));
    await finalizeBudgetMutationProjection(USER, "dependency-write");
    await removeQueuedMutation(USER, "dependency-write");
    const finalized = await loadBudgetState(USER);
    expect(finalized.cycles.map((item) => item.id)).toContain(cycleId);
    expect(finalized.categories.map((item) => item.id)).toContain(categoryId);
    expect(finalized.transactions).toContainEqual(expect.objectContaining({ id: transactionId, categoryId, cycleId }));

    await enqueueMutation(USER, {
      id: "suspend-write", userId: USER, createdAt: occurredAt, kind: "insert_transaction",
      payload: { intent_uuid: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", id: transactionId, user_id: USER, cycle_id: cycleId, bucket: "needs", category_id: categoryId, amount: 5, occurred_at: occurredAt, source: "manual", debt_id: null, created_at: occurredAt },
    });
    storage.set(`@cediwise_budget_state:${USER}`, JSON.stringify(projected));
    await suspendStagedBudgetProjection(USER);
    const suspended = await loadBudgetState(USER);
    expect(suspended.cycles.map((item) => item.id)).toContain(cycleId);
    expect(suspended.categories.map((item) => item.id)).toContain(categoryId);
    expect(suspended.transactions).toContainEqual(expect.objectContaining({ id: transactionId, categoryId, cycleId }));
  });

  it("keeps the remote setup when suspending a stage that began from an empty local cache", async () => {
    const remoteCycle: BudgetCycle = {
      id: CYCLE, userId: USER, startDate: "2026-04-01", endDate: "2026-04-30", paydayDay: 25,
      needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2, rolloverFromPrevious: { needs: 0, wants: 0, savings: 0 },
      reallocationApplied: false, reallocationReason: null,
      createdAt: "2026-04-01T00:00:00.000Z", updatedAt: "2026-04-01T00:00:00.000Z",
    };
    const remoteCategory: BudgetCategory = {
      id: "55555555-5555-4555-8555-555555555555", userId: USER, cycleId: CYCLE, bucket: "needs", name: "Food",
      limitAmount: 99, isCustom: true, parentId: null, sortOrder: 1, suggestedLimit: null, isArchived: false,
      manualOverride: false, createdAt: "2026-04-01T00:00:00.000Z", updatedAt: "2026-04-01T00:00:00.000Z",
    };
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    const snapshot = await loadBudgetHydrationSnapshot(USER);
    activateBudgetHistoryGeneration(USER, 43);
    await initializeBudgetHistoryFirstPage(
      USER, 43, snapshot.state, snapshot.queue,
      { ...snapshot.state, prefs: { paydayDay: 25 }, cycles: [remoteCycle], categories: [remoteCategory] },
      "8", WINDOW,
      { revision: "8", rows: [], nextCursor: null, hasMore: false, request: { ...request(), expectedRevision: "8" } },
      "replace",
    );

    await suspendStagedBudgetProjection(USER);
    const suspended = await loadBudgetState(USER);
    expect(suspended.cycles.map((item) => item.id)).toEqual([CYCLE]);
    expect(suspended.categories.map((item) => item.id)).toEqual([remoteCategory.id]);
    expect(suspended.prefs.paydayDay).toBe(25);
  });

  it("replays setup replacement while reusing category IDs and archiving unmatched categories", async () => {
    const cycleId = "99999999-9999-4999-8999-999999999999";
    const oldCategoryId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const unmatchedCategoryId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const cycle: BudgetCycle = {
      id: cycleId, userId: USER, startDate: "2026-04-01", endDate: "2026-04-30", paydayDay: 1,
      needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2, rolloverFromPrevious: { needs: 0, wants: 0, savings: 0 },
      reallocationApplied: false, reallocationReason: null, createdAt: "2026-04-01T00:00:00.000Z", updatedAt: "2026-04-01T00:00:00.000Z",
    };
    const oldCategory: BudgetCategory = {
      id: oldCategoryId, userId: USER, cycleId, bucket: "needs", name: "Rent", limitAmount: 10,
      isCustom: true, parentId: null, sortOrder: 0, suggestedLimit: null, isArchived: false, manualOverride: false,
      createdAt: "2026-04-01T00:00:00.000Z", updatedAt: "2026-04-01T00:00:00.000Z",
    };
    const unmatched: BudgetCategory = { ...oldCategory, id: unmatchedCategoryId, name: "Old custom" };
    const newCategory: BudgetCategory = { ...oldCategory, name: "Rent", limitAmount: 20 };
    const initial = createEmptyBudgetState(USER);
    initial.cycles = [cycle];
    initial.categories = [oldCategory, unmatched];
    await saveBudgetState(initial, { skipEmit: true });
    const before = await loadBudgetState(USER);
    const now = "2026-04-05T00:00:00.000Z";
    const next = { ...before, prefs: { ...before.prefs, lifeStage: "family" as const, budgetEngineMode: "manual_off" as const, budgetEnforcement: "flexible" as const }, categories: [newCategory] };
    await commitBudgetMutations(USER, [
      {
        id: "profile", userId: USER, createdAt: now, kind: "upsert_profile",
        payload: { id: USER, local_prefs: { lifeStage: "family", budgetEngineMode: "manual_off", budgetEnforcement: "flexible" } },
      },
      {
        id: "matched-category", userId: USER, createdAt: now, kind: "upsert_category",
        payload: { intent_uuid: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", id: oldCategoryId, user_id: USER, cycle_id: cycleId, bucket: "needs", name: "Rent", limit_amount: 20, is_custom: true },
      },
      {
        id: "unmatched-category-archive", userId: USER, createdAt: now, kind: "upsert_category",
        payload: { intent_uuid: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", id: unmatchedCategoryId, user_id: USER, cycle_id: cycleId, bucket: "needs", name: "Old custom", limit_amount: 10, is_custom: true, is_archived: true },
      },
    ], next);

    const recovered = (await loadBudgetStateAndQueue(USER)).state;
    expect(recovered.categories.map((category) => category.id).sort()).toEqual([oldCategoryId, unmatchedCategoryId].sort());
    expect(recovered.categories.find((category) => category.id === oldCategoryId)).toMatchObject({ name: "Rent", limitAmount: 20, isArchived: false });
    expect(recovered.categories.find((category) => category.id === unmatchedCategoryId)?.isArchived).toBe(true);
    expect(recovered.prefs).toMatchObject({ lifeStage: "family", budgetEngineMode: "manual_off", budgetEnforcement: "flexible" });
  });

  it("keeps last-known cycle and category values when a staged page changes them", async () => {
    const cycleId = "99999999-9999-4999-8999-999999999999";
    const categoryId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const previousCycle: BudgetCycle = {
      id: cycleId, userId: USER, startDate: "2026-04-01", endDate: "2026-04-30", paydayDay: 25,
      needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2, rolloverFromPrevious: { needs: 0, wants: 0, savings: 0 },
      reallocationApplied: false, reallocationReason: null, createdAt: "2026-04-01T00:00:00.000Z", updatedAt: "2026-04-01T00:00:00.000Z",
    };
    const stagedCycle = { ...previousCycle, paydayDay: 1 };
    const previousCategory: BudgetCategory = {
      id: categoryId, userId: USER, cycleId, bucket: "needs", name: "Rent", limitAmount: 800,
      isCustom: true, parentId: null, sortOrder: 0, suggestedLimit: null, isArchived: false, manualOverride: true,
      createdAt: "2026-04-01T00:00:00.000Z", updatedAt: "2026-04-01T00:00:00.000Z",
    };
    const stagedCategory = { ...previousCategory, limitAmount: 100 };
    const base = createEmptyBudgetState(USER);
    const staged: BudgetState = {
      ...base,
      cycles: [stagedCycle],
      categories: [stagedCategory],
      historyStage: {
        generation: 31, revision: "7", windowStart: WINDOW.windowStart, windowEnd: WINDOW.windowEnd,
        cycleIds: [cycleId], rows: [], cursor: null, hasMore: true,
        previousSetup: { prefs: base.prefs, incomeSources: [], cycles: [previousCycle], categories: [previousCategory] },
        remoteSetup: { prefs: base.prefs, incomeSources: [], cycles: [stagedCycle], categories: [stagedCategory] },
      },
    };
    storage.set(`@cediwise_budget_state:${USER}`, JSON.stringify(staged));
    const before = await loadBudgetState(USER);
    const occurredAt = "2026-04-06T12:00:00.000Z";
    const transactionId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    await commitBudgetMutations(USER, [{
      id: "expense-with-known-setup", userId: USER, createdAt: occurredAt, kind: "insert_transaction",
      payload: { intent_uuid: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", id: transactionId, user_id: USER, cycle_id: cycleId, bucket: "needs", category_id: categoryId, amount: 5, occurred_at: occurredAt, source: "manual", debt_id: null, created_at: occurredAt },
    }], { ...before, transactions: [transaction(transactionId, occurredAt, cycleId, categoryId)] });

    const committed = await loadBudgetState(USER);
    expect(committed.cycles.find((cycle) => cycle.id === cycleId)?.paydayDay).toBe(25);
    expect(committed.categories.find((category) => category.id === categoryId)?.limitAmount).toBe(800);
    expect(committed.transactions).toContainEqual(expect.objectContaining({ id: transactionId, cycleId, categoryId }));
  });

  it("persists page and cursor together, preserves unresolved legacy rows and out-of-window rows", async () => {
    const state = createEmptyBudgetState(USER);
    state.transactions = [
      transaction("legacy-absent", "2026-04-02T12:00:00.000Z"),
      transaction("outside", "2025-01-02T12:00:00.000Z", "33333333-3333-4333-8333-333333333333"),
    ];
    await saveBudgetState(state, { skipEmit: true });
    rpc.mockImplementation(async (name: string) => name === "read_budget_history_rows"
      ? { data: [{ revision: "7", rows: [] }], error: null }
      : { data: "7", error: null });
    const generation = 9;
    await beginHistoryStage(USER, generation, "7", WINDOW);
    const serverRow = transaction("confirmed", "2026-04-04T12:00:00.000Z");
    await commitHistoryStage(USER, generation, "7", { revision: "7", rows: [serverRow], nextCursor: null, hasMore: false, request: request() }, null, null);
    expect((await loadBudgetState(USER)).historyStage?.rows).toEqual([serverRow]);
    expect((await loadBudgetState(USER)).historyCoverage?.state).toBe("partial");
    await replaceConfirmedWindow(USER, generation, "7", WINDOW);
    const result = await loadBudgetState(USER);
    expect(result.transactions.map((row) => row.id).sort()).toEqual(["confirmed", "legacy-absent", "outside"]);
    expect(result.historyConfirmedIds).toEqual(["confirmed"]);
    expect(result.historyCoverage?.state).toBe("complete");
    expect(result.historyStage).toBeNull();
    expect(rpc).toHaveBeenCalledWith("read_budget_history_rows", {
      p_expected_revision: "7", p_ids: ["legacy-absent"],
    });
    expect(rpc).toHaveBeenCalledWith("read_budget_history_revision", { p_expected_revision: "7" });
  });

  it("does not hold the history lock while waiting on the server revision check", async () => {
    const state = createEmptyBudgetState(USER);
    state.transactions = [transaction("legacy-absent", "2026-04-02T12:00:00.000Z")];
    await saveBudgetState(state, { skipEmit: true });
    let releaseRevision: (value: unknown) => void = () => undefined;
    rpc.mockImplementation((name: string) => {
      if (name === "read_budget_history_rows") return Promise.resolve({ data: [{ revision: "7", rows: [] }], error: null });
      if (name === "read_budget_history_revision") return new Promise((resolve) => { releaseRevision = resolve; });
      return Promise.resolve({ data: "7", error: null });
    });
    const generation = 11;
    await beginHistoryStage(USER, generation, "7", WINDOW);
    await commitHistoryStage(USER, generation, "7", { revision: "7", rows: [], nextCursor: null, hasMore: false, request: request() }, null, null);
    const replacing = replaceConfirmedWindow(USER, generation, "7", WINDOW);
    await new Promise((resolve) => setTimeout(resolve, 20));
    // A queue write must not wait behind a hung revision request.
    const other = withBudgetHistoryOperationLock(USER, async () => "free");
    await expect(Promise.race([
      other,
      new Promise((_, reject) => setTimeout(() => reject(new Error("history lock held by a network call")), 300)),
    ])).resolves.toBe("free");
    releaseRevision({ data: "7", error: null });
    await replacing;
  });

  it("rejects a page after its generation is superseded", async () => {
    const state = createEmptyBudgetState(USER);
    await saveBudgetState(state, { skipEmit: true });
    await beginHistoryStage(USER, 1, "7", WINDOW);
    activateBudgetHistoryGeneration(USER, 2);
    await expect(commitHistoryStage(USER, 1, "7", { revision: "7", rows: [], nextCursor: null, hasMore: false, request: request() }, null, null))
      .rejects.toThrow("superseded");
  });

  it("resumes an interrupted stage from its persisted cursor without losing earlier pages", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    await beginHistoryStage(USER, 5, "7", WINDOW);
    const first = transaction("page-one", "2026-04-05T12:00:00.000Z");
    await commitHistoryStage(USER, 5, "7", {
      revision: "7", rows: [first], nextCursor: { value: first.occurredAt, id: first.id }, hasMore: true, request: request(),
    }, null, { value: first.occurredAt, id: first.id });
    const restored = await loadBudgetState(USER);
    expect(restored.historyStage?.cursor).toEqual({ value: first.occurredAt, id: first.id });
    const second = transaction("page-two", "2026-04-04T12:00:00.000Z");
    await commitHistoryStage(USER, 5, "7", {
      revision: "7", rows: [second], nextCursor: null, hasMore: false,
      request: request({ value: first.occurredAt, id: first.id }),
    }, { value: first.occurredAt, id: first.id }, null);
    expect((await loadBudgetState(USER)).historyStage?.rows.map((row) => row.id)).toEqual(["page-one", "page-two"]);
  });

  it("invalidates an in-flight stage when an SMS transaction is queued", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    await beginHistoryStage(USER, 6, "7", WINDOW);
    await enqueueMutation(USER, {
      id: "sms-intent", userId: USER, createdAt: new Date().toISOString(),
      kind: "insert_transaction", payload: { id: "sms-row" },
    });
    await expect(commitHistoryStage(USER, 6, "7", { revision: "7", rows: [], nextCursor: null, hasMore: false, request: request() }, null, null))
      .rejects.toThrow("superseded");
  });

  it("invalidates staged pages when an ordinary budget state save occurs", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    await beginHistoryStage(USER, 7, "7", WINDOW);
    const next = await loadBudgetState(USER);
    next.prefs.paydayDay = 15;
    await saveBudgetState(next, { skipEmit: true });
    const stored = await loadBudgetState(USER);
    expect(stored.historyStage).toBeNull();
    expect(stored.historyCoverage?.state).toBe("stale");
  });

  it("suppresses a pending delete even when an interrupted optimistic write left a local copy", async () => {
    const initial = createEmptyBudgetState(USER);
    initial.transactions = [transaction("pending-delete", "2026-04-04T12:00:00.000Z")];
    await saveBudgetState(initial, { skipEmit: true });
    await enqueueMutation(USER, {
      id: "delete-intent", userId: USER, createdAt: new Date().toISOString(),
      kind: "delete_transaction", payload: { id: "pending-delete", user_id: USER },
    });
    await beginHistoryStage(USER, 10, "7", WINDOW);
    const deletedRemote = transaction("pending-delete", "2026-04-04T12:00:00.000Z");
    await commitHistoryStage(USER, 10, "7", {
      revision: "7", rows: [deletedRemote], nextCursor: null, hasMore: false, request: request(),
    }, null, null);
    rpc.mockResolvedValue({ data: "7", error: null });
    await replaceConfirmedWindow(USER, 10, "7", WINDOW);
    expect((await loadBudgetState(USER)).transactions).toEqual([]);
    expect(rpc).toHaveBeenCalledWith("read_budget_history_revision", { p_expected_revision: "7" });
  });

  it("serializes overlapping same-cursor commits and rejects the duplicate response", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    await beginHistoryStage(USER, 11, "7", WINDOW);
    const first = transaction("first-page", "2026-04-06T12:00:00.000Z");
    const second = transaction("second-page", "2026-04-05T12:00:00.000Z");
    const cursor = { value: first.occurredAt, id: first.id };
    const makePage = (row: ReturnType<typeof transaction>, next: typeof cursor) => ({
      revision: "7", rows: [row], nextCursor: next, hasMore: true, request: request(),
    });
    const results = await Promise.allSettled([
      commitHistoryStage(USER, 11, "7", makePage(first, cursor), null, cursor),
      commitHistoryStage(USER, 11, "7", makePage(second, { value: second.occurredAt, id: second.id }), null,
        { value: second.occurredAt, id: second.id }),
    ]);
    expect(results.filter((item) => item.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((item) => item.status === "rejected")).toHaveLength(1);
    expect((await loadBudgetState(USER)).historyStage?.rows.map((row) => row.id)).toEqual(["first-page"]);
  });

  it("leaves the prior cache intact and marks coverage stale if final revision validation fails", async () => {
    const prior = createEmptyBudgetState(USER);
    const row = transaction("previously-confirmed", "2026-04-01T12:00:00.000Z");
    prior.transactions = [row];
    prior.historyConfirmedIds = [row.id];
    await saveBudgetState(prior, { skipEmit: true });
    await beginHistoryStage(USER, 12, "7", WINDOW);
    await commitHistoryStage(USER, 12, "7", { revision: "7", rows: [], nextCursor: null, hasMore: false, request: request() }, null, null);
    rpc.mockImplementation(async (name: string) => name === "read_budget_history_rows"
      ? { data: [{ revision: "7", rows: [] }], error: null }
      : { data: null, error: new Error("revision changed") });
    await expect(replaceConfirmedWindow(USER, 12, "7", WINDOW)).rejects.toThrow("revision changed");
    expect(rpc).toHaveBeenCalledWith("read_budget_history_revision", { p_expected_revision: "7" });
    const after = await loadBudgetState(USER);
    expect(after.transactions).toEqual([row]);
    expect(after.historyCoverage?.state).toBe("stale");
    expect(after.historyStage).toBeNull();
  });

  it("restores an overlapping last-known row when a later revision check fails", async () => {
    const prior = createEmptyBudgetState(USER);
    const oldRow = { ...transaction("overlap-row", "2026-04-01T12:00:00.000Z"), amount: 11 };
    prior.transactions = [oldRow];
    await saveBudgetState(prior, { skipEmit: true });
    await beginHistoryStage(USER, 41, "7", WINDOW);
    const refreshed = { ...oldRow, amount: 22 };
    await commitHistoryStage(USER, 41, "7", {
      revision: "7", rows: [refreshed], nextCursor: null, hasMore: false, request: request(),
    }, null, null);
    rpc.mockResolvedValue({ data: null, error: { code: "40001", message: "revision changed" } });

    await expect(replaceConfirmedWindow(USER, 41, "7", WINDOW)).rejects.toMatchObject({ code: "40001" });
    const after = await loadBudgetState(USER);
    expect(after.transactions).toEqual([oldRow]);
    expect(after.historyCoverage?.state).toBe("stale");
    expect(after.historyStage).toBeNull();
  });

  it("suspends a failed page fill with last-known rows intact and resumes its staged cursor", async () => {
    const prior = createEmptyBudgetState(USER);
    const oldRow = { ...transaction("resumable-overlap", "2026-04-01T12:00:00.000Z"), amount: 11 };
    prior.transactions = [oldRow];
    await saveBudgetState(prior, { skipEmit: true });
    await beginHistoryStage(USER, 43, "7", WINDOW);
    const refreshed = { ...oldRow, amount: 22 };
    const nextCursor = { value: refreshed.occurredAt, id: refreshed.id };
    await commitHistoryStage(USER, 43, "7", {
      revision: "7", rows: [refreshed], nextCursor, hasMore: true, request: request(),
    }, null, nextCursor);

    await suspendHistoryStage(USER, 43, "7");
    const suspended = await loadBudgetState(USER);
    expect(suspended.transactions).toEqual([oldRow]);
    expect(suspended.historyCoverage?.state).toBe("stale");
    expect(suspended.historyStage?.cursor).toEqual(nextCursor);

    activateBudgetHistoryGeneration(USER, 44);
    await resumeHistoryStage(USER, 44, "7", WINDOW, createEmptyBudgetState(USER), "replace");
    const resumed = await loadBudgetState(USER);
    expect(resumed.transactions).toEqual([refreshed]);
    expect(resumed.historyCoverage?.state).toBe("partial");
    expect(resumed.historyStage?.generation).toBe(44);
  });

  it("rejects a resume whose generation expires while it awaits the queue", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    await beginHistoryStage(USER, 45, "7", WINDOW);
    const storageModule = require("../budgetStorage") as typeof import("../budgetStorage");
    const originalRead = storageModule.loadBudgetQueueWithinHistoryOperation;
    let markReadStarted!: () => void;
    let releaseRead!: () => void;
    const readStarted = new Promise<void>((resolve) => { markReadStarted = resolve; });
    const readBarrier = new Promise<void>((resolve) => { releaseRead = resolve; });
    jest.spyOn(storageModule, "loadBudgetQueueWithinHistoryOperation").mockImplementation(async (userId: string) => {
      markReadStarted();
      await readBarrier;
      return originalRead(userId);
    });
    activateBudgetHistoryGeneration(USER, 46);
    const resume = resumeHistoryStage(USER, 46, "7", WINDOW, createEmptyBudgetState(USER), "replace");
    await readStarted;
    invalidateBudgetHistoryGeneration(USER);
    releaseRead();

    await expect(resume).rejects.toThrow("superseded");
    expect((await loadBudgetState(USER)).historyStage?.generation).toBe(45);
    jest.restoreAllMocks();
  });

  it("rolls back the partial transaction projection when an unrelated outbox item is enqueued", async () => {
    const prior = createEmptyBudgetState(USER);
    const oldRow = { ...transaction("outbox-overlap", "2026-04-01T12:00:00.000Z"), amount: 10 };
    prior.transactions = [oldRow];
    await saveBudgetState(prior, { skipEmit: true });
    await beginHistoryStage(USER, 47, "7", WINDOW);
    const refreshed = { ...oldRow, amount: 20 };
    const added = transaction("outbox-added", "2026-04-02T12:00:00.000Z");
    await commitHistoryStage(USER, 47, "7", {
      revision: "7", rows: [refreshed, added], nextCursor: { value: added.occurredAt, id: added.id }, hasMore: true, request: request(),
    }, null, { value: added.occurredAt, id: added.id });
    await enqueueMutation(USER, {
      id: "unrelated-outbox-write", userId: USER, createdAt: new Date().toISOString(),
      kind: "upsert_profile", payload: { id: USER },
    });

    const after = await loadBudgetState(USER);
    expect(after.historyStage).toBeNull();
    expect(after.transactions).toEqual([oldRow]);
  });

  it("rolls back the partial transaction projection when an outbox acknowledgement removes an item", async () => {
    const prior = createEmptyBudgetState(USER);
    const oldRow = { ...transaction("ack-overlap", "2026-04-01T12:00:00.000Z"), amount: 10 };
    prior.transactions = [oldRow];
    await saveBudgetState(prior, { skipEmit: true });
    await enqueueMutation(USER, {
      id: "acknowledged-profile-write", userId: USER, createdAt: new Date().toISOString(),
      kind: "upsert_profile", payload: { id: USER },
    });
    await beginHistoryStage(USER, 48, "7", WINDOW);
    const refreshed = { ...oldRow, amount: 20 };
    const added = transaction("ack-added", "2026-04-02T12:00:00.000Z");
    await commitHistoryStage(USER, 48, "7", {
      revision: "7", rows: [refreshed, added], nextCursor: { value: added.occurredAt, id: added.id }, hasMore: true, request: request(),
    }, null, { value: added.occurredAt, id: added.id });
    await removeQueuedMutation(USER, "acknowledged-profile-write");

    const after = await loadBudgetState(USER);
    expect(after.historyStage).toBeNull();
    expect(after.transactions).toEqual([oldRow]);
  });

  it("preserves queued category and cycle edits and category deletion effects during first-page hydration", async () => {
    const cycleId = CYCLE;
    const categoryId = "55555555-5555-4555-8555-555555555555";
    const deletedCategoryId = "66666666-6666-4666-8666-666666666666";
    const prior = createEmptyBudgetState(USER);
    const updatedIncome = {
      id: "77777777-7777-4777-8777-777777777777", userId: USER, name: "Salary", type: "primary" as const,
      amount: 400, applyDeductions: true, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z",
    };
    const deletedIncome = {
      id: "88888888-8888-4888-8888-888888888888", userId: USER, name: "Side work", type: "side" as const,
      amount: 100, applyDeductions: false, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z",
    };
    prior.incomeSources = [updatedIncome];
    prior.cycles = [{
      id: cycleId, userId: USER, startDate: "2026-04-01", endDate: "2026-04-30", paydayDay: 25,
      needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2,
      rolloverFromPrevious: { needs: 0, wants: 0, savings: 0 }, reallocationApplied: false,
      createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z",
    }];
    prior.categories = [{
      id: categoryId, userId: USER, cycleId, bucket: "needs", name: "Food", icon: null,
      limitAmount: 99, isCustom: true, parentId: null, sortOrder: 1, suggestedLimit: null,
      isArchived: false, manualOverride: true, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z",
    }];
    const originalTransaction = { ...transaction("transaction-1", "2026-04-02T12:00:00.000Z"), amount: 3 };
    prior.transactions = [originalTransaction];
    await saveBudgetState(prior, { skipEmit: true });
    await enqueueMutation(USER, { id: "queued-category", userId: USER, createdAt: new Date().toISOString(), kind: "upsert_category", payload: { id: categoryId } });
    await enqueueMutation(USER, { id: "queued-cycle", userId: USER, createdAt: new Date().toISOString(), kind: "upsert_cycle", payload: { id: cycleId } });
    await enqueueMutation(USER, { id: "queued-delete-category", userId: USER, createdAt: new Date().toISOString(), kind: "delete_category", payload: { id: deletedCategoryId } });
    await enqueueMutation(USER, { id: "queued-income-update", userId: USER, createdAt: new Date().toISOString(), kind: "upsert_income_source", payload: { id: updatedIncome.id } });
    await enqueueMutation(USER, { id: "queued-income-delete", userId: USER, createdAt: new Date().toISOString(), kind: "delete_income_source", payload: { id: deletedIncome.id } });
    const snapshot = await loadBudgetHydrationSnapshot(USER);
    activateBudgetHistoryGeneration(USER, 42);
    const pageTransaction = { ...snapshot.state.transactions[0], amount: 55, categoryId: deletedCategoryId };
    const newPageTransaction = { ...transaction("transaction-2", "2026-04-03T12:00:00.000Z"), amount: 77, categoryId: deletedCategoryId };
    await initializeBudgetHistoryFirstPage(
      USER, 42, snapshot.state, snapshot.queue,
      {
        ...snapshot.state,
        incomeSources: [{ ...updatedIncome, amount: 500 }, deletedIncome],
        cycles: [{ ...snapshot.state.cycles[0], paydayDay: 1 }],
        categories: [{ ...snapshot.state.categories[0], limitAmount: 10 }, {
          ...snapshot.state.categories[0], id: deletedCategoryId, limitAmount: 5,
        }],
        transactions: [pageTransaction, newPageTransaction],
      },
      "7", WINDOW,
      { revision: "7", rows: [pageTransaction, newPageTransaction], nextCursor: null, hasMore: false, request: request() },
      "replace",
    );
    const after = await loadBudgetState(USER);
    expect(after.categories.map((category) => [category.id, category.limitAmount])).toEqual([[categoryId, 99]]);
    expect(after.cycles[0].paydayDay).toBe(25);
    expect(after.transactions[0].categoryId).toBeNull();
    expect(after.transactions.map((row) => [row.id, row.amount])).toEqual([[pageTransaction.id, 55], [newPageTransaction.id, 77]]);
    expect(after.incomeSources).toEqual([updatedIncome]);

    await suspendHistoryStage(USER, 42, "7");
    const rolledBack = await loadBudgetState(USER);
    expect(rolledBack.categories.map((category) => [category.id, category.limitAmount])).toEqual([[categoryId, 99]]);
    expect(rolledBack.cycles[0].paydayDay).toBe(25);
    expect(rolledBack.incomeSources).toEqual([updatedIncome]);
    expect(rolledBack.transactions).toEqual([originalTransaction]);
  });

  it("updates the setup rollback baseline when a compatible resume returns newer profile data", async () => {
    const prior = createEmptyBudgetState(USER);
    prior.prefs = { paydayDay: 10, interests: ["older"] };
    const income = {
      id: "99999999-9999-4999-8999-999999999999", userId: USER, name: "Salary", type: "primary" as const,
      amount: 100, applyDeductions: true, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z",
    };
    prior.incomeSources = [income];
    await saveBudgetState(prior, { skipEmit: true });
    const snapshot = await loadBudgetHydrationSnapshot(USER);
    activateBudgetHistoryGeneration(USER, 49);
    const initialRemote = { ...snapshot.state, prefs: { paydayDay: 15, interests: ["first"] }, incomeSources: [{ ...income, amount: 200 }] };
    const cursor = { value: "2026-04-01T12:00:00.000Z", id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" };
    await initializeBudgetHistoryFirstPage(
      USER, 49, snapshot.state, snapshot.queue, initialRemote, "7", WINDOW,
      { revision: "7", rows: [], nextCursor: cursor, hasMore: true, request: request() }, "replace",
    );
    await suspendHistoryStage(USER, 49, "7");
    activateBudgetHistoryGeneration(USER, 50);
    const freshRemote = { ...snapshot.state, prefs: { paydayDay: 20, interests: ["fresh"] }, incomeSources: [{ ...income, amount: 300 }] };
    await resumeHistoryStage(USER, 50, "7", WINDOW, freshRemote, "replace");
    const staged = await loadBudgetState(USER);
    staged.prefs = { ...staged.prefs, lifeStage: "student" };
    await saveBudgetState(staged, { skipEmit: true });

    const saved = await loadBudgetState(USER);
    expect(saved.prefs).toMatchObject({ paydayDay: 10, interests: ["older"], lifeStage: "student" });
    expect(saved.incomeSources).toEqual([income]);
    expect(saved.historyStage).toBeNull();
  });

  it("prunes only confirmed deletions and same-revision rows moved outside the retained window", async () => {
    const deleted = transaction("remote-deleted", "2026-04-01T12:00:00.000Z");
    const moved = transaction("44444444-4444-4444-8444-444444444444", "2026-04-02T12:00:00.000Z");
    const state = createEmptyBudgetState(USER);
    state.transactions = [deleted, moved];
    state.historyConfirmedIds = [deleted.id];
    storage.set(`@cediwise_budget_state:${USER}`, JSON.stringify(state));
    await beginHistoryStage(USER, 14, "7", WINDOW);
    await commitHistoryStage(USER, 14, "7", {
      revision: "7", rows: [], nextCursor: null, hasMore: false, request: request(),
    }, null, null);
    rpc.mockImplementation(async (name: string) => name === "read_budget_history_rows"
      ? { data: [{ revision: "7", rows: [{
          id: moved.id, user_id: USER, cycle_id: "33333333-3333-4333-8333-333333333333",
          bucket: "needs", category_id: null, debt_id: null, amount: 5, note: null,
          occurred_at: "2025-01-02T12:00:00.000Z", created_at: "2025-01-02T12:00:00.000Z", source: "manual",
        }] }], error: null }
      : { data: "7", error: null });
    await replaceConfirmedWindow(USER, 14, "7", WINDOW);
    expect((await loadBudgetState(USER)).transactions).toEqual([]);
  });

  it("prefers the fresh server row when a remote move enters the retained window", async () => {
    const old = transaction("moved-in", "2025-01-02T12:00:00.000Z", "33333333-3333-4333-8333-333333333333");
    const state = createEmptyBudgetState(USER);
    state.transactions = [old];
    state.historyConfirmedIds = [old.id];
    storage.set(`@cediwise_budget_state:${USER}`, JSON.stringify(state));
    await beginHistoryStage(USER, 15, "7", WINDOW);
    const moved = { ...old, cycleId: CYCLE, occurredAt: "2026-04-03T12:00:00.000Z", amount: 99 };
    await commitHistoryStage(USER, 15, "7", {
      revision: "7", rows: [moved], nextCursor: null, hasMore: false, request: request(),
    }, null, null);
    rpc.mockResolvedValue({ data: "7", error: null });
    await replaceConfirmedWindow(USER, 15, "7", WINDOW);
    const result = await loadBudgetState(USER);
    expect(result.transactions).toEqual([moved]);
  });

  it("rolls back an older partial projection while retaining its stage for retry", async () => {
    const original = transaction("original", "2026-04-01T12:00:00.000Z");
    const state = createEmptyBudgetState(USER);
    state.transactions = [original];
    await saveBudgetState(state, { skipEmit: true });
    await beginHistoryStage(USER, 16, "7", WINDOW);
    const staged = { ...original, amount: 88 };
    const cursor = { value: staged.occurredAt, id: staged.id };
    await commitHistoryStage(USER, 16, "7", {
      revision: "7", rows: [staged], nextCursor: cursor, hasMore: true, request: request(),
    }, null, cursor);

    await suspendStagedBudgetProjection(USER);

    const restored = await loadBudgetState(USER);
    expect(restored.transactions).toEqual([original]);
    expect(restored.historyStage?.revision).toBe("7");
    expect(restored.historyCoverage?.state).toBe("stale");
  });

  it("keeps staged setup referenced by a new local transaction when a save rolls back the partial scan", async () => {
    const state = createEmptyBudgetState(USER);
    await saveBudgetState(state, { skipEmit: true });
    const snapshot = await loadBudgetHydrationSnapshot(USER);
    const stagedCycle = {
      id: CYCLE, userId: USER, startDate: "2026-04-01", endDate: "2026-04-30", paydayDay: 25,
      needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2,
      rolloverFromPrevious: { needs: 0, wants: 0, savings: 0 }, reallocationApplied: false,
      createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z",
    };
    const stagedCategory = {
      id: "55555555-5555-4555-8555-555555555555", userId: USER, cycleId: CYCLE,
      bucket: "needs" as const, name: "Food", icon: null, limitAmount: 99, isCustom: true,
      parentId: null, sortOrder: 1, suggestedLimit: null, isArchived: false, manualOverride: false,
      createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z",
    };
    activateBudgetHistoryGeneration(USER, 17);
    await initializeBudgetHistoryFirstPage(
      USER, 17, snapshot.state, snapshot.queue,
      { ...snapshot.state, cycles: [stagedCycle], categories: [stagedCategory] },
      "7", WINDOW,
      { revision: "7", rows: [], nextCursor: { value: "2026-04-01T00:00:00.000Z", id: "cursor" }, hasMore: true, request: request() },
      "replace",
    );
    const staged = await loadBudgetState(USER);
    staged.transactions = [{ ...transaction("local-expense", "2026-04-04T12:00:00.000Z"), categoryId: stagedCategory.id }];

    await saveBudgetState(staged, { skipEmit: true });

    const saved = await loadBudgetState(USER);
    expect(saved.transactions).toEqual(staged.transactions);
    expect(saved.cycles).toContainEqual(stagedCycle);
    expect(saved.categories).toContainEqual(stagedCategory);
    expect(saved.historyStage).toBeNull();
  });

  it("restores a pre-existing cycle after an unrelated save even when a transaction references it", async () => {
    const prior = createEmptyBudgetState(USER);
    const cycle = {
      id: CYCLE, userId: USER, startDate: "2026-04-01", endDate: "2026-04-30", paydayDay: 25,
      needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2,
      rolloverFromPrevious: { needs: 0, wants: 0, savings: 0 }, reallocationApplied: false,
      createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z",
    };
    prior.cycles = [cycle];
    prior.transactions = [transaction("existing-expense", "2026-04-04T12:00:00.000Z")];
    await saveBudgetState(prior, { skipEmit: true });
    const snapshot = await loadBudgetHydrationSnapshot(USER);
    activateBudgetHistoryGeneration(USER, 18);
    await initializeBudgetHistoryFirstPage(
      USER, 18, snapshot.state, snapshot.queue,
      { ...snapshot.state, cycles: [{ ...cycle, paydayDay: 1 }] },
      "7", WINDOW,
      { revision: "7", rows: [], nextCursor: null, hasMore: false, request: request() }, "replace",
    );
    const staged = await loadBudgetState(USER);
    staged.prefs = { ...staged.prefs, lifeStage: "student" };

    await saveBudgetState(staged, { skipEmit: true });

    expect((await loadBudgetState(USER)).cycles).toEqual([cycle]);
  });

  it("keeps a staged-only cycle required by a locally added category", async () => {
    const state = createEmptyBudgetState(USER);
    await saveBudgetState(state, { skipEmit: true });
    const snapshot = await loadBudgetHydrationSnapshot(USER);
    const stagedCycle = {
      id: CYCLE, userId: USER, startDate: "2026-04-01", endDate: "2026-04-30", paydayDay: 25,
      needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2,
      rolloverFromPrevious: { needs: 0, wants: 0, savings: 0 }, reallocationApplied: false,
      createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z",
    };
    activateBudgetHistoryGeneration(USER, 19);
    await initializeBudgetHistoryFirstPage(
      USER, 19, snapshot.state, snapshot.queue, { ...snapshot.state, cycles: [stagedCycle] },
      "7", WINDOW,
      { revision: "7", rows: [], nextCursor: null, hasMore: false, request: request() }, "replace",
    );
    const staged = await loadBudgetState(USER);
    const localCategory = {
      id: "77777777-7777-4777-8777-777777777777", userId: USER, cycleId: CYCLE,
      bucket: "needs" as const, name: "Transport", icon: null, limitAmount: 30, isCustom: true,
      parentId: null, sortOrder: 2, suggestedLimit: null, isArchived: false, manualOverride: false,
      createdAt: "2026-01-03T00:00:00.000Z", updatedAt: "2026-01-03T00:00:00.000Z",
    };
    staged.categories = [localCategory];

    await saveBudgetState(staged, { skipEmit: true });

    const saved = await loadBudgetState(USER);
    expect(saved.cycles).toContainEqual(stagedCycle);
    expect(saved.categories).toContainEqual(localCategory);
  });

  it("rejects a stale full-state save after a newer confirmed history replacement", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    const stale = await loadBudgetState(USER);
    await beginHistoryStage(USER, 16, "7", WINDOW);
    const fresh = transaction("fresh-remote", "2026-04-01T12:00:00.000Z");
    await commitHistoryStage(USER, 16, "7", {
      revision: "7", rows: [fresh], nextCursor: null, hasMore: false, request: request(),
    }, null, null);
    rpc.mockResolvedValue({ data: "7", error: null });
    await replaceConfirmedWindow(USER, 16, "7", WINDOW);
    await expect(saveBudgetState(stale, { skipEmit: true })).rejects.toThrow("reload the latest state");
    expect((await loadBudgetState(USER)).transactions).toEqual([fresh]);
  });

  it("rejects a stale full-state snapshot after outbox invalidation marks coverage stale", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    const stale = await loadBudgetState(USER);
    await enqueueMutation(USER, {
      id: "stale-snapshot-guard", userId: USER, createdAt: new Date().toISOString(),
      kind: "insert_transaction", payload: { id: "queued-row" },
    });
    expect((await loadBudgetState(USER)).historyCoverage?.state).toBe("stale");
    await expect(saveBudgetState(stale, { skipEmit: true })).rejects.toThrow("reload the latest state");
  });

  it("captures the queue decision and local revision under one operation lock", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    const key = `@cediwise_budget_state:${USER}`;
    const oldRaw = storage.get(key)!;
    let resolveRead!: (value: string | null) => void;
    let didStartRead!: () => void;
    const readStarted = new Promise<void>((resolve) => { didStartRead = resolve; });
    asyncStorage.getItem.mockImplementationOnce(() => {
      didStartRead();
      return new Promise((resolve) => { resolveRead = resolve; });
    });

    const snapshotPromise = loadBudgetHydrationSnapshot(USER);
    await readStarted;
    const queuedWrite = enqueueMutation(USER, {
      id: "during-hydration-snapshot", userId: USER, createdAt: new Date().toISOString(),
      kind: "insert_transaction", payload: { id: "queued-during-snapshot" },
    });
    resolveRead(oldRaw);

    const snapshot = await snapshotPromise;
    await queuedWrite;
    expect(snapshot.queue.items).toEqual([]);
    expect((await loadBudgetQueue(USER)).items).toHaveLength(1);
    await expect(saveBudgetState(snapshot.state, { skipEmit: true })).rejects.toThrow("reload the latest state");
  });

  it("marks staged coverage stale when the history RPC rejects revision mismatch with SQLSTATE 40001", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    await beginHistoryStage(USER, 20, "7", WINDOW);
    rpc.mockResolvedValue({ data: null, error: { code: "40001", message: "budget history revision changed" } });
    await expect(readAndCommitHistoryPage(USER, 20, "7", {
      ...request(), pageSize: 100,
    })).rejects.toMatchObject({ code: "40001" });
    const state = await loadBudgetState(USER);
    expect(state.historyStage).toBeNull();
    expect(state.historyCoverage?.state).toBe("stale");
  });

  it("does not mutate the persisted stage when a late 40001 arrives after generation invalidation", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    await beginHistoryStage(USER, 21, "7", WINDOW);
    const before = await loadBudgetState(USER);
    let resolveRpc!: (result: unknown) => void;
    rpc.mockImplementation(() => new Promise((resolve) => { resolveRpc = resolve; }));
    const pending = readAndCommitHistoryPage(USER, 21, "7", { ...request(), pageSize: 100 });
    invalidateBudgetHistoryGeneration(USER);
    resolveRpc({ data: null, error: { code: "40001", message: "budget history revision changed" } });

    await expect(pending).rejects.toMatchObject({ code: "40001" });
    const after = await loadBudgetState(USER);
    expect(after.historyStage).toEqual(before.historyStage);
    expect(after.persistenceRevision).toBe(before.persistenceRevision);
  });

  it("prevents an in-flight page from restoring rows after local cache clear", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    await beginHistoryStage(USER, 17, "7", WINDOW);
    const { clearBudgetLocal } = require("../budgetStorage") as typeof import("../budgetStorage");
    await clearBudgetLocal(USER);
    await expect(commitHistoryStage(USER, 17, "7", {
      revision: "7", rows: [], nextCursor: null, hasMore: false, request: request(),
    }, null, null)).rejects.toThrow("superseded");
    const cleared = await loadBudgetState(USER);
    expect(cleared.transactions).toEqual([]);
    expect(cleared.historyStage).toBeNull();
  });

  it("rejects a pre-clear full-state snapshot after local data is cleared", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    const stale = await loadBudgetState(USER);
    const { clearBudgetLocal } = require("../budgetStorage") as typeof import("../budgetStorage");
    const cleared = await clearBudgetLocal(USER);
    expect(cleared.persistenceRevision).toBeGreaterThan(stale.persistenceRevision ?? 0);
    await expect(saveBudgetState(stale, { skipEmit: true })).rejects.toThrow("reload the latest state");
    expect((await loadBudgetState(USER)).transactions).toEqual([]);
  });

  it("keeps a delayed read's old snapshot revision so its later save fails CAS", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    const key = `@cediwise_budget_state:${USER}`;
    const oldRaw = storage.get(key)!;
    let resolveRead!: (value: string | null) => void;
    asyncStorage.getItem.mockImplementationOnce(() => new Promise((resolve) => { resolveRead = resolve; }));
    const delayedRead = loadBudgetState(USER);

    const latest = await loadBudgetState(USER);
    latest.prefs.paydayDay = 20;
    await saveBudgetState(latest, { skipEmit: true });
    resolveRead(oldRaw);

    const stale = await delayedRead;
    expect(stale.persistenceRevision).toBeLessThan((await loadBudgetState(USER)).persistenceRevision ?? 0);
    await expect(saveBudgetState(stale, { skipEmit: true })).rejects.toThrow("reload the latest state");
    expect((await loadBudgetState(USER)).prefs.paydayDay).toBe(20);
  });

  it("does not start a history scan inside an unfinished account outbox operation", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    let release!: () => void;
    const barrier = new Promise<void>((resolve) => { release = resolve; });
    let operationFinished = false;
    const operation = withBudgetHistoryOperationLock(USER, async () => {
      await barrier;
      operationFinished = true;
    });
    const start = beginHistoryStage(USER, 18, "7", WINDOW);
    await Promise.resolve();
    expect((await loadBudgetState(USER)).historyStage).toBeNull();
    release();
    await Promise.all([operation, start]);
    expect(operationFinished).toBe(true);
    expect((await loadBudgetState(USER)).historyStage?.generation).toBe(18);
  });

  it("marks completed coverage stale after a mutation acknowledgement even when no stage exists", async () => {
    const state = createEmptyBudgetState(USER);
    state.historyCoverage = { revision: "6", windowStart: WINDOW.windowStart, windowEnd: WINDOW.windowEnd, state: "complete" };
    storage.set(`@cediwise_budget_state:${USER}`, JSON.stringify(state));
    const { removeQueuedMutation } = require("../budgetStorage") as typeof import("../budgetStorage");
    await removeQueuedMutation(USER, "acknowledged-intent");
    expect((await loadBudgetState(USER)).historyCoverage?.state).toBe("stale");
  });

  it("rejects a page fetched for a different filter scope", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    await beginHistoryStage(USER, 13, "7", WINDOW);
    await expect(commitHistoryStage(USER, 13, "7", {
      revision: "7", rows: [], nextCursor: null, hasMore: false,
      request: { ...request(), bucket: "needs" },
    }, null, null)).rejects.toThrow("active revision, window or cursor");
  });

  it("keeps the server's committed cycle when the history fill is suspended after the first page", async () => {
    // Regression: a cleared device committed the server cycle, then a failed page
    // fill rolled the staged setup back to the empty pre-hydrate state, losing it.
    const remote = createEmptyBudgetState(USER);
    remote.cycles = [{
      id: CYCLE, userId: USER, startDate: "2026-03-01", endDate: "2026-03-31", paydayDay: 25,
      needsPct: 0.4, wantsPct: 0.36, savingsPct: 0.24, createdAt: "2026-03-01T00:00:00.000Z",
    } as never];
    const local = createEmptyBudgetState(USER);
    await saveBudgetState(local, { skipEmit: true });
    const snapshot = await loadBudgetHydrationSnapshot(USER);
    activateBudgetHistoryGeneration(USER, 60);
    await initializeBudgetHistoryFirstPage(
      USER, 60, snapshot.state, snapshot.queue, remote,
      "7", WINDOW,
      { revision: "7", rows: [], nextCursor: { value: "c", id: "t" }, hasMore: true, request: request() },
      "replace",
    );
    expect((await loadBudgetState(USER)).cycles.map((c) => c.id)).toEqual([CYCLE]);

    await suspendHistoryStage(USER, 60, "7");
    expect((await loadBudgetState(USER)).cycles.map((c) => c.id)).toEqual([CYCLE]);
  });

  it("keeps the server's committed cycle when a new hydrate suspends the previous stage", async () => {
    const remote = createEmptyBudgetState(USER);
    remote.cycles = [{
      id: CYCLE, userId: USER, startDate: "2026-03-01", endDate: "2026-03-31", paydayDay: 25,
      needsPct: 0.4, wantsPct: 0.36, savingsPct: 0.24, createdAt: "2026-03-01T00:00:00.000Z",
    } as never];
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    const snapshot = await loadBudgetHydrationSnapshot(USER);
    activateBudgetHistoryGeneration(USER, 61);
    await initializeBudgetHistoryFirstPage(
      USER, 61, snapshot.state, snapshot.queue, remote, "7", WINDOW,
      { revision: "7", rows: [], nextCursor: { value: "c", id: "t" }, hasMore: true, request: request() },
      "replace",
    );
    await suspendStagedBudgetProjection(USER);
    expect((await loadBudgetState(USER)).cycles.map((c) => c.id)).toEqual([CYCLE]);
  });

  it("discards the staged snapshot when a page reports a different server revision", async () => {
    await saveBudgetState(createEmptyBudgetState(USER), { skipEmit: true });
    await beginHistoryStage(USER, 19, "7", WINDOW);
    await expect(commitHistoryStage(USER, 19, "7", {
      revision: "8", rows: [], nextCursor: null, hasMore: false, request: request(),
    }, null, null)).rejects.toThrow("revision changed");
    const state = await loadBudgetState(USER);
    expect(state.historyStage).toBeNull();
    expect(state.historyCoverage?.state).toBe("stale");
  });
});
