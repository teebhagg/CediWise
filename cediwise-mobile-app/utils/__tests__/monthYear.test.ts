import { ALL_MONTHS, splitMonthKeys } from "../monthYear";

const months = ["2026-12", "2025-03", "2026-11"];

describe("month-year selection", () => {
  it("lists twelve months and only the years that have data", () => {
    expect(ALL_MONTHS).toHaveLength(12);
    expect(splitMonthKeys(months, "2026-11")).toEqual({ year: "2026", month: "11", years: ["2025", "2026"], hasData: true });
  });

  it("flags a month without expenses so it cannot be applied", () => {
    expect(splitMonthKeys(months, "2025-12").hasData).toBe(false);
  });
});
