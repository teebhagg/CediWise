import { formatCurrency } from "@/utils/formatCurrency";

/** Longest period the calculators accept: 50 years. */
export const MAX_MONTHS = 600;

/** A whole number of months from 1 to `max`, or null. */
export function parseMonths(value: string, max = MAX_MONTHS): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const months = Number(value.trim());
  return months >= 1 && months <= max ? months : null;
}

/** A percentage from 0 to `max`, or null. */
export function parsePercent(value: string, max = 100): number | null {
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) return null;
  const percent = Number(value.trim());
  return percent <= max ? percent : null;
}

/** "₵1,500.00", with a minus sign in front of a loss. */
export const money = (amount: number) => `${amount < 0 ? "−" : ""}₵${formatCurrency(Math.abs(amount))}`;
