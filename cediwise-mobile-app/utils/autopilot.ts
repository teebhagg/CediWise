import moment from "moment";

import type { BudgetEngineMode, RecurringExpense } from "@/types/budget";
import type { AutomaticChange } from "@/utils/automaticChanges";
import { addDateDays, getRecurringDates } from "@/utils/cashFlow";
import { formatCurrency } from "@/utils/formatCurrency";
import { toLocalDateYmd } from "@/utils/recurringHelpers";

export type AutopilotState = "on" | "partly" | "off";

/** Worked out from its two parts, so the main switch can never disagree with them. */
export function autopilotState({ mode, logsBills, paid }: { mode: BudgetEngineMode; logsBills: boolean; paid: boolean }): AutopilotState {
  const parts = [mode === "auto_apply_safe_rules", paid && logsBills];
  return parts.every(Boolean) ? "on" : parts.some(Boolean) ? "partly" : "off";
}

/** The next bill after today, up to 45 days ahead. Today's has its own card or is already logged. */
export function nextBill(bills: readonly RecurringExpense[], now: Date): { name: string; date: string } | null {
  const today = toLocalDateYmd(now);
  const coming = bills.flatMap((bill) => {
    const [date] = getRecurringDates(bill, addDateDays(today, 1), addDateDays(today, 45));
    return date ? [{ name: bill.name, date }] : [];
  });
  return coming.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name))[0] ?? null;
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** What was done in the last full week, Monday to Sunday. Null when nothing was, or it was all undone. */
export function weeklyRecap(changes: readonly AutomaticChange[], bills: readonly RecurringExpense[], now: Date) {
  const monday = moment(now).startOf("isoWeek");
  const start = monday.clone().subtract(7, "days");
  const done = changes.filter((change) => !change.undone && moment(change.at).isBetween(start, monday, undefined, "[)"));
  if (done.length === 0) return null;
  const logged = done.flatMap((change) => (change.kind === "bill" ? [change.item.amount] : []));
  const cycles = done.flatMap((change) => (change.kind === "rollover" ? [change.item.amount] : []));
  const saved = cycles.reduce((sum, amount) => sum + amount, 0);
  // A new cycle that also recorded savings is two things, as the lines below show.
  const things = done.length + cycles.filter((amount) => amount > 0).length;
  const next = nextBill(bills, now);
  return {
    week: start.format("YYYY-MM-DD"),
    title: `Autopilot did ${count(things, "thing")} last week`,
    body: [
      logged.length > 0 ? `Logged ${count(logged.length, "bill")}, ₵${formatCurrency(logged.reduce((sum, amount) => sum + amount, 0))}` : null,
      cycles.length > 0 ? "Started your new budget cycle" : null,
      saved > 0 ? `Recorded ₵${formatCurrency(saved)} as savings` : null,
    ].filter(Boolean).join("\n"),
    note: next ? `Next bill: ${next.name}, ${moment(next.date).format("D MMMM")}.` : null,
  };
}

/** Next Monday at 9:00, when something done this week will be in the recap. */
export function recapReminder(changes: readonly AutomaticChange[], now: Date) {
  const monday = moment(now).startOf("isoWeek");
  if (!changes.some((change) => !change.undone && moment(change.at).isSameOrAfter(monday))) return null;
  return {
    title: "Your week on Autopilot", body: "See what was done for you last week.", deepLink: "/budget",
    date: monday.add(7, "days").hour(9).toDate(),
  };
}
