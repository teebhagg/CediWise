import { formatConstraintBlock } from "./suggestionConstraints.ts";

/**
 * The model picks a realistic set of lines and rough amounts. normalizeProfileSuggestion then applies the
 * caps and makes every bucket add up, so the model is not asked to do that arithmetic.
 */
export const SUGGEST_PROFILE_SYSTEM_PROMPT = `You build a first monthly budget for a person in Ghana from their income, life stage and preferences.

Return one JSON object only:
{"templateKey":"smart|balanced|moderate|survival|aggressive_savings","templateReason":"<1-2 friendly sentences on why this fits them>","budgetSplit":{"needsPct":0-1,"wantsPct":0-1,"savingsPct":0-1,"reason":"<12 words max>"},"categories":[{"id":"<unique>","name":"","bucket":"needs|wants|savings","suggestedLimit":0,"reason":"<12 words max>","confidence":0-1}],"recurringExpenses":[{"id":"<unique>","name":"","amount":0,"bucket":"needs|wants|savings","reason":"<12 words max>","confidence":0-1}],"goals":[{"type":"emergency_fund|project|investment","name":"","amount":0,"timelineMonths":0,"reason":"<12 words max>","confidence":0-1}]}

RULES
- Amounts are plain numbers in GHS per month, realistic for this income in Ghana. Stay within HARD CAPS. Totals only need to be close; the app balances them
- The three split shares add up to 1
- Variable spending (groceries, transport, dining, entertainment) goes in categories; fixed bills (rent, utilities, subscriptions, insurance, school fees) go in recurringExpenses. Never list the same expense twice
- Income below 3000: only 3-5 essential categories and 1-2 bills, no luxuries or subscriptions, and realistic housing such as a shared room. Otherwise 5-8 categories and 2-4 bills
- Transport is always a need
- Include every Top Priority Expense by name with a meaningful amount before filling the rest
- Always include a wants category named exactly "Others" with suggestedLimit 0
- 1-2 goals. Never name a specific investment product`;

/** Normalize pay period strings from clients (e.g. vitals wizard uses bi_weekly). */
export function convertToMonthlyIncome(
  salary: number,
  incomeFrequency: string | null | undefined,
): number {
  if (!Number.isFinite(salary) || salary < 0) return 0;

  const raw = (incomeFrequency ?? "monthly").trim().toLowerCase();
  const key = raw.replace(/\s+/g, "_").replace(/-/g, "_");

  switch (key) {
    case "weekly":
      return (salary * 52) / 12;
    case "bi_weekly":
    case "biweekly":
      return (salary * 26) / 12;
    case "monthly":
      return salary;
    case "annual":
    case "yearly":
      return salary / 12;
    default:
      return salary;
  }
}

export interface SuggestProfileInput {
  salary: number;
  autoTax: boolean;
  /** Pay period for \`salary\`; converted to monthly via \`convertToMonthlyIncome\`. */
  incomeFrequency?: string | null;
  /** Client-computed monthly budget income (net when autoTax). Preferred over gross conversion. */
  monthlyBudgetIncome?: number;
  lifeStage: string | null;
  spendingStyle: string | null;
  financialPriority: string | null;
  interests: string[];
  priorityExpenses: string[];
  existingRecurring: string[];
  country: string;
}

export function formatSuggestProfileUserPrompt(input: Partial<SuggestProfileInput>): string {
  const {
    salary = 0,
    autoTax = false,
    incomeFrequency = "monthly",
    monthlyBudgetIncome,
    lifeStage = "Unknown",
    spendingStyle = "Unknown",
    financialPriority = "Unknown",
    interests = [],
    priorityExpenses = [],
    existingRecurring = [],
    country = "GH",
  } = input;

  const grossMonthly = convertToMonthlyIncome(salary, incomeFrequency);
  const monthlyIncome =
    typeof monthlyBudgetIncome === "number" &&
    Number.isFinite(monthlyBudgetIncome) &&
    monthlyBudgetIncome > 0
      ? monthlyBudgetIncome
      : grossMonthly;

  const incomeNote =
    autoTax && monthlyIncome !== grossMonthly
      ? `Net take-home after tax (gross monthly equivalent: ${grossMonthly})`
      : `Normalized monthly equivalent from salary ${salary} at frequency "${incomeFrequency ?? "monthly"}"`;

  const constraintBlock = formatConstraintBlock(monthlyIncome, lifeStage);

  return `
=== USER PROFILE ===
Country: ${country}
TOTAL MONTHLY INCOME: ${monthlyIncome} (${incomeNote}; use ONLY this figure for all budget math.)
Auto Tax Calculation: ${autoTax ? "Enabled" : "Disabled"}
Life Stage: ${lifeStage ?? "Unknown"}
Spending Style: ${spendingStyle ?? "Unknown"}
Financial Priority: ${financialPriority ?? "Unknown"}
Interests: ${interests.join(", ") || "None"}
Top Priority Expenses (max 5, MUST shape the budget): ${priorityExpenses.join(", ") || "None"}
Existing Expenses Already Added: ${existingRecurring.join(", ") || "None"}

${constraintBlock}

Return the JSON budget.
`;
}
