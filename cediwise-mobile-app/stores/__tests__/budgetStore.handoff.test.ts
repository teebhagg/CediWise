import { enqueueMutation } from "../../utils/budgetStorage";
import { useBudgetStore } from "../budgetStore";

describe("batch draft handoff", () => {
  const userId = "expense-handoff-test-user";

  it("completes a draft that is queued but not yet in the loaded state", async () => {
    await useBudgetStore.getState().initForUser(userId, { force: true });
    await useBudgetStore.getState().addToDraftBatch({ amount: 10, bucket: "needs" });
    const [{ tempId }] = useBudgetStore.getState().getDraftBatchTransactions();
    const release = await useBudgetStore.getState().beginBatchHandoff(userId);
    await expect(useBudgetStore.getState().completeBatchDraft(tempId, userId)).rejects.toThrow("not safely saved");
    await enqueueMutation(userId, {
      id: "queued-draft", userId, createdAt: new Date().toISOString(),
      kind: "insert_transaction", payload: { id: tempId, user_id: userId },
    });
    await useBudgetStore.getState().completeBatchDraft(tempId, userId);
    release();
    expect(useBudgetStore.getState().getDraftBatchTransactions()).toHaveLength(0);
  });
});
