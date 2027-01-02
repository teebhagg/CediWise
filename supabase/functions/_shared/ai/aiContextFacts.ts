type Category = { id: string; name: string; bucket: string; limit_amount: number };

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

/** Shares, pace and limits worked out in code. The model is told to quote these, because its own percentages were wrong. */
export function spendingFacts(
  cycle: { start_date: string; end_date: string },
  today: string,
  categories: Category[],
  spentById: Map<string, number>,
  savings: { done: number; goal: number },
): string[] {
  const days = dayNumber(cycle.end_date) - dayNumber(cycle.start_date) + 1;
  const day = Math.min(days, Math.max(1, dayNumber(today) - dayNumber(cycle.start_date) + 1));
  const lines = [`Day ${day} of ${days} (${Math.round((day / days) * 100)}% of the cycle)`];
  if (savings.goal > 0) {
    const saved = savings.done / savings.goal;
    lines.push(`Savings pace: ${Math.floor(saved * 100)}% of the goal, ${saved >= 1 ? "goal reached" : saved >= day / days ? "on or ahead of the cycle" : "behind the cycle"}`);
  }

  // Money put into savings is not spending.
  const spending = categories
    .filter((c) => c.bucket !== "savings")
    .map((c) => ({ name: c.name, spent: spentById.get(c.id) ?? 0, limit: Number(c.limit_amount) || 0 }))
    .filter((c) => c.spent > 0)
    .sort((a, b) => b.spent - a.spent);
  const total = spending.reduce((sum, c) => sum + c.spent, 0);
  if (total <= 0) return lines;

  lines.push(`Biggest spending: ${spending.slice(0, 3).map((c) => `${c.name} ${c.spent.toFixed(2)} (${Math.round((c.spent / total) * 100)}% of spending)`).join(", ")}`);
  const over = spending.filter((c) => c.limit > 0 && c.spent > c.limit);
  if (over.length) lines.push(`Over limit: ${over.map((c) => `${c.name} by ₵${(c.spent - c.limit).toFixed(2)}`).join(", ")}`);
  const close = spending.filter((c) => c.limit > 0 && c.spent <= c.limit && c.spent / c.limit >= 0.85);
  if (close.length) lines.push(`Close to limit (85% or more used): ${close.map((c) => `${c.name} ${Math.floor((c.spent / c.limit) * 100)}%`).join(", ")}`);
  return lines;
}

export type CycleForecast = {
  spending: number;
  savings: number;
  endBalance: number;
  risk: "low" | "medium" | "high";
  byCategory: Map<string, number>;
};

const cents = (value: number) => Math.round(value * 100) / 100;
/** Fewer payments than this looks like a bill, not a habit. */
export const HABIT_PAYMENTS = 3;
/** Before this day a pace is mostly noise. */
const EARLIEST_PACE_DAY = 4;

/**
 * Where the cycle ends if nothing changes. Categories used often continue at their pace; bills and the first
 * days use the plan. Savings get whatever income is left, up to the goal.
 */
export function cycleForecast(input: {
  cycle: { start_date: string; end_date: string };
  today: string;
  categories: Category[];
  spentById: Map<string, number>;
  paymentsById: Map<string, number>;
  uncategorised: number;
  income: number;
  savings: { done: number; goal: number };
}): CycleForecast {
  const days = dayNumber(input.cycle.end_date) - dayNumber(input.cycle.start_date) + 1;
  const day = Math.min(days, Math.max(1, dayNumber(input.today) - dayNumber(input.cycle.start_date) + 1));
  const byCategory = new Map<string, number>();
  for (const category of input.categories) {
    if (category.bucket === "savings") continue;
    const spent = input.spentById.get(category.id) ?? 0;
    const habit = (input.paymentsById.get(category.id) ?? 0) >= HABIT_PAYMENTS && day >= EARLIEST_PACE_DAY;
    byCategory.set(category.id, cents(habit ? (spent / day) * days : Math.max(spent, Number(category.limit_amount) || 0)));
  }
  const spending = cents([...byCategory.values()].reduce((sum, value) => sum + value, input.uncategorised));
  const left = input.income - spending;
  const done = cents(input.savings.done);
  const goal = cents(input.savings.goal);
  const savings = cents(Math.max(done, Math.min(Math.max(done, goal), left)));
  const endBalance = cents(left - savings);
  return { spending, savings, endBalance, risk: endBalance < 0 ? "high" : savings < goal ? "medium" : "low", byCategory };
}

/**
 * Pay that belongs to one budget. A month-long one holds one month's pay, as the Budget screen shows;
 * weekly and two-weekly ones hold their share of a month.
 */
export const cycleShareOfPay = (monthlyPay: number, days: number) => days >= 28 && days <= 31 ? monthlyPay : monthlyPay * days / 30.44;

/** What can still be saved by returning to a limit. Money already spent is gone, so it never counts. */
export function possibleSaving(name: string, categories: Category[], forecast: CycleForecast, spentById: Map<string, number>): number {
  const wanted = name.trim().toLowerCase();
  const category = categories.find((c) => c.name.trim().toLowerCase() === wanted);
  if (!category || !(Number(category.limit_amount) > 0)) return 0;
  const projected = forecast.byCategory.get(category.id) ?? 0;
  return cents(Math.max(0, projected - Math.max(Number(category.limit_amount), spentById.get(category.id) ?? 0)));
}

/** A check-in is worth sending when a limit is passed, nearly used well before the end, or money will run out. */
export function shouldNudge(
  categories: Category[],
  spentById: Map<string, number>,
  forecast: CycleForecast,
  cycle: { start_date: string; end_date: string },
  today: string,
): boolean {
  if (spentById.size === 0) return false;
  if (forecast.risk === "high") return true;
  const days = dayNumber(cycle.end_date) - dayNumber(cycle.start_date) + 1;
  const gone = (dayNumber(today) - dayNumber(cycle.start_date) + 1) / days;
  return categories.some((c) => {
    const limit = Number(c.limit_amount) || 0;
    if (c.bucket === "savings" || limit <= 0) return false;
    const spent = spentById.get(c.id) ?? 0;
    if (spent > limit) return true;
    return gone < 0.7 && spent / limit >= 0.85 && (forecast.byCategory.get(c.id) ?? 0) > limit;
  });
}
