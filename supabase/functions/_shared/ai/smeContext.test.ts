import { assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { buildSmeContextText, type SmeTransactionRow } from "./smeContext.ts";

const today = "2026-12-17";
const row = (over: Partial<SmeTransactionRow>): SmeTransactionRow => ({
  type: "expense",
  amount: 0,
  description: "",
  category: "Other",
  transaction_date: today,
  vat_applicable: false,
  vat_amount: 0,
  ...over,
});

Deno.test("sums current window and compares with previous window", () => {
  const rows = [
    row({ type: "income", amount: 1000, category: "Sales", vat_applicable: true, vat_amount: 150 }),
    row({ type: "expense", amount: 300, category: "Stock", vat_applicable: true, vat_amount: 45 }),
    row({ type: "income", amount: 400, transaction_date: "2026-11-10", category: "Sales" }),
  ];
  const text = buildSmeContextText({ business_name: "Ama Shop", business_type: "goods", vat_registered: true }, rows, today);
  assertStringIncludes(text, "Revenue: ₵1000.00 (previous 30 days: ₵400.00)");
  assertStringIncludes(text, "Expenses: ₵300.00 (previous 30 days: ₵0.00)");
  assertStringIncludes(text, "Profit: ₵700.00");
  assertStringIncludes(text, "VAT collected on sales: ₵150.00; VAT paid on expenses: ₵45.00");
  assertStringIncludes(text, "Business: Ama Shop (goods); VAT registered: yes");
});

Deno.test("omits VAT figures for a business that is not VAT registered", () => {
  const rows = [row({ type: "income", amount: 1000, vat_applicable: true, vat_amount: 150 })];
  const text = buildSmeContextText({ business_name: "Kofi Fix", business_type: "services", vat_registered: false }, rows, today);
  assertStringIncludes(text, "VAT registered: no");
  assertStringIncludes(text, "VAT: not registered, so no VAT figures apply.");
  assertEquals(text.includes("VAT collected on sales"), false);
});

Deno.test("excludes rows outside the current window from current totals", () => {
  const rows = [row({ type: "income", amount: 500, transaction_date: "2026-11-01" })];
  const text = buildSmeContextText(null, rows, today);
  assertStringIncludes(text, "Revenue: ₵0.00 (previous 30 days: ₵500.00)");
  assertStringIncludes(text, "No transactions recorded in this period yet.");
});

Deno.test("ranks expense categories by amount with share of expenses", () => {
  const rows = [
    row({ amount: 100, category: "Transport" }),
    row({ amount: 300, category: "Stock" }),
    row({ amount: 100, category: "Stock" }),
  ];
  const text = buildSmeContextText(null, rows, today);
  const stockIndex = text.indexOf("- Stock: ₵400.00 (80% of expenses)");
  const transportIndex = text.indexOf("- Transport: ₵100.00 (20% of expenses)");
  assertEquals(stockIndex > -1 && transportIndex > stockIndex, true);
});

Deno.test("accepts numeric strings from the database", () => {
  const rows = [row({ type: "income", amount: "250.50", vat_amount: "37.58", vat_applicable: true })];
  const text = buildSmeContextText({ business_name: "Esi Foods", business_type: "goods", vat_registered: true }, rows, today);
  assertStringIncludes(text, "Revenue: ₵250.50");
  assertStringIncludes(text, "VAT collected on sales: ₵37.58");
});
