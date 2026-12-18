import { parsePositiveGhsAmount } from "../parsePositiveGhsAmount";

describe("parsePositiveGhsAmount", () => {
  it.each([
    ["6000", 6000],
    ["6000.5", 6000.5],
    ["6,000.50", 6000.5],
    [" ₵ 6,000.50 ", 6000.5],
  ])("parses valid positive GHS amounts: %s", (value, expected) => {
    expect(parsePositiveGhsAmount(value)).toBe(expected);
  });

  it.each([
    "",
    "0",
    "-100",
    "6000.50.2",
    "6000.500",
    "6,0,00",
    "Infinity",
    "12abc",
  ])("rejects invalid or non-positive amounts: %s", (value) => {
    expect(parsePositiveGhsAmount(value)).toBeNull();
  });
});
