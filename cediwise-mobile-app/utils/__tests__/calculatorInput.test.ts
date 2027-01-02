import { money, parseMonths, parsePercent } from "../calculatorInput";

it("accepts whole months within the limit, so a huge number cannot freeze the loan sums", () => {
  expect(parseMonths("12")).toBe(12);
  expect(parseMonths("600")).toBe(600);
  for (const typed of ["", "0", "601", "999999999", "1.5", "-3", "abc"]) expect(parseMonths(typed)).toBeNull();
});

it("reads percentages and shows a loss with a minus sign", () => {
  expect(parsePercent("30.5")).toBe(30.5);
  expect(parsePercent("0")).toBe(0);
  for (const typed of ["", "101", "-1", "1e9", "x"]) expect(parsePercent(typed)).toBeNull();
  expect(money(-1500)).toBe("−₵1,500.00");
});
