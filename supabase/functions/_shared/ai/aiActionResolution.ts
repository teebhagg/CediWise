/**
 * Checks an action the model proposed and turns the names it used into real record IDs.
 * Anything that cannot be carried out exactly becomes a question, so the app never shows
 * a Confirm button for a change it could not make.
 */
import type { ChatResponseParsed } from "./aiResponseValidation.ts";

export type ActionCatalog = {
  categories: { id: string; name: string; bucket: string }[];
  debts: { id: string; name: string; remaining_amount: number }[];
};

const MAX_ROWS = 50;
const MAX_QUANTITY = 20;
const MAX_AMOUNT = 100_000_000;

/** Replaces the model's wording, which can claim the change is already made. The card shows the details. */
const PROPOSAL_TEXT = "I've prepared this for you. Check the details, then confirm to save it.";

const key = (value: unknown) => String(value ?? "").trim().toLowerCase();
const ask = (text: string): ChatResponseParsed => ({ type: "text", text });

function money(value: unknown, allowZero = false): number | null {
  const amount = typeof value === "number" ? value : Number(String(value ?? "").replace(/[₵,\s]/g, "") || NaN);
  if (!Number.isFinite(amount) || amount < 0 || amount > MAX_AMOUNT || (amount === 0 && !allowZero)) return null;
  return Math.round(amount * 100) / 100;
}

function calendarDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : value;
}

/** The one record with this ID or name; null when there is none or the name fits several. */
function findOne<T extends { id: string; name: string }>(records: T[], id: unknown, name: unknown): T | null {
  const byId = records.find((record) => record.id === id);
  if (byId) return byId;
  const matches = key(name) ? records.filter((record) => key(record.name) === key(name)) : [];
  return matches.length === 1 ? matches[0] : null;
}

const list = (names: string[]) => names.length ? ` You have: ${names.slice(0, 12).join(", ")}.` : "";

export function resolveChatAction(
  message: ChatResponseParsed,
  catalog: ActionCatalog,
  options: { actionsAllowed: boolean; today: string },
): ChatResponseParsed {
  if (message.type !== "action") return message;
  if (!options.actionsAllowed) {
    return ask("I can explain your business figures here, but I can't change them from this chat yet. Use the add sale or add cost button for that.");
  }
  const payload = message.payload;
  const done = (resolved: Record<string, unknown>): ChatResponseParsed => ({ ...message, text: PROPOSAL_TEXT, payload: resolved });

  switch (message.action) {
    case "bulk_create_transactions": {
      const rows = Array.isArray(payload.transactions) ? payload.transactions : [];
      if (rows.length === 0 || rows.length > MAX_ROWS) {
        return ask(`Tell me the expenses to add, with an amount for each. I can add up to ${MAX_ROWS} at once.`);
      }
      const resolved: Record<string, unknown>[] = [];
      for (const raw of rows) {
        const row = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
        const label = String(row.cat ?? "").trim() || "one expense";
        const amt = money(row.amt);
        const qty = row.qty === undefined || row.qty === null ? 1 : Number(row.qty);
        const date = row.date === undefined || row.date === null || row.date === "" ? options.today : calendarDate(row.date);
        if (amt === null) return ask(`How much was ${label}? I need an amount before I can add it.`);
        if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QUANTITY) {
          return ask(`How many times did you pay for ${label}? I can add up to ${MAX_QUANTITY} of the same expense.`);
        }
        if (!date || date > options.today) return ask(`What date was ${label}? It can't be in the future.`);
        const category = findOne(catalog.categories, row.category_id, row.cat);
        if (!category) {
          return ask(`Which budget category should ${label} go in?${list(catalog.categories.map((item) => item.name))}`);
        }
        resolved.push({ cat: category.name, category_id: category.id, amt, qty, date });
      }
      return done({ transactions: resolved });
    }
    case "update_category_limit": {
      const category = findOne(catalog.categories, payload.category_id, payload.category_name ?? payload.category ?? payload.name);
      const limit = money(payload.new_limit, true);
      if (!category) return ask(`Which category limit should I change?${list(catalog.categories.map((item) => item.name))}`);
      // The app always keeps this category's limit at zero.
      if (category.bucket === "needs" && key(category.name) === "emergency") {
        return ask("The Emergency category doesn't use a limit, so there is nothing to change there. Is there another category you'd like to adjust?");
      }
      if (limit === null) return ask(`What should the new monthly limit for ${category.name} be?`);
      return done({ category_id: category.id, category_name: category.name, new_limit: limit });
    }
    case "create_category": {
      const name = String(payload.name ?? "").trim().slice(0, 60);
      const limit = money(payload.limit_amount);
      const bucket = key(payload.bucket);
      if (!name) return ask("What should the new category be called?");
      if (catalog.categories.some((item) => key(item.name) === key(name))) {
        return ask(`You already have a ${name} category. Would you like to change its limit instead?`);
      }
      if (limit === null) return ask(`What limit should ${name} have?`);
      if (!["needs", "wants", "savings"].includes(bucket)) return ask(`Is ${name} a need, a want or savings?`);
      return done({ name, limit_amount: limit, bucket });
    }
    case "reallocate_budget": {
      let shares = [payload.needs_pct, payload.wants_pct, payload.savings_pct]
        .map((value) => typeof value === "number" ? value : Number(String(value ?? "").replace("%", "") || NaN));
      if (shares.some((share) => share > 1)) shares = shares.map((share) => share / 100);
      const total = shares.reduce((sum, share) => sum + share, 0);
      if (shares.some((share) => !(share >= 0 && share <= 1)) || Math.abs(total - 1) > 0.005) {
        return ask("What split would you like between Needs, Wants and Savings? The three must add up to 100%.");
      }
      return done({ needs_pct: shares[0], wants_pct: shares[1], savings_pct: shares[2] });
    }
    case "record_debt_payment": {
      const debt = findOne(catalog.debts, payload.debt_id, payload.debt_name ?? payload.debt ?? payload.name);
      const amount = money(payload.amount);
      if (!debt) return ask(`Which debt did you pay?${list(catalog.debts.map((item) => item.name))}`);
      if (amount === null) return ask(`How much did you pay towards ${debt.name}?`);
      if (amount > Number(debt.remaining_amount)) {
        return ask(`That is more than the ₵${Number(debt.remaining_amount).toFixed(2)} left on ${debt.name}. How much did you pay?`);
      }
      return done({ debt_id: debt.id, debt_name: debt.name, amount });
    }
    case "create_debt": {
      const name = String(payload.name ?? "").trim().slice(0, 80);
      const total = money(payload.total_amount);
      const hasRate = payload.interest_rate !== undefined && payload.interest_rate !== null && payload.interest_rate !== "";
      const rate = hasRate ? Number(String(payload.interest_rate).replace("%", "")) : null;
      if (!name) return ask("Who do you owe, or what should this debt be called?");
      if (total === null) return ask(`How much do you owe for ${name}?`);
      if (rate !== null && !(rate >= 0 && rate <= 100)) return ask(`What is the interest rate on ${name}? It should be between 0% and 100%.`);
      return done({ name, total_amount: total, interest_rate: rate });
    }
    default:
      // Payoff comparisons change nothing, so they are an answer rather than an action.
      return { type: "text", text: message.text, ...(message.chips ? { chips: message.chips } : {}) };
  }
}
