import { z } from "https://esm.sh/zod@3.23.8";
import { type CycleForecast, HABIT_PAYMENTS, possibleSaving } from "./aiContextFacts.ts";
import type { AnalysisResponse } from "./aiResponseValidation.ts";

type Category = { id: string; name: string; bucket: string; limit_amount: number };
export type Finding = {
  t: "risk" | "trend" | "win";
  ti: string;
  d: string;
  /** Category name, or "". */
  c: string;
  /** What acting on it can still save. Zero when there is no honest figure. */
  saving: number;
  heading: number;
  /** Used when the model gives no usable advice. */
  tip: string;
};

const cedis = (value: number) => `₵${value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const cents = (value: number) => Math.round(value * 100) / 100;
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

/**
 * Every factual sentence in AI Insights. The model got these wrong too often (an amount read as a percentage,
 * savings counted as spending, a payment called missed), so it only suggests what to do about them.
 */
export function budgetFindings(input: {
  cycle: { start_date: string; end_date: string };
  today: string;
  categories: Category[];
  spentById: Map<string, number>;
  paymentsById: Map<string, number>;
  forecast: CycleForecast;
  savings: { done: number; goal: number };
  debts: { name: string; remaining_amount: number; monthly_payment: number }[];
  payVaries?: boolean;
}): Finding[] {
  const { cycle, forecast } = input;
  const days = dayNumber(cycle.end_date) - dayNumber(cycle.start_date) + 1;
  const daysLeft = Math.max(0, Math.min(days, dayNumber(cycle.end_date) - dayNumber(input.today) + 1));
  const rows = input.categories
    .filter((c) => c.bucket !== "savings")
    .map((c) => ({
      name: c.name,
      limit: Number(c.limit_amount) || 0,
      spent: cents(input.spentById.get(c.id) ?? 0),
      habit: (input.paymentsById.get(c.id) ?? 0) >= HABIT_PAYMENTS,
      saving: possibleSaving(c.name, input.categories, forecast, input.spentById),
    }))
    .filter((c) => c.spent > 0)
    .sort((a, b) => b.spent - a.spent);

  const found: Finding[] = [];
  const add = (t: Finding["t"], ti: string, d: string, tip: string, extra: Partial<Finding> = {}) =>
    found.push({ t, ti, d, tip, c: "", saving: 0, heading: 0, ...extra });

  if (forecast.risk === "high") {
    add("risk", "Money may run out", `At this pace you will be about ${cedis(-forecast.endBalance)} short by the end of this budget.`, `Pause anything that can wait until ${input.payVaries ? "your next payment arrives" : "after payday"}.`);
  }

  const over = rows.filter((c) => c.limit > 0 && c.spent > c.limit).sort((a, b) => b.spent - b.limit - (a.spent - a.limit));
  for (const c of over.slice(0, 2)) {
    add("risk", `${c.name} is over its limit`, `You have spent ${cedis(c.spent)} of the ${cedis(c.limit)} limit, which is ${cedis(c.spent - c.limit)} too much.`,
      `Hold back on ${c.name} until the next budget starts, or move money to it from a category with room.`, { c: c.name, saving: c.saving });
  }

  const close = rows.filter((c) => c.limit > 0 && c.spent <= c.limit && c.habit && c.spent / c.limit >= 0.85)
    .sort((a, b) => b.spent / b.limit - a.spent / a.limit)[0];
  if (close) {
    add("risk", `${close.name} is nearly used up`, `You have used ${Math.floor((close.spent / close.limit) * 100)}% of the ${cedis(close.limit)} limit, with ${cedis(close.limit - close.spent)} left for ${daysLeft} ${daysLeft === 1 ? "day" : "days"}.`,
      `Plan what is left for ${close.name} so it lasts until the next budget.`, { c: close.name, saving: close.saving, heading: close.saving });
  }

  const done = cents(input.savings.done);
  const goal = cents(input.savings.goal);
  const savingsName = input.categories.find((c) => c.bucket === "savings")?.name ?? "";
  if (goal > 0) {
    const room = cents(forecast.savings - done);
    const so = `You have put aside ${cedis(done)} of your ${cedis(goal)} goal.`;
    if (done >= goal) add("win", "Savings goal reached", `You have put aside ${cedis(done)}, your full goal for this budget.`, "Leave your savings untouched until you need them for your goal.", { c: savingsName });
    else if (room > 0) add("trend", "Room to save more", `${so} If you keep to your limits, there is room for about ${cedis(room)} more.`, "Move money to savings now, before it gets spent.", { c: savingsName });
    else add("risk", "No room left to save", `${so} At this pace there is nothing left to add.`, "Trim one thing you can do without and put that money aside.", { c: savingsName });
  }

  const debts = input.debts.filter((d) => Number(d.remaining_amount) > 0);
  if (debts.length) {
    const sum = (key: "remaining_amount" | "monthly_payment") => debts.reduce((total, d) => total + (Number(d[key]) || 0), 0);
    const minimum = sum("monthly_payment");
    add("trend", "Debt to plan for", `You owe ${cedis(sum("remaining_amount"))} ${debts.length === 1 ? `on ${debts[0].name}` : `across ${debts.length} debts`}${minimum > 0 ? `, with ${debts.length === 1 ? "a minimum payment" : "minimum payments"} of ${cedis(minimum)} a month` : ""}.`,
      "Set your debt payment aside as soon as you are paid.");
  }

  if (!over.length && !close && forecast.risk !== "high") {
    if (rows.length) add("win", "Within your limits", `Every category is within its limit. ${rows[0].name} is your biggest spending, at ${cedis(rows[0].spent)}.`, "Keep logging expenses so your limits stay accurate.");
    else add("trend", "Nothing spent yet", "No spending is logged in this budget yet.", "Log each expense as it happens so your budget stays accurate.");
  }
  return found.slice(0, 5);
}

export const analysisDraftSchema = z.object({
  r: z.array(z.object({ n: z.number(), a: z.string(), d: z.enum(["easy", "medium", "hard"]).catch("medium") })).max(6),
});
type Advice = z.infer<typeof analysisDraftSchema>["r"];

/** Figures, judgements about the person, and money products. Any of these can be wrong or harmful, so the line is dropped. */
const NOT_ALLOWED = [
  /\d|₵|%|\bghs\b|\bcedis?\b|\bper ?cent\b/i,
  /\b(you|you've|you're|your \w+) (have|has|are|is|were|was|had|spent|saved|paid|owe|did|didn't|haven't|aren't|managed)\b|\byou(['’](re|ve))\b/i,
  /\b(invest\w*|treasury|t-?bills?|bonds?|shares|stocks|crypto\w*|bitcoin|forex|borrow\w*|loan apps?|new loan|overdraft|bet|betting)\b/i,
];

export function usableAdvice(advice: Advice, findings: number): Advice {
  const seen = new Set<string>();
  return advice.filter((item) => {
    const text = item.a.trim();
    if (!Number.isInteger(item.n) || item.n < 1 || item.n > findings || text.length < 8 || text.length > 160) return false;
    if (NOT_ALLOWED.some((rule) => rule.test(text)) || seen.has(text.toLowerCase())) return false;
    seen.add(text.toLowerCase());
    return true;
  }).slice(0, 3);
}

/** All the model is shown: the facts and what the person told CediWise. */
export const analysisInput = (findings: Finding[], memory: string) =>
  `FACTS\n${findings.map((f, i) => `${i + 1}. ${f.ti}: ${f.d}`).join("\n")}\n\n${memory}`;

const CLOSING = {
  high: "Small cuts now will make the gap smaller.",
  medium: "Spending a little less now leaves more for your savings goal.",
  low: "Your income covers the rest of this budget.",
};

export function completeAnalysis(advice: Advice, findings: Finding[], forecast: CycleForecast): AnalysisResponse {
  const usable = usableAdvice(advice, findings.length);
  const chosen = usable.length
    ? usable.map((item) => ({ a: item.a.trim(), d: item.d, g: findings[item.n - 1].saving }))
    : findings.slice(0, 2).map((f) => ({ a: f.tip, d: "easy" as const, g: f.saving }));
  return {
    s: findings[0]?.d ?? "",
    i: findings.map((f) => ({ t: f.t, ti: f.ti, d: f.d, c: f.c, cf: 1, g: f.heading })),
    f: { b: forecast.endBalance, s: forecast.savings, r: forecast.risk },
    r: chosen,
    h: CLOSING[forecast.risk],
  };
}
