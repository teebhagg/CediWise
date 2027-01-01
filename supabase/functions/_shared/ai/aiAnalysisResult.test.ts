import { analysisInput, budgetFindings, completeAnalysis, usableAdvice } from "./aiAnalysisResult.ts";
import { cycleForecast, cycleShareOfPay } from "./aiContextFacts.ts";
import { analysisResponseSchema } from "./aiResponseValidation.ts";

const cycle = { start_date: "2026-12-01", end_date: "2026-12-31" };
const categories = [
  { id: "t", name: "Transport", bucket: "needs", limit_amount: 800 },
  { id: "g", name: "Groceries", bucket: "needs", limit_amount: 900 },
  { id: "s", name: "Savings", bucket: "savings", limit_amount: 2000 },
];
const build = (spent: [string, number][], over: { income?: number; done?: number; payments?: [string, number][]; debts?: { name: string; remaining_amount: number; monthly_payment: number }[] } = {}) => {
  const spentById = new Map(spent);
  const paymentsById = new Map(over.payments ?? []);
  const savings = { done: over.done ?? 0, goal: 2000 };
  const today = "2026-12-20";
  const forecast = cycleForecast({ cycle, today, categories, spentById, paymentsById, uncategorised: 0, income: over.income ?? 5000, savings });
  return { findings: budgetFindings({ cycle, today, categories, spentById, paymentsById, forecast, savings, debts: over.debts ?? [] }), forecast };
};
const text = (b: ReturnType<typeof build>) => b.findings.map((f) => `${f.t}|${f.ti}|${f.d}`).join("\n");
const has = (value: string, part: string) => { if (!value.includes(part)) throw new Error(`missing "${part}" in\n${value}`); };
const lacks = (value: string, part: string) => { if (value.includes(part)) throw new Error(`unexpected "${part}" in\n${value}`); };

Deno.test("facts: over a limit is an amount in cedis, never a percentage", () => {
  const t = text(build([["t", 892.86]]));
  has(t, "risk|Transport is over its limit|You have spent ₵892.86 of the ₵800.00 limit, which is ₵92.86 too much.");
  lacks(t, "%");
});

Deno.test("facts: being short of money comes first and nothing is called a win", () => {
  const t = text(build([["t", 3000], ["g", 2500]]));
  if (!t.startsWith("risk|Money may run out|At this pace you will be about ₵500.00 short")) throw new Error(t);
  lacks(t, "win|");
});

Deno.test("facts: a paid bill at its limit is fine; a habit close to its limit is not", () => {
  lacks(text(build([["t", 800]], { payments: [["t", 1]] })), "nearly");
  has(text(build([["t", 760]], { payments: [["t", 4]] })), "You have used 95% of the ₵800.00 limit, with ₵40.00 left for 12 days.");
});

Deno.test("facts: savings are described from the figures and debts without guessing what was paid", () => {
  has(text(build([["t", 100]], { done: 2000 })), "win|Savings goal reached");
  has(text(build([["t", 100]])), "You have put aside ₵0.00 of your ₵2,000.00 goal.");
  has(text(build([["t", 100]], { debts: [{ name: "Susu loan", remaining_amount: 300, monthly_payment: 50 }] })), "You owe ₵300.00 on Susu loan, with a minimum payment of ₵50.00 a month.");
});

Deno.test("advice with figures, judgements, claims about the person or products is dropped", () => {
  const bad = ["Set aside ₵200 now", "Save 10% more", "Put away fifty cedis", "You haven't paid your loan, so pay it", "You're managing well", "Buy treasury bills", "Borrow from a friend", "Use a loan app"];
  for (const a of bad) if (usableAdvice([{ n: 1, a, d: "easy" }], 1).length) throw new Error(`kept: ${a}`);
  if (usableAdvice([{ n: 1, a: "Share rides or combine errands into one trip.", d: "easy" }, { n: 9, a: "Cook at home.", d: "easy" }], 1).length !== 1) throw new Error("wrong items kept");
});

Deno.test("the result keeps the old shape and falls back to written advice when none is usable", () => {
  const b = build([["t", 892.86]]);
  const result = completeAnalysis([{ n: 1, a: "Cut ₵500", d: "easy" }], b.findings, b.forecast);
  analysisResponseSchema.parse(result);
  if (result.r.length < 1 || result.r.some((r) => /₵|\d/.test(r.a))) throw new Error(JSON.stringify(result.r));
  if (result.f.b !== b.forecast.endBalance || result.f.r !== b.forecast.risk) throw new Error("forecast changed");
  if (result.s !== b.findings[0].d) throw new Error(result.s);
});

Deno.test("money already spent is never offered as a saving", () => {
  const b = build([["t", 892.86]]);
  if (b.findings[0].saving !== 0) throw new Error(`${b.findings[0].saving}`);
});

Deno.test("the model gets the facts and memory only", () => {
  const input = analysisInput(build([["t", 100]]).findings, "# MEMORY.md\n- Goal: wedding");
  has(input, "1. "); has(input, "wedding"); lacks(input, "PAYE");
});

Deno.test("a month-long cycle holds one month's pay, as the Budget screen shows; shorter ones a share", () => {
  if (cycleShareOfPay(5000, 31) !== 5000 || cycleShareOfPay(5000, 28) !== 5000) throw new Error("month");
  if (Math.round(cycleShareOfPay(3044, 7)) !== 700 || Math.round(cycleShareOfPay(3044, 14)) !== 1400) throw new Error("part month");
});
