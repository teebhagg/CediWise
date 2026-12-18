import { loadBudgetQueue } from "../budgetStorage";
import { enqueueOutboxMutation } from "../offlineOutbox";

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

describe("loadBudgetQueue single-flight", () => {
  it("shares one read between concurrent callers with no write between them", async () => {
    const a = loadBudgetQueue("single-flight-user");
    const b = loadBudgetQueue("single-flight-user");
    expect(b).toBe(a);
    await a;
  });

  it("does not share a read that started before a write the caller depends on", async () => {
    const before = loadBudgetQueue("single-flight-user-2");
    await enqueueOutboxMutation<any>("single-flight-user-2", {
      id: "x1",
      userId: "single-flight-user-2",
      createdAt: new Date().toISOString(),
      kind: "insert_transaction",
      domain: "budget",
      payload: {},
    } as any);
    const after = loadBudgetQueue("single-flight-user-2");
    expect(after).not.toBe(before);
    const queue = await after;
    expect(queue.items.map((item) => item.id)).toContain("x1");
  });
});
