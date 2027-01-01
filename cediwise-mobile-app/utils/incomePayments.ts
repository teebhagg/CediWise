/** Checks and wording for payments. Pure: no storage, no screens. */
import { weeksCovered, type VariableMonth } from "./cycleIncome";
import { cedis, plural } from "./moneyProjects/format";
import { parseAmount } from "./moneyProjects/rentAdvance";

export type PaymentForm = { amount: string; receivedOn: string; tax: string; payer: string; note: string };
export type PaymentErrors = { amount?: string; receivedOn?: string; tax?: string };
export type PaymentFields = {
  amountReceived: number; receivedOn: string; taxWithheld: number | null; payer: string | null; note: string | null;
};

export const PAYER_MAX = 120;
export const NOTE_MAX = 500;

export function checkPaymentForm(
  form: PaymentForm,
  rules: { kind: "payment" | "opening"; earliest: string; today: string },
): { fields: PaymentFields } | { errors: PaymentErrors } {
  const amount = parseAmount(form.amount);
  const tax = form.tax.trim() ? parseAmount(form.tax) : null;
  const errors: PaymentErrors = {};
  if (amount === null || (amount === 0 && rules.kind === "payment")) errors.amount = "Enter the amount you received, like 800.";
  if (form.tax.trim() && tax === null) errors.tax = "Enter an amount, like 60, or leave it empty.";
  if (form.receivedOn > rules.today) errors.receivedOn = "Choose today or an earlier date.";
  else if (form.receivedOn < rules.earliest) errors.receivedOn = "Choose a date after you started this budget.";
  if (amount === null || Object.keys(errors).length > 0) return { errors };
  return { fields: {
    amountReceived: amount, receivedOn: form.receivedOn, taxWithheld: tax,
    payer: form.payer.trim() || null, note: form.note.trim() || null,
  } };
}

/** "You’re covered for about 9 weeks." Rounded down, so it never promises more than there is. */
export function coverMessage(month: Pick<VariableMonth, "leftNow" | "planIncome">): string {
  if (month.leftNow < 0) return `You’ve spent ${cedis(-month.leftNow)} more than has come in.`;
  const weeks = weeksCovered(month.leftNow, month.planIncome) ?? 0;
  if (weeks >= 1) return `You’re covered for about ${plural(Math.floor(weeks), "week")}.`;
  const days = Math.floor(weeks * 7);
  return days >= 1 ? `You’re covered for about ${plural(days, "day")}.` : "There’s no money left to cover the days ahead.";
}

/** The carried-in amount that makes the month end up with this much left. Null when logged money already accounts for more. */
export function carriedInForLeftNow(leftNow: number, month: Pick<VariableMonth, "received" | "used">): number | null {
  const carriedIn = Math.round((leftNow + month.used - month.received) * 100) / 100;
  return carriedIn < 0 ? null : carriedIn;
}

export function fundingMessage(month: Pick<VariableMonth, "cycleIncome" | "planIncome" | "buffer">): string {
  if (month.cycleIncome < month.planIncome) {
    return `${cedis(month.cycleIncome)} of your ${cedis(month.planIncome)} budget has come in.`;
  }
  return month.buffer > 0
    ? `Your ${cedis(month.planIncome)} budget is covered, with ${cedis(month.buffer)} kept for later months.`
    : `Your ${cedis(month.planIncome)} budget is covered.`;
}

/** Tax held back from payments dated in one calendar year. */
export function taxHeldBack(payments: { receivedOn: string; taxWithheld: number | null }[], year: string): number {
  return payments
    .filter((payment) => payment.receivedOn.startsWith(`${year}-`))
    .reduce((sum, payment) => sum + Math.round((payment.taxWithheld ?? 0) * 100), 0) / 100;
}
