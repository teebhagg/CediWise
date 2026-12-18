import type { PaymentMethod, TransactionType } from "@/types/sme";
import type { RecurringPattern } from "@/utils/smeRecurringPatterns";

/** Values a suggestion can pre-fill on the batch entry form. Anything invalid is dropped. */
export type SmePrefill = {
  type?: TransactionType;
  description?: string;
  category?: string;
  amount?: string;
  paymentMethod?: PaymentMethod;
};

const PAYMENT_METHODS: readonly PaymentMethod[] = ["cash", "momo", "bank", "card", "cheque", "other"];
const MAX_DESCRIPTION = 80;
const MAX_CATEGORY = 60;

function text(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().slice(0, max);
  return trimmed || undefined;
}

/** Route params that open the batch entry form pre-filled from a pattern. */
export function suggestionRouteParams(pattern: RecurringPattern): Record<string, string> {
  const params: Record<string, string> = {
    prefillType: pattern.type,
    prefillDescription: pattern.description,
    prefillCategory: pattern.category,
    prefillAmount: String(pattern.medianAmount),
  };
  if (pattern.lastPaymentMethod) params.prefillPaymentMethod = pattern.lastPaymentMethod;
  return params;
}

/** Route params that open the batch entry form with an existing entry copied in (for "Log again"). */
export function logAgainRouteParams(entry: {
  type: TransactionType;
  description: string;
  category: string;
  amount: number;
  paymentMethod: PaymentMethod | null;
}): Record<string, string> {
  return suggestionRouteParams({
    type: entry.type,
    description: entry.description,
    category: entry.category,
    medianAmount: entry.amount,
    lastPaymentMethod: entry.paymentMethod,
  } as RecurringPattern);
}

/** Reads route params like `prefillDescription`. Malformed values are ignored, so the form simply stays blank. */
export function parseSmePrefill(params: Record<string, unknown>): SmePrefill {
  const out: SmePrefill = {};
  if (params.prefillType === "income" || params.prefillType === "expense") out.type = params.prefillType;
  const description = text(params.prefillDescription, MAX_DESCRIPTION);
  if (description) out.description = description;
  const category = text(params.prefillCategory, MAX_CATEGORY);
  if (category) out.category = category;
  const amount = Number(params.prefillAmount);
  if (typeof params.prefillAmount === "string" && Number.isFinite(amount) && amount > 0) {
    out.amount = String(Math.round(amount * 100) / 100);
  }
  const method = params.prefillPaymentMethod;
  if (typeof method === "string" && (PAYMENT_METHODS as readonly string[]).includes(method)) {
    out.paymentMethod = method as PaymentMethod;
  }
  return out;
}
