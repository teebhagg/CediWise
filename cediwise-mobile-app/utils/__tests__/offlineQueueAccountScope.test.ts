const storage = new Map<string, string>();

jest.mock("react-native", () => ({
  DeviceEventEmitter: { emit: jest.fn() },
}));

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => storage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      storage.set(key, value);
    }),
    multiRemove: jest.fn(async (keys: string[]) => {
      keys.forEach((key) => storage.delete(key));
    }),
  },
}));

import { enqueueMutation, loadBudgetQueue } from "../budgetStorage";
import { enqueueSMEMutation, loadSMEQueue } from "../smeStorage";

describe("offline mutation queue account scoping", () => {
  beforeEach(() => storage.clear());

  const mutation = (id: string, userId: string) => ({
    id,
    userId,
    kind: "insert_transaction" as const,
    payload: { id, user_id: userId },
    createdAt: "2026-11-28T00:00:00.000Z",
  });

  it("keeps budget mutations isolated by account and restores them when that account returns", async () => {
    await enqueueMutation("account-a", mutation("a1", "account-a"));
    await enqueueMutation("account-b", mutation("b1", "account-b"));

    expect((await loadBudgetQueue("account-a")).items.map((item) => item.id)).toEqual(["a1"]);
    expect((await loadBudgetQueue("account-b")).items.map((item) => item.id)).toEqual(["b1"]);
    expect((await loadBudgetQueue("account-a")).items.map((item) => item.id)).toEqual(["a1"]);
  });

  it("keeps SME mutations isolated by account and restores them when that account returns", async () => {
    await enqueueSMEMutation("account-a", mutation("a1", "account-a"));
    await enqueueSMEMutation("account-b", mutation("b1", "account-b"));

    expect((await loadSMEQueue("account-a")).items.map((item) => item.id)).toEqual(["a1"]);
    expect((await loadSMEQueue("account-b")).items.map((item) => item.id)).toEqual(["b1"]);
    expect((await loadSMEQueue("account-a")).items.map((item) => item.id)).toEqual(["a1"]);
  });
});
