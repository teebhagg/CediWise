import { type ActionCatalog, resolveChatAction } from "./aiActionResolution.ts";
import type { ChatResponseParsed } from "./aiResponseValidation.ts";

const catalog: ActionCatalog = {
  categories: [
    { id: "c1", name: "Food", bucket: "needs" },
    { id: "c2", name: "Gifts", bucket: "wants" },
    { id: "c3", name: "gifts", bucket: "needs" },
  ],
  debts: [{ id: "d1", name: "Susu loan", remaining_amount: 300 }],
};
const options = { actionsAllowed: true, today: "2026-12-30" };
type Action = Extract<ChatResponseParsed, { type: "action" }>["action"];
const run = (action: Action, payload: Record<string, unknown>, opts = options) =>
  resolveChatAction({ type: "action", action, text: "ok", payload }, catalog, opts);
const same = (actual: unknown, expected: unknown) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(JSON.stringify(actual));
};

Deno.test("names become real IDs", () => {
  const limit = run("update_category_limit", { category_id: "invented", category_name: "food", new_limit: "₵1,200" });
  same(limit.type === "action" && limit.payload, { category_id: "c1", category_name: "Food", new_limit: 1200 });
  const payment = run("record_debt_payment", { debt_name: "SUSU LOAN", amount: 100 });
  same(payment.type === "action" && payment.payload, { debt_id: "d1", debt_name: "Susu loan", amount: 100 });
});

Deno.test("an unknown or ambiguous name becomes a question", () => {
  same(run("update_category_limit", { category_id: "invented", new_limit: 10 }).type, "text");
  same(run("update_category_limit", { category_name: "Gifts", new_limit: 10 }).type, "text");
  same(run("record_debt_payment", { debt_name: "Bank", amount: 10 }).type, "text");
});

Deno.test("expenses need a known category, amount, sensible count and past date", () => {
  const ok = run("bulk_create_transactions", { transactions: [{ cat: "Food", amt: 25 }] });
  same(ok.type === "action" && ok.payload, {
    transactions: [{ cat: "Food", category_id: "c1", amt: 25, qty: 1, date: "2026-12-30" }],
  });
  for (const row of [
    { cat: "Food" }, { cat: "Food", amt: -5 }, { cat: "Boat", amt: 5 }, { cat: "Food", amt: 5, qty: 1000 },
    { cat: "Food", amt: 5, date: "2026-02-31" }, { cat: "Food", amt: 5, date: "2027-01-02" },
  ]) same(run("bulk_create_transactions", { transactions: [row] }).type, "text");
  same(run("bulk_create_transactions", { transactions: [] }).type, "text");
});

Deno.test("a budget split must total 100%", () => {
  const ok = run("reallocate_budget", { needs_pct: 50, wants_pct: "30%", savings_pct: 20 });
  same(ok.type === "action" && ok.payload, { needs_pct: 0.5, wants_pct: 0.3, savings_pct: 0.2 });
  same(run("reallocate_budget", { needs_pct: 0.5, wants_pct: 0.5, savings_pct: 0.2 }).type, "text");
  same(run("reallocate_budget", { needs_pct: 0.5, wants_pct: 0.5 }).type, "text");
});

Deno.test("debt amounts and duplicate categories are checked", () => {
  same(run("record_debt_payment", { debt_name: "Susu loan", amount: 301 }).type, "text");
  same(run("create_debt", { name: "Ama", total_amount: 200, interest_rate: 101 }).type, "text");
  const debt = run("create_debt", { name: "Ama", total_amount: 200 });
  same(debt.type === "action" && debt.payload, { name: "Ama", total_amount: 200, interest_rate: null });
  same(run("create_category", { name: "FOOD", limit_amount: 5, bucket: "needs" }).type, "text");
  same(run("create_category", { name: "Wedding", limit_amount: 0, bucket: "savings" }).type, "text");
  same(run("create_category", { name: "Wedding", bucket: "savings" }).type, "text");
});

Deno.test("business chat and payoff comparisons never offer a change", () => {
  same(run("create_debt", { name: "Ama", total_amount: 200 }, { ...options, actionsAllowed: false }).type, "text");
  same(run("suggest_payoff_strategy", {}), { type: "text", text: "ok" });
});

Deno.test("a proposal never says the change is already made", () => {
  const result = resolveChatAction(
    { type: "action", action: "update_category_limit", text: "Transport limit updated", payload: { category_name: "Food", new_limit: 5 } },
    catalog,
    options,
  );
  if (result.text.includes("updated") || !result.text.includes("confirm")) throw new Error(result.text);
});
