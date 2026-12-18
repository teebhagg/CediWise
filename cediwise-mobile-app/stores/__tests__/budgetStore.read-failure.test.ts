/** @jest-environment node */
import { useBudgetStore } from "../budgetStore";

const mockState = jest.fn();
const mockQueue = jest.fn();
const mockDrafts = jest.fn();
jest.mock("@/utils/budgetStorage", () => ({
  BUDGET_CHANGED_EVENT: "cediwise_budget_changed",
  loadBudgetBatchDrafts: (...args: unknown[]) => mockDrafts(...args),
  loadBudgetState: (...args: unknown[]) => mockState(...args),
  loadBudgetQueue: (...args: unknown[]) => mockQueue(...args),
  saveBudgetBatchDrafts: jest.fn().mockResolvedValue(undefined),
  saveBudgetState: jest.fn(),
}));

const budget = { userId: "a", version: 1 as const, prefs: {}, incomeSources: [], cycles: [], categories: [], transactions: [], updatedAt: "" };
const queue = { userId: "a", version: 1, items: [{ id: "pending" }], updatedAt: "" };

beforeEach(() => {
  jest.resetAllMocks();
  mockDrafts.mockResolvedValue([]);
  useBudgetStore.setState({ userId: "a", state: budget, queue: queue as never, isLoading: false });
});

test("a failed reload retains the last known budget and pending queue, and retry clears the error", async () => {
  mockState.mockRejectedValueOnce(new Error("disk unavailable")).mockResolvedValueOnce(budget);
  mockQueue.mockResolvedValue(queue);
  await useBudgetStore.getState().reload();
  expect(useBudgetStore.getState()).toMatchObject({ state: budget, queue, loadError: true });
  await useBudgetStore.getState().reload();
  expect(useBudgetStore.getState()).toMatchObject({ state: budget, queue, loadError: false });
});

test("a failed account switch does not expose the previous account's data", async () => {
  mockState.mockRejectedValue(new Error("disk unavailable"));
  mockQueue.mockResolvedValue(queue);
  await useBudgetStore.getState().initForUser("b");
  expect(useBudgetStore.getState()).toMatchObject({ userId: "b", state: null, queue: null, loadError: true });
});
