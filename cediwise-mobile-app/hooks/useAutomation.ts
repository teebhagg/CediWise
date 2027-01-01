import { useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";

import { useTierContext } from "@/contexts/TierContext";
import { useAppToast } from "@/hooks/useAppToast";
import { useAuth } from "@/hooks/useAuth";
import { useBudget } from "@/hooks/useBudget";
import { cancelLocalReminders, replaceLocalReminders } from "@/services/localReminders";
import { getNotificationsEnabled } from "@/services/notifications";
import { useAutomationStore, type LoggedBill } from "@/stores/automationStore";
import { useBudgetStore } from "@/stores/budgetStore";
import { useRecurringExpensesStore } from "@/stores/recurringExpensesStore";
import { useVaultStore } from "@/stores/vaultStore";
import type { RecurringExpense } from "@/types/budget";
import { listAutomaticChanges } from "@/utils/automaticChanges";
import { recapReminder } from "@/utils/autopilot";
import { autoLogStep, billEntry, billReminders, findDueBills, type DueBill } from "@/utils/billSchedule";
import { undoCycleRollover, type CycleRollover } from "@/utils/budgetCycleAutoRollover";
import { ensureTransactionDeleted } from "@/utils/budgetMutationRecovery";
import { toLocalDateYmd } from "@/utils/recurringHelpers";
import { reportError } from "@/utils/telemetry";

/** The day, updated when the app comes back to the front. */
export function useToday(): string {
  const [today, setToday] = useState(() => toLocalDateYmd(new Date()));
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") setToday(toLocalDateYmd(new Date()));
    });
    return () => listener.remove();
  }, []);
  return today;
}

/** Bills that fell due in the last week and are not in the budget yet. */
export function useDueBills(): DueBill[] {
  const { user } = useAuth();
  const today = useToday();
  const state = useBudgetStore((store) => (store.userId === user?.id ? store.state : null));
  const bills = useRecurringExpensesStore((store) => store.recurringExpenses);
  const { ready, handled, userId } = useAutomationStore();
  return useMemo(() => {
    // Wait for the account's own entries, or a bill logged on another phone would look unpaid.
    if (!ready || userId !== user?.id || !state?.historyCoverage?.revision) return [];
    return findDueBills({
      bills: bills.filter((bill) => bill.userId === user?.id), categories: state.categories, transactions: state.transactions,
      handled: new Set(handled), now: new Date(),
      cycle: state.cycles.find((cycle) => cycle.startDate <= today && cycle.endDate >= today),
    });
  }, [ready, userId, user?.id, state, bills, handled, today]);
}

/** Whether due bills can be logged without asking. Only matters when automatic logging is on. */
export function useAutoLogStep(): ReturnType<typeof autoLogStep> {
  const { user } = useAuth();
  const coverage = useBudgetStore((store) => (store.userId === user?.id ? store.state?.historyCoverage : undefined));
  const budgetFresh = useAutomationStore((store) => store.budgetFresh);
  return autoLogStep(budgetFresh, coverage);
}

let logging = false;

/** Runs once for the whole app: keeps bill reminders current and logs bills when that is switched on. */
export function useBillAutomation(addTransactions: ReturnType<typeof useBudget>["addTransactions"]): void {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const today = useToday();
  const due = useDueBills();
  const bills = useRecurringExpensesStore((store) => store.recurringExpenses);
  const step = useAutoLogStep();
  const { ready, autoLogBills, rollovers, loggedBills } = useAutomationStore();
  // Logging bills automatically is part of the paid plans, and false until the plan is known.
  const { canAccessBudget: paid } = useTierContext();

  useEffect(() => { void useAutomationStore.getState().init(userId); }, [userId]);

  useEffect(() => {
    if (userId && ready) void syncBillReminders(userId, bills);
  }, [userId, ready, bills, today]);

  useEffect(() => {
    if (userId && ready && paid) void syncRecapReminder(userId, listAutomaticChanges(rollovers, loggedBills));
  }, [userId, ready, paid, rollovers, loggedBills, today]);

  useEffect(() => {
    // An old or half-loaded budget could put the bill in the wrong cycle, or miss that it is already paid.
    if (!paid || !autoLogBills || step !== "log" || due.length === 0 || logging) return;
    logging = true;
    void addTransactions(due.map(billEntry))
      .then(() => {
        const loggedAt = new Date().toISOString();
        const entries = due.map(({ id, bill, date }): LoggedBill => ({ id, name: bill.name, amount: bill.amount, date, loggedAt, undone: false }));
        useAutomationStore.getState().save((saved) => ({
          handled: [...saved.handled, ...due.map(({ id }) => id)],
          loggedBills: [...entries, ...saved.loggedBills.filter((old) => !entries.some(({ id }) => id === old.id))],
        }));
      })
      .catch((error) => reportError(error, { feature: "budget", operation: "auto_log_bills" }))
      .finally(() => { logging = false; });
  }, [paid, autoLogBills, step, due, addTransactions]);
}

/** Replaces this phone's bill reminders, or removes them when there is nothing to remind about. */
export async function syncBillReminders(userId: string, bills: readonly RecurringExpense[]): Promise<void> {
  const reminders = billReminders(bills.filter((bill) => bill.userId === userId), new Date());
  if (reminders.length === 0) return cancelLocalReminders(["bill_due"]);
  if (await getNotificationsEnabled(userId)) await replaceLocalReminders("bill_due", reminders);
}

/** One reminder for the next Autopilot recap, or none when this week has nothing to show. */
async function syncRecapReminder(userId: string, changes: Parameters<typeof recapReminder>[0]): Promise<void> {
  const now = new Date();
  const reminder = recapReminder(changes, now);
  if (!reminder) {
    // Early on Monday, last week's reminder is still to come.
    if (now.getDay() !== 1 || now.getHours() >= 9) await cancelLocalReminders(["autopilot_recap"]);
  } else if (await getNotificationsEnabled(userId)) await replaceLocalReminders("autopilot_recap", [reminder]);
}

/** Taking back what was done automatically. */
export function useAutomationUndo() {
  const { user } = useAuth();
  const { hydrateFromRemote, deleteTransaction } = useBudget(user?.id);
  const { showSuccess, showError } = useAppToast();
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<void>, done: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
      showSuccess("Undone", done);
    } catch (error) {
      reportError(error, { feature: "budget", operation: "undo_automatic_change" });
      showError("Not undone", "Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return {
    busy,
    undoRollover: (rollover: CycleRollover) => run(async () => {
      await undoCycleRollover(rollover.sourceCycleId);
      // It is undone now. A failed refresh corrects itself the next time the app opens.
      await Promise.allSettled([
        useAutomationStore.getState().refresh(), useVaultStore.getState().refreshFromRemote(), hydrateFromRemote({ force: true }),
      ]);
    }, "Your Savings total is back to what it was."),
    undoBill: (bill: LoggedBill) => run(async () => {
      // The entry may be older than what this phone keeps, or not loaded yet, so the account is checked too.
      await ensureTransactionDeleted(bill.id, useBudgetStore.getState().queue?.items ?? [], deleteTransaction);
      useAutomationStore.getState().save((saved) => ({
        loggedBills: saved.loggedBills.map((old) => (old.id === bill.id ? { ...old, undone: true } : old)),
      }));
    }, `${bill.name} was removed from your expenses.`),
  };
}
