import {
  getExpenseMonthDateKey,
  getExpenseMonthPickerDateKey,
} from "../expenseMonthSelection";

describe("expense month picker date", () => {
  it("keeps the chosen day visible while selecting a month", () => {
    const chosenDay = new Date(2026, 11, 2);

    const dateKey = getExpenseMonthDateKey(chosenDay);

    expect(dateKey).toBe("2026-12-02");
    expect(getExpenseMonthPickerDateKey("2026-12", dateKey)).toBe("2026-12-02");
  });

  it("uses the first day when a saved date belongs to another month", () => {
    expect(getExpenseMonthPickerDateKey("2026-12", "2026-11-30")).toBe("2026-12-01");
  });

  it("formats local calendar dates across a year boundary", () => {
    expect(getExpenseMonthDateKey(new Date(2027, 0, 1))).toBe("2027-01-01");
  });
});
