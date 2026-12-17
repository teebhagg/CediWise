import type { RecurringPattern } from "@/utils/smeRecurringPatterns";
import { shortName } from "@/utils/financeSuggestionCopy";

export function formatSuggestionAmount(amount: number): string {
  const whole = Number.isInteger(amount);
  return `GH₵${amount.toLocaleString("en-GH", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function titleCase(value: string): string {
  return value.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}

/** Short evidence line, 15 words at most: "Market sale: 3 times in 60 days, about GH₵500 each. Add another?" */
export function suggestionQuestion(pattern: RecurringPattern): string {
  const name = shortName(pattern.description);
  return `${name}: ${pattern.count} times in ${pattern.windowDays} days, about ${formatSuggestionAmount(pattern.medianAmount)} each. Add another?`;
}

/** Button label that names the action: "Add Coke Crates Expense". */
export function suggestionButtonLabel(pattern: RecurringPattern): string {
  const noun = pattern.type === "income" ? "Sale" : "Expense";
  const name = titleCase(pattern.description);
  return alreadyNamesKind(name, noun) ? `Add ${name}` : `Add ${name} ${noun}`;
}

/** True when the name already ends with the kind of entry ("Market sale", "Shop sales"), so it is not repeated. */
function alreadyNamesKind(name: string, noun: string): boolean {
  return new RegExp(`\\b${noun}s?$`, "i").test(name.trim());
}

export const SUGGESTION_DISMISS_LABEL = "Not now";
export const SUGGESTION_DISMISS_HINT = "Hides this suggestion for 30 days";
