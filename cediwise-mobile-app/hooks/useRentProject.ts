import { useAuth } from "@/hooks/useAuth";
import { useBudget } from "@/hooks/useBudget";
import { useConnectivity } from "@/hooks/useConnectivity";
import { cancelMoneyProjectReminders, scheduleMoneyProjectReminders } from "@/services/moneyProjectReminders";
import { getNotificationsEnabled } from "@/services/notifications";
import { useMoneyProjectsStore, type RentProject } from "@/stores/moneyProjectsStore";
import { isCycleEnded } from "@/utils/budgetCycleRollover";
import {
  checkBudgetFit, collectRentEntries, pickSavingsSource, planRentAdvance, RENT_CATEGORY_NAME, rentMonths, rentReminderDates, sumEntries, type SavingsSource,
} from "@/utils/moneyProjects/rentAdvance";
import { uuidv4 } from "@/utils/uuid";
import moment from "moment";
import { useEffect, useMemo } from "react";

const NO_ROWS: never[] = [];

export type ProjectDetails = Pick<RentProject, "monthlyRent" | "advanceMonths" | "savedBefore" | "dueDate">;

/** The rent advance project joined to the budget: what is saved, what comes next, and the ways to change it. */
export function useRentProject() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { isConnected } = useConnectivity();
  const { project, entries: serverEntries, ready, loadFailed, save, refresh } = useMoneyProjectsStore();
  const budget = useBudget(userId);
  const { state, activeCycle, queue, totals } = budget;
  const today = moment().format("YYYY-MM-DD");

  useEffect(() => {
    void useMoneyProjectsStore.getState().init(userId);
  }, [userId, isConnected]);

  // A budget month that has ended is out of date, so nothing is recorded or judged against it.
  const cycle = activeCycle && !isCycleEnded(activeCycle.endDate) ? activeCycle : null;
  const savings = useMemo(
    () => (state?.categories ?? NO_ROWS).filter((c) => c.cycleId === cycle?.id && c.bucket === "savings" && !c.isArchived),
    [state?.categories, cycle?.id],
  );
  const category = savings.find((c) => c.name === RENT_CATEGORY_NAME) ?? null;

  const entries = useMemo(() => project ? collectRentEntries({
    server: serverEntries,
    local: state?.transactions ?? NO_ROWS,
    rentCategoryIds: new Set((state?.categories ?? NO_ROWS)
      .filter((c) => c.bucket === "savings" && c.name === RENT_CATEGORY_NAME).map((c) => c.id)),
    deletedIds: new Set((queue?.items ?? NO_ROWS)
      .filter((item) => item.kind === "delete_transaction").map((item) => String((item.payload as { id?: string })?.id))),
    startedAt: project.startedAt,
  }) : NO_ROWS, [project, serverEntries, state?.transactions, state?.categories, queue?.items]);

  const savedThisMonth = sumEntries(entries.filter((row) => row.cycleId === cycle?.id));
  const skippedThisMonth = Boolean(cycle && project?.skippedCycleStart === cycle.startDate);
  const answeredThisMonth = savedThisMonth > 0 || skippedThisMonth;
  const plan = project
    ? planRentAdvance({ ...project, recorded: sumEntries(entries), answeredThisMonth, today })
    : null;

  // A budget month is named after the month it ends in: one from 25 January to 24 February is February's.
  const monthOfDate = (date: string) => {
    const day = moment(date).format("YYYY-MM-DD");
    const match = (state?.cycles ?? NO_ROWS).find((c) => c.startDate <= day && day <= c.endDate);
    return (match?.endDate ?? day).slice(0, 7);
  };
  const months = project && plan ? rentMonths({
    firstMonth: monthOfDate(project.startedAt),
    currentMonth: (cycle?.endDate ?? today).slice(0, 7),
    answeredThisMonth, plan,
    saved: entries.map((row) => ({ month: monthOfDate(row.occurredAt), amount: row.amount })),
  }) : NO_ROWS;

  // The savings share of income, less what other savings categories already claim.
  const fitFor = (monthly: number) => checkBudgetFit(monthly, cycle && totals ? {
    savingsLimit: totals.savingsLimit,
    otherSavingsLimits: savings.filter((c) => c.id !== category?.id).map((c) => c.limitAmount),
  } : null);

  const sourceFor = (shortBy: number) => pickSavingsSource(shortBy, savings.filter((c) => c.id !== category?.id));

  // Reminders follow the plan: they change when it does, and stop once it is finished.
  // While the budget is still loading, leave the ones already set alone.
  const reminderKey = !project || plan?.state === "done" ? "none"
    : !cycle ? null
    : category ? `${userId}|${cycle.startDate}|${project.dueDate}|${answeredThisMonth}` : "none";
  useEffect(() => {
    if (!ready || !userId || reminderKey === null) return;
    let cancelled = false;
    void (async () => {
      if (reminderKey === "none") {
        await cancelMoneyProjectReminders();
        return;
      }
      if (!(await getNotificationsEnabled(userId)) || cancelled) return;
      const [, cycleStart, dueDate, answered] = reminderKey.split("|");
      await scheduleMoneyProjectReminders(rentReminderDates({
        cycleStart, dueDate, answeredThisMonth: answered === "true", now: new Date(),
      }));
    })();
    return () => { cancelled = true; };
  }, [ready, userId, reminderKey]);

  /** Adds the category, or moves its limit when it is already there. */
  const putInBudget = async (limit: number) => {
    if (!cycle) throw new Error("Set up a budget first.");
    if (category) await budget.updateCategoryLimit(category.id, limit);
    else await budget.addCategory({ name: RENT_CATEGORY_NAME, bucket: "savings", limitAmount: limit, icon: "Home" });
  };

  return {
    ready, loadFailed, project, plan, months, cycle, category, savedThisMonth, skippedThisMonth, answeredThisMonth,
    fitFor, sourceFor, today,
    /** The store's own function: the screen refreshes on focus, so a new one each render would never stop. */
    refresh,
    /** Saves the plan, adding it to the budget first when a limit is given. */
    start: async (details: ProjectDetails, budgetChange: { limit: number; takeFrom: SavingsSource | null } | null) => {
      if (budgetChange) {
        await putInBudget(budgetChange.limit);
        if (budgetChange.takeFrom) await budget.updateCategoryLimit(budgetChange.takeFrom.id, budgetChange.takeFrom.newLimit);
      }
      const now = new Date().toISOString();
      await save({
        id: uuidv4(), status: "active", startedAt: now, budgetLinkedAt: budgetChange ? now : null, skippedCycleStart: null, ...details,
      });
    },
    update: async (patch: Partial<RentProject>) => { if (project) await save({ ...project, ...patch }); },
    addToBudget: async (limit: number) => {
      if (!project) return;
      await putInBudget(limit);
      await save({ ...project, budgetLinkedAt: project.budgetLinkedAt ?? new Date().toISOString() });
    },
    /** `id` stays the same across retries, so one answer never becomes two entries. */
    record: async (id: string, amount: number) => {
      if (!category) throw new Error("Add your plan to the budget first.");
      await budget.addTransactions([{
        id, bucket: "savings", categoryId: category.id, amount, note: RENT_CATEGORY_NAME, occurredAt: new Date(),
      }]);
    },
  };
}
