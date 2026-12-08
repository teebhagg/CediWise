const mockStore = new Map<string, string>();
const tick = () => new Promise((resolve) => setTimeout(resolve, 1));
jest.mock("react-native", () => ({ DeviceEventEmitter: { emit: jest.fn() } }));
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => {
      await tick();
      return mockStore.get(key) ?? null;
    }),
    setItem: jest.fn(async (key: string, value: string) => {
      await tick();
      mockStore.set(key, value);
    }),
  },
}));

const { enqueueMutation, loadBudgetQueue, removeQueuedMutation } =
  require("../budgetStorage") as typeof import("../budgetStorage");

const mutation = (id: string) => ({
  id,
  userId: "u",
  createdAt: "2026-11-27T00:00:00Z",
  kind: "insert_transaction" as const,
  payload: {},
});

describe("budget queue writes", () => {
  it("keeps both changes when a sync removes one item as another is added", async () => {
    await enqueueMutation("u", mutation("first"));

    await Promise.all([
      removeQueuedMutation("u", "first"),
      enqueueMutation("u", mutation("second")),
      enqueueMutation("u", mutation("third")),
    ]);

    const ids = (await loadBudgetQueue("u")).items.map((item) => item.id);
    expect(ids.sort()).toEqual(["second", "third"]);
  });
});
