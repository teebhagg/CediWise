# Phase 1 build plan: smart help and plain words on the core money screens

**Date:** 2026-12-17
**Design:** [AI on every screen, in plain words](../specs/2026-12-17-ai-everywhere-and-plain-language-design.md)
**Start after:** the 20 December release
**Status:** Plan only. Nothing is built.

**Goal:** Home, Budget, Expenses, Regular bills, Cash flow, Debts, Savings and Salary each show one useful, personal tip in plain words, and each plan gets exactly what it should.

Mobile paths are under `cediwise-mobile-app/`. Function paths are under `supabase/functions/`.

## What the code already gives us

| Need | Already there |
|---|---|
| Find budget problems and rank them | `calculators/budget-advisor.ts` → `generateAdvisorRecommendations`, used in `useBudgetScreenState.ts` |
| Days left, urgency | `calculators/thresholds.ts` |
| Money lasting to payday, safe to spend | `utils/cashFlow.ts` |
| Bills due, monthly totals | `utils/recurringHelpers.ts` |
| Debt payoff dates | `utils/debtPayoff.ts`, `calculators/loan-amortization.ts` |
| Pay and tax | `calculators/paye-ssnit.ts` |
| Off switch and gradual release | `utils/featureFlags.ts`, `mobile_feature_flags` table |
| Opening chat with a question | `app/budget/ai-chat.tsx` accepts `initialMessage` and `draftMessage` |
| Confirming an AI change | `components/features/ai/AIActionCard.tsx` |

So phase 1 is mostly joining and rewording, not new intelligence.

## Gaps found while planning

1. **Only chat checks the person's plan on the server.** `ai-analyze-budget`, `ai-analyze-cycle`, `ai-rebalance-plan`, `ai-budget-nudge` and `generate-reminders` do not. A free user could use paid AI by calling them directly.
2. **The monthly spending limit is one fixed number** for everyone (`_shared/ai/aiPolicy.ts`).
3. **Free users cannot open Budget, Regular bills, Debts, Cash flow or Insights.** Their only smart help is on Home.

---

## Part A. Limits and plans (server first)

### A1. One place that knows a person's plan
- **Create** `_shared/ai/aiEntitlement.ts` with `getAITier(admin, userId): Promise<{ tier: PlanTier; unavailable: boolean }>`.
- **Move** the subscription and paid-trial lookup out of `ai-chat/index.ts` into it. Same rules, same result.
- If the lookup fails, return `unavailable: true`. Callers answer 503 "try again"; never guess a paid plan.
- **Test:** free, active budget, active business, live trial, ended trial, ended trial already paid for, grace period, lookup error.

### A2. Limits by plan
- **Change** `_shared/ai/aiTierLimits.ts`: free chats 5 → **2** a day (proposed); budget 20 and business 50 stay.
- **Replace** `AI_MONTHLY_COST_CAP_USD` with `monthlyCostCapForTier(tier)`: free 0.10, budget 0.50, sme 1.00.
- **Change** `reserveAICost` to require the tier. Update all seven functions that call it (chat calls it twice). Making it required means the type check finds any missed caller.
- The database function already accepts the limit as a value, so **no migration is needed**.
- **Test:** each plan's limit; a person who upgrades mid-month gets the higher limit at once.

### A3. Block paid AI for free users
- Return 403 `ai_plan_required`, before any AI call or charge, from `ai-analyze-budget`, `ai-analyze-cycle` and `ai-rebalance-plan`.
- `ai-budget-nudge` and `generate-reminders`: skip free users.
- `ai-suggest-profile` stays open to free users during set-up, under their monthly limit.
- **Test:** a free account gets 403 and no new row in `ai_cost_reservations`.

### A4. Clear messages when a limit is reached
- **Change** `ai-chat` to separate three cases the app can tell apart: daily limit, monthly limit, plan needed.
- **Change** `components/features/ai/AIUnifiedChatPanel.tsx` and `utils/aiSuggestionError.ts`:

| Case | Words |
|---|---|
| Daily, free | You have used your 2 free questions today. Ask again tomorrow, or see plans. |
| Daily, paid | You have used all your questions today. Ask again tomorrow. |
| Monthly | You have reached this month's AI limit. It starts again on the 1st. Your tips still work. |

- Numbers come from the server, never typed into the app.

**Done when:** all tests pass and a free, a budget and a business test account each behave correctly against the local database.

---

## Part B. The four building blocks

### B1. Tip format
- **Create** `types/smartTip.ts`:

```ts
export type SmartTipScreen =
  | "home" | "budget" | "expenses" | "bills"
  | "cash_flow" | "debts" | "savings" | "salary";

export type SmartTip = {
  id: string;            // stable for the same situation, e.g. "budget.running_out:<categoryId>"
  kind: string;          // what "Not useful" mutes, e.g. "budget.running_out"
  screen: SmartTipScreen;
  tone: "good" | "info" | "careful";
  title: string;
  body: string;
  score: number;         // higher wins; only the top tip is shown
  action?: { label: string; run: "navigate" | "preview"; target: string };
  questions: [string, string, string]; // for "Ask about this"
};
```

### B2. Choose the tip
- **Create** `utils/smartTips/pickTip.ts`: takes tips, muted kinds and the plan; returns one tip or none.
- Free plan: Home only, no `preview` action, no AI-written text.
- Trials follow `effectiveTier`, as the rest of the app does.
- **Test:** highest score wins; equal scores always give the same winner; muted kinds skipped; free rules; empty list gives none.

### B3. Remember "Not useful"
- **Create** `stores/smartTipStore.ts`, saved on the phone **per user**: `{ kind: mutedUntil }`, 30 days.
- Clear it in `utils/resetStoresOnLogout.ts`.
- *Limit:* mutes do not follow the person to a new phone. Good enough for phase 1.

### B4. The card
- **Create** `components/features/ai/SmartTipCard.tsx` using `Card` and `PlatformPressable`.
- Title, body, one action, "Ask about this", and a "Not useful" choice with a 44-point touch area.
- No loading state: if there is no tip, show nothing.
- Follows the reduced-motion setting, reads in order in a screen reader, and works at the largest text size.
- Business and budget plans see "Ask about this" only when AI permission is on; otherwise it opens AI privacy.

### B5. "Ask about this"
- Open chat with the tip's question in `draftMessage`, so the person sees it and chooses to send. Never send automatically, as it uses one of their daily questions.

### B6. Before and after
- **Create** `components/features/ai/ChangePreviewSheet.tsx`: current amount → new amount, Confirm, Keep as it is.
- Uses the existing budget functions to save, so offline saving still works.
- After saving: "Moved ₵100 to Transport" with **Undo**, which restores both old amounts only if neither has changed since.
- **Test:** cancel changes nothing; double tap saves once; undo after another edit is refused with a clear message.

### B7. Off switch and measurement
- Add `smart_tips_v1` to `FeatureFlagName`, with its row added through a timestamped migration, switched off.
- Record: tip shown, action tapped, asked, not useful. Send **kind and screen only**, never amounts, names or categories.

---

## Part C. Screens, in this order

Each screen is one piece of work: tip rules, tests, words, then a check on both phones. Put rules in `utils/smartTips/<screen>.ts` as plain functions that take data and return tips.

**Words rule:** every number in a tip is passed in from a calculator. If a needed figure is missing, return no tip.

### C1. Budget (start here)
- **Use** the results `useBudgetScreenState` already gets from `generateAdvisorRecommendations`. Do not write a second engine.
- **Tips:** a category running out before payday; over the limit; money not given a job; on track.
- **Action:** move money from the category with the most room, shown in the preview. Never take from Savings, debt payments or a bill that is still due.
- **Replace** `BudgetReallocationBanner`, `BudgetReconcileBanner` and `BudgetUnassignedNudge` with the one card, so people do not see four warnings. Keep the actions each one offers today.
- **Example:** "Transport is going fast. You have used ₵890 of ₵1,000, and payday is 12 days away."

### C2. Home
- **Tip:** the best one across the screens that person can open.
- **Free users:** from saved expenses, savings, pay or missing set-up details only. One tip, changing at most once a day.
- **Paid:** "You can spend about ₵85 a day until payday", only when the balance and bills are up to date enough for `cashFlow.ts` to answer.
- Respect the existing Home order of reminders; the tip never pushes down an account or saving problem.

### C3. Expenses
- **Tips:** biggest change from the same days last month; a possible repeat (same amount and category on the same day).
- **Smart fill:** when adding, suggest the category the person used most for the same note. Needs at least two past matches. Paid only.

### C4. Regular bills
- **Tips:** bills due before payday and their total; a payment seen three months in a row that is not saved as a bill.
- The action opens the add-bill form already filled in. It never saves by itself.

### C5. Cash flow
- **Tip:** the day money may run out and the one change that helps most.
- If the balance is old, the tip is "Update your balance to see if your money will last".

### C6. Debts
- **Tips:** which debt to pay first and why; what ₵50 more each month would change.
- Show interest savings only when the interest rate is known.

### C7. Savings
- **Tip:** progress and a realistic weekly amount. Use the person's goal name from MEMORY.md only when the app already has it.
- Free users do not see this card here; it can be their Home tip.

### C8. Salary
- **Tip:** "Out of ₵5,000 you take home ₵3,939", with where the rest goes.
- Free users see the result in plain words as part of the calculator, not as a tip.

---

## Part D. Plain words

### D1. Word list in code
- **Create** `docs/WRITING_GUIDE.md` from section 7 of the design: rules, word list, examples.
- **Create** `constants/plainWords.ts` with the banned words and their replacements.

### D2. Automatic check
- **Create** `utils/__tests__/plainWords.test.ts`. It reads on-screen text from `app/`, `components/` and `constants/`, and fails on banned words.
- Start with a saved list of today's failures that may only get shorter. Skip quizzes, glossary, lessons, terms and privacy policy.

### D3. Rewrite
- Rewrite each Part C screen together with its tip, then Waiting to save, set-up questions and AI privacy.
- Update tests that check old wording, and the feature guides and tour text for those screens.
- **Owner must approve** tax, privacy and payment wording before release.

### D4. Same voice in chat
- Add the writing rules and word list to `_shared/ai/aiPromptTemplates.ts`.
- Re-run the ten money questions, investment questions and scam questions used on 16–17 December. Figures and safety answers must stay correct.

### D5. Reading check
- Ten rewritten screens, at least five everyday users. Fix anything two or more misread.

---

## Part E. What the AI remembers

- Let people **remove or correct** one remembered item in `app/profile/ai-privacy.tsx`, through the existing `ai-consent` function.
- Check permission is still on, and change only the signed-in person's own row.
- Show it as normal headings and lists, not raw `#` and `-` marks.
- **Test:** one person cannot change another's memory; a removed item is gone from the next chat.

---

## Order and checks

| Step | Work | Needs |
|---|---|---|
| 1 | A1 → A4 | Pending AI fixes committed |
| 2 | B1 → B7 | — (can run beside step 1) |
| 3 | D1, D2 | — |
| 4 | C1 Budget, with its words | Steps 2, 3 |
| 5 | **Stop and review Budget on both phones with the owner** | Step 4 |
| 6 | C2 → C8, with their words | Owner is happy with step 5 |
| 7 | D4, D5, E | Steps 1, 6 |
| 8 | Switch on for 10%, then 50%, then everyone | All above |

**Every screen must pass before moving on:**
- [ ] Two people with different money get different tips
- [ ] Works offline and with AI turned off
- [ ] New user and empty data show a helpful tip or nothing
- [ ] Free, budget and business each see the right thing
- [ ] Figures match the calculator exactly
- [ ] Largest text size, screen reader and reduced motion
- [ ] iPhone and Android
- [ ] All app tests and the type check pass

**Switching it on needs:** the AI permission migration and functions live, and the new app version in both stores. Old app versions keep working because the tips are new code behind the off switch.

**Not in phase 1:** AI-written tip text, type-to-add, plain-word search, MoMo, business and learning screens. Tips use ready sentences first; we add AI wording in phase 2 if it clearly reads better.

## Commits

One per part or screen, for example `feat(supabase): set AI limits by plan`, `feat(mobile): add smart tip to Budget`. Each needs the owner's approval first.

## Still open

1. Is **2 free chats a day** right? It is 5 today. Two a day, used every day, costs about $0.09–0.17 a month, so even this can meet the $0.10 limit.
2. Who can help find five everyday users for the reading check?
