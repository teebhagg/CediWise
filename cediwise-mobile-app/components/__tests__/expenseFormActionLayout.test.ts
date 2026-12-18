import { getExpenseFormActionLayout } from "../expenseFormActionLayout";

describe("expense form action placement", () => {
  it("pins actions to the bottom when the keyboard is closed", () => {
    expect(getExpenseFormActionLayout(false)).toEqual({ marginTop: "auto" });
  });

  it("uses normal form spacing when the keyboard is open", () => {
    expect(getExpenseFormActionLayout(true)).toEqual({ marginTop: 16 });
  });
});
