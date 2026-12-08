import { hasBudgetAggregateMutation } from "../budgetAggregateMutations";
import type { BudgetMutation } from "@/types/budget";

const userId = "11111111-1111-4111-8111-111111111111";

function mutation(kind: BudgetMutation["kind"]): BudgetMutation {
  return {
    id: `${kind}-id`,
    userId,
    kind,
    payload: {
      cycle_id: "22222222-2222-4222-8222-222222222222",
      bucket: "needs",
      category_id: "33333333-3333-4333-8333-333333333333",
      occurred_at: "2026-12-07T12:00:00.000Z",
    },
    createdAt: "2026-12-07T12:00:00.000Z",
    retryCount: 0,
  };
}

describe("debt payment budget aggregate invalidation", () => {
  it("invalidates exact cycle totals for pending debt record and void operations", () => {
    expect(hasBudgetAggregateMutation([
      mutation("record_debt_payment"),
      mutation("void_debt_payment"),
    ])).toBe(true);
  });
});
