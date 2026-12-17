import type { FinanceSuggestion } from "@/utils/financeSuggestions";

/** Whole cedis print without decimals; anything else prints with two, so ₵225.10 never shows as ₵225.1. */
export function cedis(amount: number): string {
  const whole = Number.isInteger(amount);
  return `₵${amount.toLocaleString("en-GH", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Names in the copy are capped at three words so every question stays short. */
export function shortName(value: string, maxWords = 3): string {
  return value.trim().split(/\s+/).slice(0, maxWords).join(" ");
}

function titleCase(value: string): string {
  return value.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}

/** Question and button for a finance suggestion. Every question stays at 15 words or fewer. */
export function financeSuggestionCopy(
  s: FinanceSuggestion,
  context: { daysLeft: number | null; interestRate?: number | null },
): { question: string; action: string } {
  if (s.kind === "raise_limit") {
    const name = shortName(s.categoryName);
    const action = `Raise ${titleCase(name)} Limit`;
    if (s.over) {
      return {
        question: `${name} is over budget: ${cedis(s.spent)} of ${cedis(s.currentLimit)}. Raise to ${cedis(s.newLimit)}?`,
        action,
      };
    }
    return {
      question: `${name}: ${cedis(s.spent)} of ${cedis(s.currentLimit)} used, ${context.daysLeft ?? 0} days left. Raise to ${cedis(s.newLimit)}?`,
      action,
    };
  }
  if (s.reason === "due") {
    return {
      question: `${shortName(s.debtName)} payment of ${cedis(s.amount)} is due soon. Record it?`,
      action: `Record ${cedis(s.amount)} Payment`,
    };
  }
  const rate = context.interestRate != null ? ` Its interest is ${context.interestRate}%.` : "";
  return {
    question: `Pay ${cedis(s.amount)} extra on ${shortName(s.debtName)}?${rate}`,
    action: `Pay ${cedis(s.amount)} Extra`,
  };
}

/** Compact copy for the header strip: a name, one line of evidence, and a short action. */
export function financeStripCopy(
  s: FinanceSuggestion,
  context: { interestRate?: number | null },
): { title: string; subtitle: string; action: string } {
  if (s.kind === "raise_limit") {
    const name = shortName(s.categoryName);
    return {
      title: s.over ? `${name} over budget` : `${name} nearing limit`,
      subtitle: `${cedis(s.spent)} of ${cedis(s.currentLimit)} · raise to ${cedis(s.newLimit)}`,
      action: "Raise Limit",
    };
  }
  if (s.reason === "due") {
    return {
      title: `${shortName(s.debtName)} due soon`,
      subtitle: `${cedis(s.amount)} payment`,
      action: `Record ${cedis(s.amount)}`,
    };
  }
  return {
    title: `Extra payment on ${shortName(s.debtName)}`,
    subtitle: context.interestRate != null ? `${context.interestRate}% interest · highest of your debts` : "Highest interest of your debts",
    action: `Pay ${cedis(s.amount)}`,
  };
}
