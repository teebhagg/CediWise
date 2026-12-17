import { SuggestionCard } from "@/components/common/SuggestionCard";
import type { RecurringPattern } from "@/utils/smeRecurringPatterns";
import {
  SUGGESTION_DISMISS_HINT,
  SUGGESTION_DISMISS_LABEL,
  suggestionButtonLabel,
  suggestionQuestion,
} from "@/utils/smeSuggestionCopy";

export type SmeSuggestionCardProps = {
  pattern: RecurringPattern;
  onAdd: (pattern: RecurringPattern) => void;
  onDismiss: () => void;
};

/** A recurring SME entry as a suggestion. Shares its look and motion with every other suggestion. */
export function SmeSuggestionCard({ pattern, onAdd, onDismiss }: SmeSuggestionCardProps) {
  return (
    <SuggestionCard
      question={suggestionQuestion(pattern)}
      actionLabel={suggestionButtonLabel(pattern)}
      onAct={() => onAdd(pattern)}
      onDismiss={onDismiss}
      dismissLabel={SUGGESTION_DISMISS_LABEL}
      dismissHint={SUGGESTION_DISMISS_HINT}
    />
  );
}
