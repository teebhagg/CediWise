import type { ExpenseCategoryChoice } from "@/utils/expenseEntry";
import { formatCurrency } from "@/utils/formatCurrency";

export type ExpenseCategorySelectProps = {
  /** Most recently used first. */
  choices: ExpenseCategoryChoice[];
  value: string | null;
  onSelect: (id: string) => void;
};

const BUCKETS = [
  { bucket: "needs", title: "Needs" },
  { bucket: "wants", title: "Wants" },
  { bucket: "savings", title: "Savings" },
] as const;

const RECENT_COUNT = 3;
/** Below this many categories a "Recent" group only adds noise. */
const RECENT_THRESHOLD = 6;

/** Menu groups; each category appears once. */
export function groupCategoryChoices(choices: ExpenseCategoryChoice[]) {
  const recent =
    choices.length > RECENT_THRESHOLD ? choices.slice(0, RECENT_COUNT) : [];
  const rest = choices.filter((choice) => !recent.includes(choice));
  return [
    { title: "Suggested", choices: recent },
    ...BUCKETS.map(({ bucket, title }) => ({
      title,
      choices: rest.filter((choice) => choice.bucket === bucket),
    })),
  ].filter((group) => group.choices.length > 0);
}

export function describeRemaining(remaining: number | null): string | null {
  if (remaining === null) return null;
  return remaining < 0
    ? `₵${formatCurrency(-remaining)} over`
    : `₵${formatCurrency(remaining)} left`;
}

export function describeSelection(choice: ExpenseCategoryChoice): string {
  const bucket = BUCKETS.find((b) => b.bucket === choice.bucket)!.title;
  return [bucket, describeRemaining(choice.remaining)].filter(Boolean).join(" · ");
}
