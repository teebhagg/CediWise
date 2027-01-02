import moment from "moment";

import type { LoggedBill } from "@/stores/automationStore";
import type { CycleRollover } from "@/utils/budgetCycleAutoRollover";
import { formatCurrency } from "@/utils/formatCurrency";

const day = (date: string) => moment(date).format("D MMM");

export type AutomaticChange =
  | { kind: "rollover"; at: string; title: string; why: string; undone: boolean; canUndo: boolean; item: CycleRollover }
  | { kind: "bill"; at: string; title: string; why: string; undone: boolean; canUndo: boolean; item: LoggedBill };

/** Everything the app did by itself, newest first, with the reason in plain words. */
export function listAutomaticChanges(rollovers: readonly CycleRollover[], bills: readonly LoggedBill[]): AutomaticChange[] {
  return [
    ...rollovers.map((item): AutomaticChange => ({
      kind: "rollover", item, at: item.recordedAt, undone: item.undoneAt !== null, canUndo: item.canUndo,
      title: item.amount > 0 ? `Added ₵${formatCurrency(item.amount)} to Savings` : "Started a new budget cycle",
      why: item.nothingLogged
        ? `Nothing was logged from ${day(item.sourceStart)} to ${day(item.sourceEnd)}, so nothing was added to Savings.`
        : item.amount > 0
          ? `Left over from ${day(item.sourceStart)} to ${day(item.sourceEnd)}.`
          : `Nothing was left over from ${day(item.sourceStart)} to ${day(item.sourceEnd)}.`,
    })),
    ...bills.map((item): AutomaticChange => ({
      kind: "bill", item, at: item.loggedAt, undone: item.undone, canUndo: !item.undone,
      title: `Logged ${item.name}, ₵${formatCurrency(item.amount)}`,
      why: `This bill was due on ${day(item.date)}.`,
    })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** What to tell someone who has not seen the latest changes yet, or null when there is nothing new. */
export function unseenChanges(changes: readonly AutomaticChange[], seenUntil: string | null, now: Date) {
  const since = Math.max(seenUntil ? Date.parse(seenUntil) : 0, now.getTime() - 30 * 86_400_000);
  const unseen = changes.filter((change) => Date.parse(change.at) > since && !change.undone);
  if (unseen.length === 0) return null;
  return {
    title: unseen.length === 1 ? unseen[0].title : `${unseen.length} things were done for you`,
    body: unseen.length === 1 ? unseen[0].why : unseen.slice(0, 3).map((change) => change.title).join("\n"),
    // The amount is a note in the budget, and people must not think the app moved cash.
    note: unseen.some((change) => change.kind === "rollover" && change.item.amount > 0)
      ? "This is only a note in your budget. No money left your account." : null,
    undo: unseen.length === 1 && unseen[0].canUndo ? unseen[0] : null,
    until: unseen[0].at,
  };
}
