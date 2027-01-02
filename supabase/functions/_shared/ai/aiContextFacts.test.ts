import { cycleForecast, possibleSaving, shouldNudge, spendingFacts } from "./aiContextFacts.ts";

const cats = [
  { id: "t", name: "Transport", bucket: "needs", limit_amount: 780 },
  { id: "r", name: "Rent", bucket: "needs", limit_amount: 600 },
  { id: "g", name: "Groceries", bucket: "needs", limit_amount: 800 },
  { id: "d", name: "Dining Out", bucket: "wants", limit_amount: 400 },
  { id: "s", name: "Savings", bucket: "savings", limit_amount: 816.9 },
];
const spent = new Map([["t", 750], ["r", 600], ["g", 540], ["d", 450], ["s", 900]]);
const cycle = { start_date: "2026-12-15", end_date: "2027-01-14" };

Deno.test("works out shares, limits and pace so the model never has to", () => {
  const text = spendingFacts(cycle, "2026-12-30", cats, spent, { done: 200, goal: 816.9 }).join("\n");
  // Savings are not spending: shares are of 2,340, not 3,240.
  for (const part of ["Day 16 of 31", "52% of the cycle", "Transport 750.00 (32% of spending)", "Rent 600.00 (26% of spending)", "Groceries 540.00 (23% of spending)", "Savings pace: 24% of the goal, behind the cycle", "Over limit: Dining Out by ₵50.00", "Close to limit (85% or more used): Transport 96%, Rent 100%"]) {
    if (!text.includes(part)) throw new Error(`missing "${part}" in\n${text}`);
  }
  if (/Savings \d/.test(text)) throw new Error("savings listed as spending");
});

Deno.test("says nothing about spending before there is any", () => {
  const text = spendingFacts(cycle, "2026-12-15", cats, new Map(), { done: 0, goal: 0 }).join("\n");
  if (text.includes("Biggest") || text.includes("limit")) throw new Error(text);
});

const input = (over: Partial<Parameters<typeof cycleForecast>[0]> = {}) => ({
  cycle, today: "2026-12-30", categories: cats, spentById: spent,
  paymentsById: new Map([["t", 9], ["r", 1], ["g", 6], ["d", 5], ["s", 1]]),
  uncategorised: 0, income: 5_000, savings: { done: 200, goal: 816.9 }, ...over,
});

Deno.test("forecast: frequent spending follows its pace, one-off bills do not", () => {
  const f = cycleForecast(input());
  // Rent was paid once, so it stays 600. The rest runs at 750, 540 and 450 over 16 of 31 days.
  if (f.byCategory.get("r") !== 600) throw new Error(`rent ${f.byCategory.get("r")}`);
  if (f.byCategory.get("t") !== 1453.13) throw new Error(`transport ${f.byCategory.get("t")}`);
  if (f.spending !== 3971.26) throw new Error(`spending ${f.spending}`);
  if (f.savings !== 816.9 || f.endBalance !== 211.84 || f.risk !== "low") throw new Error(JSON.stringify([f.savings, f.endBalance, f.risk]));
});

Deno.test("forecast: warns when savings or income will not stretch", () => {
  const tight = cycleForecast(input({ income: 4_400 }));
  if (tight.risk !== "medium" || tight.savings !== 428.74 || tight.endBalance !== 0) throw new Error(JSON.stringify([tight.risk, tight.savings, tight.endBalance]));
  const short = cycleForecast(input({ income: 3_000 }));
  if (short.risk !== "high" || short.endBalance >= 0) throw new Error(JSON.stringify([short.risk, short.endBalance]));
});

Deno.test("forecast: the first days use the plan, not a wild pace", () => {
  const f = cycleForecast(input({ today: "2026-12-16", spentById: new Map([["t", 120]]), paymentsById: new Map([["t", 4]]) }));
  if (f.byCategory.get("t") !== 780) throw new Error(`transport ${f.byCategory.get("t")}`);
});

Deno.test("savings on offer are what gets a category back to its limit, or nothing", () => {
  const f = cycleForecast(input());
  if (possibleSaving("transport", cats, f, spent) !== 673.13) throw new Error(`${possibleSaving("transport", cats, f, spent)}`);
  if (possibleSaving("Rent", cats, f, spent) !== 0 || possibleSaving("Unknown", cats, f, spent) !== 0) throw new Error("made up a saving");
});

Deno.test("nudges only for a reason found in the figures", () => {
  const f = cycleForecast(input());
  if (!shouldNudge(cats, spent, f, cycle, "2026-12-30")) throw new Error("over a limit should nudge");
  const calm = new Map([["t", 100], ["g", 100]]);
  const quiet = cycleForecast(input({ spentById: calm }));
  if (shouldNudge(cats, calm, quiet, cycle, "2026-12-30")) throw new Error("no reason to nudge");
  if (shouldNudge(cats, new Map([["r", 600]]), quiet, cycle, "2026-12-30")) throw new Error("a paid bill at its limit is fine");
});

Deno.test("forecast: a goal with fractions of a pesewa still counts as reached", () => {
  const f = cycleForecast(input({ savings: { done: 0, goal: 816.9034 } }));
  if (f.risk !== "low" || f.savings !== 816.9) throw new Error(JSON.stringify([f.risk, f.savings]));
});
