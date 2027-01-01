import type { AIActionStatus, AIChatStructuredMessage } from "@/types/ai";
import type { BudgetBucket, BudgetCategory, Debt } from "@/types/budget";
import { formatCurrency } from "@/utils/formatCurrency";
import { isValidISODate, toLocalDateYmd } from "@/utils/recurringHelpers";
import { supabase } from "@/utils/supabase";

export type AIActionMessage = Extract<AIChatStructuredMessage, { type: "action" }>;
type Split = { needsPct: number; wantsPct: number; savingsPct: number };

/** The real saves behind each proposal. A chat that cannot change anything passes none. */
export type AIActionHandlers = {
  addExpenses: (rows: { id: string; categoryId: string; bucket: BudgetBucket; amount: number; note: string; occurredAt: Date }[]) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;
  setCategoryLimit: (id: string, limit: number) => Promise<void>;
  createCategory: (category: { id: string; name: string; bucket: BudgetBucket; limitAmount: number }) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  setSplit: (split: Split) => Promise<void>;
  /** Resolves to the payment ID. */
  recordDebtPayment: (debtId: string, amount: number) => Promise<string>;
  voidDebtPayment: (paymentId: string) => Promise<void>;
  createDebt: (debt: { id: string; name: string; totalAmount: number; interestRate: number | null }) => Promise<void>;
  deleteDebt: (id: string) => Promise<void>;
};

export type AIActionContext = {
  categories: BudgetCategory[];
  debts: Debt[];
  /** The active budget cycle's current split; null when there is no cycle. */
  split: Split | null;
  today?: Date;
};

export type AIActionPlan = {
  title: string;
  confirmLabel: string;
  /** What will change, with the current value where there is one. */
  lines: string[];
  /** Saves the change, or throws. Resolves to the function that reverses it. */
  run: (handlers: AIActionHandlers, actionId: string) => Promise<() => Promise<void>>;
};

const MAX_ROWS = 50;
const MAX_QUANTITY = 20;
const BUCKET_LABEL: Record<BudgetBucket, string> = { needs: "Needs", wants: "Wants", savings: "Savings" };

const cedi = (amount: number) => `₵${formatCurrency(amount)}`;
const percent = (share: number) => `${Math.round(share * 1000) / 10}%`;
const invalid = (error: string) => ({ error });

function money(raw: unknown, allowZero = false): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const amount = typeof raw === "number" ? raw : Number(String(raw).replace(/[₵,\s]/g, ""));
  if (!Number.isFinite(amount) || amount < 0 || (amount === 0 && !allowZero)) return null;
  return Math.round(amount * 100) / 100;
}

/** The card shows the category this picks, so a loose match is visible before anyone confirms. */
function resolveCategoryByAiName(
  name: string,
  categories: BudgetCategory[],
): BudgetCategory | null {
  const q = name.trim().toLowerCase();
  if (!q) return null;
  const exact = categories.find((c) => c.name.trim().toLowerCase() === q);
  if (exact) return exact;
  const includes = categories.find((c) => q.includes(c.name.trim().toLowerCase()));
  if (includes) return includes;
  return (
    categories.find((c) => c.name.trim().toLowerCase().includes(q)) ?? null
  );
}

/** The same proposal always gives the same IDs, so saving it again cannot create extra expenses. */
export function expenseIdFor(actionId: string, index: number): string {
  return `${actionId.slice(0, 24)}${index.toString(16).padStart(12, "0")}`;
}

/** Checks a proposal against the user's real data. Returns what it would do, or why it cannot be done. */
export function planAIAction(message: AIActionMessage, context: AIActionContext): AIActionPlan | { error: string } {
  const { payload } = message;
  const { categories, debts, split } = context;
  const today = context.today ?? new Date();

  switch (message.action) {
    case "bulk_create_transactions": {
      const raw = Array.isArray(payload.transactions) ? payload.transactions : [];
      if (raw.length === 0 || raw.length > MAX_ROWS) return invalid("There are no expenses here that can be added.");
      if (!split) return invalid("Set up a budget before adding expenses.");
      const rows: { category: BudgetCategory; amount: number; qty: number; date: string }[] = [];
      for (const item of raw as Record<string, unknown>[]) {
        const label = String(item?.cat ?? "").trim();
        const category = categories.find((c) => c.id === item?.category_id) ?? resolveCategoryByAiName(label, categories);
        const amount = money(item?.amt);
        const qty = item?.qty == null ? 1 : Number(item.qty);
        const date = item?.date == null || item.date === "" ? toLocalDateYmd(today) : String(item.date).slice(0, 10);
        if (!category) return invalid(`You don't have a category called "${label || "Unknown"}". Create it first, then ask again.`);
        if (amount === null) return invalid(`The amount for ${category.name} is missing or not valid.`);
        if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QUANTITY) return invalid(`The number of ${category.name} expenses is not valid.`);
        if (!isValidISODate(date) || date > toLocalDateYmd(today)) return invalid(`The date for ${category.name} is not valid.`);
        rows.push({ category, amount, qty, date });
      }
      const count = rows.reduce((sum, row) => sum + row.qty, 0);
      const total = rows.reduce((sum, row) => sum + row.qty * row.amount, 0);
      return {
        title: count === 1 ? "Add this expense?" : `Add ${count} expenses?`,
        confirmLabel: count === 1 ? "Add expense" : "Add expenses",
        lines: [
          ...rows.map((row) => `${row.category.name}: ${cedi(row.amount)}${row.qty > 1 ? ` × ${row.qty}` : ""} on ${row.date}`),
          `Total: ${cedi(total)}`,
        ],
        run: async (handlers, actionId) => {
          const expenses = rows.flatMap((row) => Array.from({ length: row.qty }, () => row)).map((row, index) => ({
            id: expenseIdFor(actionId, index),
            categoryId: row.category.id,
            bucket: row.category.bucket,
            amount: row.amount,
            note: "Added with CediWise AI",
            // Midday keeps the expense on the chosen day in every time zone the app supports.
            occurredAt: new Date(`${row.date}T12:00:00`),
          }));
          await handlers.addExpenses(expenses);
          return async () => {
            for (const expense of expenses) await handlers.deleteExpense(expense.id);
          };
        },
      };
    }

    case "update_category_limit": {
      const category = categories.find((c) => c.id === payload.category_id) ??
        categories.find((c) => c.name.trim().toLowerCase() === String(payload.category_name ?? "").trim().toLowerCase());
      const limit = money(payload.new_limit, true);
      if (!category) return invalid("I couldn't match this to one of your categories. Tell me the category name and I'll try again.");
      if (limit === null) return invalid("The new limit is missing or not valid.");
      if (category.bucket === "needs" && category.name.trim().toLowerCase() === "emergency") {
        return invalid("The Emergency category doesn't use a limit.");
      }
      const before = category.limitAmount;
      return {
        title: `Change the ${category.name} limit?`,
        confirmLabel: "Change limit",
        lines: [`${category.name}: ${cedi(before)} → ${cedi(limit)}`],
        run: async (handlers) => {
          await handlers.setCategoryLimit(category.id, limit);
          return () => handlers.setCategoryLimit(category.id, before);
        },
      };
    }

    case "create_category": {
      const name = String(payload.name ?? "").trim();
      const bucket = String(payload.bucket ?? "").toLowerCase() as BudgetBucket;
      const limitAmount = money(payload.limit_amount ?? 0, true);
      if (!split) return invalid("Set up a budget before adding a category.");
      if (!name || !BUCKET_LABEL[bucket] || limitAmount === null) return invalid("The category name, group or limit is missing.");
      if (categories.some((c) => c.name.trim().toLowerCase() === name.toLowerCase())) return invalid(`You already have a ${name} category.`);
      return {
        title: "Create this category?",
        confirmLabel: "Create category",
        lines: [`Name: ${name}`, `Group: ${BUCKET_LABEL[bucket]}`, `Limit: ${cedi(limitAmount)}`],
        run: async (handlers, actionId) => {
          await handlers.createCategory({ id: actionId, name, bucket, limitAmount });
          return () => handlers.deleteCategory(actionId);
        },
      };
    }

    case "reallocate_budget": {
      let shares = [payload.needs_pct, payload.wants_pct, payload.savings_pct].map((value) =>
        value == null || value === "" ? NaN : Number(String(value).replace("%", "")),
      );
      if (shares.some((share) => share > 1)) shares = shares.map((share) => share / 100);
      if (!split) return invalid("Set up a budget before changing the split.");
      if (shares.some((share) => !(share >= 0 && share <= 1)) || Math.abs(shares[0] + shares[1] + shares[2] - 1) > 0.005) {
        return invalid("Needs, Wants and Savings must add up to 100%.");
      }
      const next: Split = { needsPct: shares[0], wantsPct: shares[1], savingsPct: shares[2] };
      return {
        title: "Change your budget split?",
        confirmLabel: "Change split",
        lines: [
          `Needs: ${percent(split.needsPct)} → ${percent(next.needsPct)}`,
          `Wants: ${percent(split.wantsPct)} → ${percent(next.wantsPct)}`,
          `Savings: ${percent(split.savingsPct)} → ${percent(next.savingsPct)}`,
        ],
        run: async (handlers) => {
          await handlers.setSplit(next);
          return () => handlers.setSplit(split);
        },
      };
    }

    case "record_debt_payment": {
      const debt = debts.find((d) => d.isActive && d.id === payload.debt_id);
      const amount = money(payload.amount);
      if (!debt) return invalid("I couldn't match this to one of your debts. Tell me the debt name and I'll try again.");
      if (amount === null) return invalid("The payment amount is missing or not valid.");
      if (amount > debt.remainingAmount) return invalid(`This is more than the ${cedi(debt.remainingAmount)} left on ${debt.name}.`);
      if (!split) return invalid("Set up a budget before recording a debt payment.");
      return {
        title: `Record a payment to ${debt.name}?`,
        confirmLabel: "Record payment",
        lines: [
          `Payment: ${cedi(amount)}`,
          `Left to pay: ${cedi(debt.remainingAmount)} → ${cedi(Math.max(0, debt.remainingAmount - amount))}`,
        ],
        run: async (handlers) => {
          const paymentId = await handlers.recordDebtPayment(debt.id, amount);
          return () => handlers.voidDebtPayment(paymentId);
        },
      };
    }

    case "create_debt": {
      const name = String(payload.name ?? "").trim();
      const totalAmount = money(payload.total_amount);
      const interestRate = payload.interest_rate == null || payload.interest_rate === ""
        ? null
        : Number(String(payload.interest_rate).replace("%", ""));
      if (!name || totalAmount === null) return invalid("The debt name or amount is missing.");
      if (interestRate !== null && !(interestRate >= 0 && interestRate <= 100)) return invalid("The interest rate must be between 0% and 100%.");
      return {
        title: "Add this debt?",
        confirmLabel: "Add debt",
        lines: [
          `Name: ${name}`,
          `You owe: ${cedi(totalAmount)}`,
          interestRate === null ? "Interest: not given" : `Interest: ${interestRate}%`,
        ],
        run: async (handlers, actionId) => {
          await handlers.createDebt({ id: actionId, name, totalAmount, interestRate });
          return () => handlers.deleteDebt(actionId);
        },
      };
    }

    default:
      return invalid("This is advice only, so there is nothing to confirm.");
  }
}

const STATUS_RETRY_MS = 1500;

/**
 * Records what the user did with a proposal. "ok" means this call made the change; any other
 * status means it was already handled, here or on another device. Throws when it cannot be checked.
 */
export async function setAIActionStatus(
  actionId: string,
  status: AIActionStatus | "pending",
): Promise<"ok" | "pending" | AIActionStatus> {
  if (!supabase) throw new Error("offline");
  // The server saves the reply just after sending it, so a very fast tap may arrive first.
  for (let attempt = 0; ; attempt += 1) {
    const { data, error } = await supabase.rpc("set_ai_action_status", { p_action_id: actionId, p_status: status });
    if (error) throw error;
    if (data !== "missing") return data as "ok" | "pending" | AIActionStatus;
    if (attempt >= 2) throw new Error("missing");
    await new Promise((resolve) => setTimeout(resolve, STATUS_RETRY_MS));
  }
}
