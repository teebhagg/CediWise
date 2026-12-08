import { budgetHydrationAttemptKey } from "../budgetHydrationAttempt";
import { activateBudgetHistoryGeneration, invalidateBudgetHistoryGeneration } from "../budgetHistoryGeneration";
import { beforeEach } from "@jest/globals";

const coverage = (state: "partial" | "complete" | "stale") => ({
  revision: "12",
  windowStart: "",
  windowEnd: "",
  state,
});

describe("budgetHydrationAttemptKey", () => {
  it("asks for nothing while history is current", () => {
    expect(budgetHydrationAttemptKey("u", { historyCoverage: coverage("partial"), persistenceRevision: 1 })).toBeNull();
    expect(budgetHydrationAttemptKey("u", { historyCoverage: coverage("complete"), persistenceRevision: 1 })).toBeNull();
  });

  it("gives each later stale write a new attempt, and the same write only one", () => {
    const first = budgetHydrationAttemptKey("u", { historyCoverage: coverage("stale"), persistenceRevision: 2 });
    const repeat = budgetHydrationAttemptKey("u", { historyCoverage: coverage("stale"), persistenceRevision: 2 });
    const later = budgetHydrationAttemptKey("u", { historyCoverage: coverage("stale"), persistenceRevision: 5 });
    expect(first).not.toBeNull();
    expect(repeat).toBe(first);
    expect(later).not.toBe(first);
  });
});

describe("orphaned partial history", () => {
  const stage = (generation: number) => ({ generation, revision: "12" } as never);
  const partial = (historyStage: unknown) => ({
    historyCoverage: coverage("partial"), persistenceRevision: 3, historyStage,
  }) as never;

  beforeEach(() => invalidateBudgetHistoryGeneration());

  it("leaves a live partial fill alone", () => {
    activateBudgetHistoryGeneration("u", 7);
    expect(budgetHydrationAttemptKey("u", partial(stage(7)))).toBeNull();
  });

  it("retries an orphaned partial fill once per revision", () => {
    activateBudgetHistoryGeneration("u", 7);
    const orphan = partial(stage(2));
    expect(budgetHydrationAttemptKey("u", orphan)).toBe("u:3");
    expect(budgetHydrationAttemptKey("u", orphan)).toBe("u:3");
  });
});
