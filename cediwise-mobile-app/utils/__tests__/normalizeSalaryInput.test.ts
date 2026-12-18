import { normalizeSalaryInput } from "../normalizeSalaryInput";
import { parsePositiveGhsAmount } from "../parsePositiveGhsAmount";

describe("normalizeSalaryInput", () => {
  it("preserves malformed grouping for strict salary validation", () => {
    const input = normalizeSalaryInput("6,50", true);

    expect(input).toBe("6,50");
    expect(parsePositiveGhsAmount(input)).toBeNull();
  });

  it("keeps legacy formatting removal for forgiving inputs", () => {
    expect(normalizeSalaryInput("₵ 6,000.50")).toBe("6000.50");
  });
});
