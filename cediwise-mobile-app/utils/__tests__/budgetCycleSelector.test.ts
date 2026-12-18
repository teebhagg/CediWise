import type { BudgetCycle } from "../../types/budget";
import { selectActiveBudgetCycle } from "../budgetCycleSelector";

const cycle = (id: string, startDate: string, endDate: string) => ({
  id,
  startDate,
  endDate,
} as BudgetCycle);

describe("selectActiveBudgetCycle", () => {
  it("chooses the period containing the supplied Accra calendar date", () => {
    expect(selectActiveBudgetCycle([
      cycle("past", "2026-11-01", "2026-11-30"),
      cycle("future", "2026-12-20", "2027-01-19"),
      cycle("current", "2026-12-01", "2026-12-19"),
    ], "2026-12-07")?.id).toBe("current");
  });

  it("uses the nearest past period during a gap rather than a saved future period", () => {
    expect(selectActiveBudgetCycle([
      cycle("past", "2026-11-01", "2026-11-30"),
      cycle("future", "2026-12-20", "2027-01-19"),
    ], "2026-12-07")?.id).toBe("past");
  });
});
