import { FALLBACK_TAX_RULES, monthlyRecurring, monthlyTakeHome } from "./aiMoney.ts";

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

Deno.test("take-home deducts SSNIT and PAYE from the primary salary only", () => {
  const primary = { amount: 5000, type: "primary", apply_deductions: true };
  equal(monthlyTakeHome([primary], FALLBACK_TAX_RULES), { gross: 5000, ssnit: 275, paye: 785.75, net: 3939.25 });
  equal(monthlyTakeHome([primary, { amount: 100, type: "side" }], FALLBACK_TAX_RULES).net, 4039.25);
});

Deno.test("recurring bills are monthly amounts for bills in force", () => {
  const rows = [
    { amount: 120, frequency: "bi_weekly", is_active: true },
    { amount: 300, frequency: "quarterly", is_active: false },
    { amount: 1, frequency: "monthly", is_active: true },
    { amount: 9, frequency: "monthly", is_active: true, end_date: "2026-12-01" },
  ];
  equal(monthlyRecurring(rows, "2026-12-16"), 261);
});
