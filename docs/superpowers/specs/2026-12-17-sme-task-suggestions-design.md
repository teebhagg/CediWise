# SME task suggestions (design)

Status: approved in brainstorming, 2026-12-17. Not committed.

## Goal
On SME screens, replace generic AI questions with task suggestions grounded in the user's own ledger. Example: "You've logged Coke crates 4 times in 60 days, about ₵240 each. Add a Coke crates expense?" with the button "Add Coke Expense".

## Decisions
- Patterns are detected by rules on the device from the local ledger. No AI call, no network, no new consent.
- Pattern rule: 3 or more entries with the same normalised description. Amounts within 20% of the median. Every gap between entries must fit one cadence: weekly (5–9 days) or monthly (27–33 days).
- Look-back: weekly patterns use the last 60 days. Monthly patterns use the last 100 days, because three monthly entries span more than 60 days. (Changed from the first draft during implementation: a 60-day window can never hold three monthly entries.)
- Normalised description: trimmed, lower-case, internal spaces collapsed. Income and expense patterns both count, keyed by type plus description.
- Screens: business home (top of the tile area), transactions list (above search), batch entry (above the form, new entries only).
- At most one card per screen: the strongest pattern (most entries, then most recent).
- Button opens batch entry prefilled (type, description, category, median amount, last payment method, today's date). Nothing is saved automatically.
- Dismiss hides that pattern key for 30 days, stored on the device (AsyncStorage).
- The generic AI chips on the transactions and batch screens are removed. The AI chat remains for questions.

## Units
- `utils/smeRecurringPatterns.ts`: pure function `detectRecurringPatterns(transactions, today, dismissed)` returns ranked patterns. Inputs: `SMETransaction[]`, a `YYYY-MM-DD` day, and a map of dismissed keys to expiry times.
- `utils/smeSuggestionDismissals.ts`: read/write dismissals with expiry (AsyncStorage key `sme_suggestion_dismissals`). Invalid stored data is ignored.
- `hooks/useSmeTaskSuggestion.ts`: returns the top pattern and a dismiss function for the current user.
- `components/features/sme/SmeSuggestionCard.tsx`: presentational card (copy, button, dismiss).
- `app/(sme)/batch-transaction.tsx`: accepts optional prefill route params; existing create/edit flow unchanged.

## Data flow
Ledger (`useSmeLedger().transactions`) → `detectRecurringPatterns` → `useSmeTaskSuggestion` → card → batch route params → batch form (user saves).

## Error handling
- No pattern, or invalid transaction rows (non-finite amount, bad date): no card, no error shown.
- Dismiss storage failure: the card still hides for the session.
- Prefill params malformed: ignored, blank form.

## Testing
- Jest table tests for the detection rules: threshold, window edges, amount tolerance, gap regularity, normalisation, one-off entries, income versus expense keys, ranking.
- Jest tests for dismissal expiry and invalid stored data.
- Component tests for the card copy, button, and dismiss.
- Simulator check of the three screens.

## Out of scope
AI-written suggestions, cross-device dismissal sync, memory-file changes, Android-specific verification.
