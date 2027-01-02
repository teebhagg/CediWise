import { useRouter } from "expo-router";
import moment from "moment";
import { useEffect, useState } from "react";

import { CardStack, type StackItem } from "@/components/CardStack";
import type { FinanceState } from "@/components/features/finance/FinanceHeaderStrip";
import { useTierContext } from "@/contexts/TierContext";
import { useAppToast } from "@/hooks/useAppToast";
import { useAuth } from "@/hooks/useAuth";
import { useAutoLogStep, useAutomationUndo, useDueBills } from "@/hooks/useAutomation";
import { useBudget } from "@/hooks/useBudget";
import { useSmartTip } from "@/hooks/useSmartTip";
import { useAutomationStore } from "@/stores/automationStore";
import { useRecurringExpensesStore } from "@/stores/recurringExpensesStore";
import { listAutomaticChanges, unseenChanges } from "@/utils/automaticChanges";
import { weeklyRecap } from "@/utils/autopilot";
import { trackAutopilotOffer } from "@/utils/budgetAnalytics";
import { billEntry, type DueBill } from "@/utils/billSchedule";
import { formatCurrency } from "@/utils/formatCurrency";
import { toLocalDateYmd } from "@/utils/recurringHelpers";

/** What the app did by itself, shown once, with a way to take it back. */
function useAutomaticNotice(): StackItem | null {
  const router = useRouter();
  const { ready, rollovers, loggedBills, seenUntil, save } = useAutomationStore();
  const { busy, undoRollover, undoBill } = useAutomationUndo();
  useEffect(() => { if (ready) void useAutomationStore.getState().refresh(); }, [ready]);

  const notice = ready ? unseenChanges(listAutomaticChanges(rollovers, loggedBills), seenUntil, new Date()) : null;
  if (!notice) return null;
  const { undo } = notice;
  const seen = () => save(() => ({ seenUntil: notice.until }));
  return {
    id: `notice:${notice.until}`, title: notice.title, body: notice.body, note: notice.note,
    primary: { label: "OK", onPress: seen },
    secondary: undo
      ? {
          label: busy ? "Undoing" : "Undo", accessibilityLabel: `Undo: ${undo.title}`, disabled: busy,
          onPress: () => void (undo.kind === "rollover" ? undoRollover(undo.item) : undoBill(undo.item)),
        }
      : { label: "See details", onPress: () => { seen(); router.push("/budget/automatic"); } },
  };
}

/** What Autopilot did last week. It waits until the changes themselves have been seen. */
function useRecapCard(): StackItem | null {
  const router = useRouter();
  const { user } = useAuth();
  const { ready, rollovers, loggedBills, recapSeen, save } = useAutomationStore();
  const bills = useRecurringExpensesStore((store) => store.recurringExpenses);
  const recap = ready
    ? weeklyRecap(listAutomaticChanges(rollovers, loggedBills), bills.filter((bill) => bill.userId === user?.id), new Date()) : null;
  if (!recap || recap.week === recapSeen) return null;
  const seen = () => save(() => ({ recapSeen: recap.week }));
  return {
    id: `recap:${recap.week}`, title: recap.title, body: recap.body, note: recap.note,
    primary: { label: "OK", onPress: seen },
    secondary: { label: "See details", onPress: () => { seen(); router.push("/budget/automatic"); } },
  };
}

const OFFER = "autopilot_offer";

/** After someone has dealt with a due bill by hand, offer to do it for them. */
function useAutopilotOffer(paid: boolean): StackItem | null {
  const router = useRouter();
  const { isLoading } = useTierContext();
  const { ready, autoLogBills, handled, mutedTips, save } = useAutomationStore();
  const muted = Date.parse(mutedTips[OFFER] ?? "") > new Date().getTime();
  if (!ready || isLoading || muted || handled.length === 0 || (paid && autoLogBills)) return null;
  const hide = () => save((saved) => ({ mutedTips: { ...saved.mutedTips, [OFFER]: new Date(Date.now() + 30 * 86_400_000).toISOString() } }));
  return {
    id: OFFER, title: "Want your bills logged for you?",
    body: "Autopilot logs each regular bill on the day it is due. You can undo it.",
    primary: { label: "See Autopilot", onPress: () => { trackAutopilotOffer({ action: "opened" }); router.push("/budget/autopilot"); } },
    secondary: { label: "Not now", accessibilityLabel: "Not now, hide this for 30 days", onPress: () => { trackAutopilotOffer({ action: "dismissed" }); hide(); } },
  };
}

/** Regular bills that are due: log each one in a tap, or say it is not needed. */
function useDueBillCards(paid: boolean): StackItem[] {
  const { user } = useAuth();
  const { addTransactions } = useBudget(user?.id);
  const { showSuccess, showError } = useAppToast();
  const { autoLogBills, save } = useAutomationStore();
  const step = useAutoLogStep();
  const { isLoading } = useTierContext();
  const due = useDueBills();
  const [saving, setSaving] = useState(false);
  // Switched to automatic, they are about to be logged. Offline, they can still be logged by hand.
  if (isLoading || (paid && autoLogBills && step !== "ask")) return [];

  const settle = (id: string) => save((saved) => ({ handled: [...saved.handled, id] }));
  const log = async (item: DueBill) => {
    if (saving) return;
    setSaving(true);
    try {
      await addTransactions([billEntry(item)]);
      settle(item.id);
      showSuccess("Bill logged", `${item.bill.name}, ₵${formatCurrency(item.bill.amount)}`);
    } catch {
      showError("Not logged", "Please try again.");
    } finally {
      setSaving(false);
    }
  };
  return due.map((item) => ({
    id: item.id, title: item.bill.name, amount: `₵${formatCurrency(item.bill.amount)}`,
    body: item.date === toLocalDateYmd(new Date()) ? "This bill is due today." : `This bill was due on ${moment(item.date).format("D MMMM")}.`,
    primary: { label: "I paid, log it", accessibilityLabel: `I paid ${item.bill.name}, log it`, disabled: saving, onPress: () => void log(item) },
    secondary: { label: "Skip this time", accessibilityLabel: `Skip ${item.bill.name} this time`, disabled: saving, onPress: () => settle(item.id) },
  }));
}

/** A limit that is passed or nearly reached, with a higher one ready. */
function useLimitCard({ suggestion, applyLimit, settle, dismiss }: FinanceState): StackItem | null {
  const router = useRouter();
  const { showSuccess, showError } = useAppToast();
  const [busy, setBusy] = useState(false);
  if (suggestion?.kind !== "raise_limit") return null;
  const { categoryId, categoryName, spent, currentLimit, newLimit, over } = suggestion;
  const raise = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await applyLimit(categoryId, newLimit);
      await settle(suggestion);
      showSuccess("Limit raised", `${categoryName} is now ₵${formatCurrency(newLimit)}.`);
    } catch {
      showError("Limit not changed", "Your budget is unchanged. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return {
    id: suggestion.id, title: over ? `${categoryName} is over its limit` : `${categoryName} is close to its limit`,
    body: `You have spent ₵${formatCurrency(spent)} of ₵${formatCurrency(currentLimit)}. You could raise it to ₵${formatCurrency(newLimit)}.`,
    primary: { label: busy ? "Raising" : "Raise limit", disabled: busy, onPress: () => void raise() },
    secondary: { label: "See limits", onPress: () => router.push("/budget/categories") },
    dismiss: { label: "Hide this suggestion", onPress: dismiss },
  };
}

/** Everything that needs a look on the Budget screen, in one place, most important first. */
export function BudgetStack({ paid, finance, plan }: { paid: boolean; finance: FinanceState; plan: readonly (StackItem | null)[] }) {
  const notice = useAutomaticNotice();
  const bills = useDueBillCards(paid);
  const recap = useRecapCard();
  const offer = useAutopilotOffer(paid);
  const limit = useLimitCard(finance);
  const tip = useSmartTip("budget");
  return <CardStack items={[
    notice ?? (paid ? recap : null), ...bills, limit, ...plan, offer, paid ? tip : null,
  ].filter((item) => item !== null)} />;
}
