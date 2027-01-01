import { findVariableMonth, fundedLimits, variableIncomeLines } from "./aiVariableIncome.ts";

const state = { months: [{
  cycle_id: "a", plan_income: 1500, cycle_income: 900, carried_in: 400, carried_in_unconfirmed: true, received: 500, available: 900, left_now: 650,
}] };
const split = { needs_pct: 0.5, wants_pct: 0.3, savings_pct: 0.2 };

Deno.test("finds the month being asked about, and nothing for fixed pay", () => {
  if (findVariableMonth(state, "a")?.available !== 900) throw new Error("wrong month");
  if (findVariableMonth(state, "b") !== null || findVariableMonth(null, "a") !== null) throw new Error("should be empty");
});

Deno.test("needs are paid for first when money is short", () => {
  const limits = fundedLimits(findVariableMonth(state, "a")!, split);
  if (limits.needs !== 750 || limits.wants !== 90 || limits.savings !== 60) throw new Error(JSON.stringify(limits));
});

Deno.test("the AI is told the money left, not a salary", () => {
  const text = variableIncomeLines(findVariableMonth(state, "a")!).join("\n");
  if (!text.includes("Money left now:650.00") || !text.includes("unconfirmed") || text.includes("Take-home")) throw new Error(text);
});
