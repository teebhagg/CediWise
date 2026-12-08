import { computeCashFlowProjection } from "../cashFlow";
import { recurringEndDateError, recurringStatus } from "../recurringHelpers";

const base = { isActive: true, startDate: "2026-01-10", endDate: null as string | null };
const today = new Date("2026-06-15T12:00:00Z");

describe("recurring edge cases", () => {
  it("rejects an end date before the start date (the database would refuse it)", () => {
    expect(recurringEndDateError("2026-01-09", "2026-01-10")).toMatch(/start/i);
    expect(recurringEndDateError("2026-01-10", "2026-01-10")).toBeNull();
    expect(recurringEndDateError(null, "2026-01-10")).toBeNull();
  });

  it("gives every row a status so none can disappear", () => {
    expect(recurringStatus(base, today)).toBe("active");
    expect(recurringStatus({ ...base, endDate: "2026-06-15" }, today)).toBe("active");
    expect(recurringStatus({ ...base, endDate: "2026-06-14" }, today)).toBe("ended");
    expect(recurringStatus({ ...base, isActive: false, endDate: "2026-06-14" }, today)).toBe("ended");
    expect(recurringStatus({ ...base, isActive: false }, today)).toBe("paused");
    expect(recurringStatus({ ...base, startDate: "2026-07-01" }, today)).toBe("upcoming");
  });

  it("leaves ended commitments out of the cash-flow burn rate", () => {
    const start = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
    const run = (endDate: string | null) =>
      computeCashFlowProjection(1000, [], [{ amount: 300, frequency: "monthly", ...base, endDate }], start).dailyBurnRate;
    expect(run(null)).toBeCloseTo(10, 5);
    expect(run("2026-01-31")).toBe(0);
  });
});
