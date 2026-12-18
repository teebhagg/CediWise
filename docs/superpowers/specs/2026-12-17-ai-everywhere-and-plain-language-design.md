# AI on every screen, in plain words

**Date:** 2026-12-17
**Status:** Approved by the owner on 2026-12-17, with one change: free users get little or no AI on screens, and a daily limit. No code has been changed.
**Build steps:** [Phase 1 plan](../plans/2026-12-17-ai-everywhere-phase-1.md)
**Builds on:** [AI assistance improvements](../../features/ai-assistance/IMPROVEMENTS.md) (items A0–D10)

## 1. What we are building

Two things that depend on each other:

1. **Smart help on every screen.** Each screen notices something useful about *this* person's money and offers one next step.
2. **Plain words everywhere.** Anyone who can read a MoMo message can understand every screen.

**It works when** a person opens any screen and can answer three questions in five seconds: *What is going on? Does it matter to me? What can I do now?*

## 2. The main decision: how the AI gets onto every screen

| Option | How it feels | Problem |
|---|---|---|
| A. Chat button on every screen | Easy to add | The person must know what to ask. Most will not. |
| B. Call the AI each time a screen opens | Feels smart | Slow, costly, fails offline, and can get figures wrong. |
| **C. The app works out the facts; the AI explains and talks (recommended)** | Instant, works offline, personal | More design work at the start. |

**Choose C.** The app already has calculators for payoff dates, money lasting until payday, moving money between categories and duplicate receipts. They are tested and free to run. The AI's job is to choose words, answer questions and prepare actions. This also fits what we learned in testing: the AI gave wrong answers until the app gave it finished figures.

```
person does something
   → app checks their numbers on the phone
   → app picks the ONE most useful thing for this screen
   → words come from a ready sentence, or from the AI when it adds something
   → person taps: Do it / Ask about this / Not useful
   → app remembers what helped
```

## 3. What the person sees: four building blocks

Every screen uses these same four pieces, so the app feels like one product.

| Piece | What it is | Rule |
|---|---|---|
| **Smart tip** | One short card: what we noticed, why it matters, one button | Maximum one per screen. No tip is better than a weak tip. |
| **Smart fill** | The app fills in a likely answer (category, amount, date) | Always shown as a suggestion the person can change. |
| **Ask about this** | Small button that opens chat already knowing the screen and the item | Opens with three ready questions, so nobody faces an empty box. |
| **Do it for me** | The AI prepares a change; the person sees before and after, then confirms | Nothing changes without a tap. Undo is available afterwards where the change can be reversed. |

**Example, on Expenses**

> **Transport is going fast**
> You have used ₵890 of ₵1,000, and payday is 12 days away.
> [Move ₵100 from Eating out]  [Ask about this]  ⋯ Not useful

### What makes it feel premium

- The tip is there when the screen opens. No spinner, no "AI is thinking" on normal screens.
- It uses their real goal: "₵200 closer to your June wedding", not "Good saving!".
- It is quiet. If someone says "Not useful", that kind of tip stops for 30 days.
- It notices good news too, not only problems.
- It never blames. "Food went over by ₵76" and not "You overspent".
- Cards arrive with one soft movement and respect the phone's reduced-motion setting.
- Tips can be read by a screen reader and still fit with large text.

## 4. What makes it personal

Every tip and answer uses these, in this order:

1. **Their numbers now:** take-home pay, spending, bills, debts, days to payday.
2. **Their goal and family:** from MEMORY.md (shown under Profile → AI privacy).
3. **What they told the AI:** for example "I send my mother ₵300 every month".
4. **Their normal:** what they usually spend on each category, from past months. *New. Calculated by the app.*
5. **What they respond to:** tips they used or dismissed. *New.*

**Test for "personal":** swap in another person's data. If the sentence would still be true, it is not personal and must not be shown.

**New users** have little data. For the first month, show helpful set-up tips ("Add your rent so we can tell you what is safe to spend") and do not pretend to know them.

## 5. Every screen: what the smart help does

**Where it runs:** *Phone* = worked out by the app, free, works offline. *AI* = needs internet and the person's permission.
**Phase** refers to section 9.

### Everyday money

| Screen | Smart help | Where | Phase |
|---|---|---|---|
| Home | "Today" card: safe-to-spend amount until payday and the most important thing to do | Phone; AI wording on paid plans | 1 |
| Budget | Which category will finish before payday, with a ready move to fix it | Phone, then Do it for me | 1 |
| Add expense | Guess category from past entries; warn if it looks like a duplicate | Phone | 1 |
| Add many expenses | Type or paste "waakye 25, trotro 12, airtime 10" and get a list to check | AI | 2 |
| Expenses list | "Biggest change from last month"; ask in plain words, e.g. "food in November" | Phone; search uses AI | 1 / 2 |
| Categories | Limits that never match real spending, with a better number from past months | Phone | 2 |
| Income | Notice pay that is missing or different from usual | Phone | 2 |
| Insights | Two-sentence summary of the month above the charts | AI | 2 |
| Will my money last? (cash flow) | The day money may run out, and the one change that helps most | Phone | 1 |
| Regular bills | Bills due before payday; payments that repeat but are not saved as bills | Phone | 1 |
| Budget templates | Recommend one template and say why for this person | Phone | 3 |
| Budget settings | Explain what each choice will change, using their own figures | Phone | 3 |

### Debt and savings

| Screen | Smart help | Where | Phase |
|---|---|---|---|
| Debts | Which debt to pay first and why; what ₵50 more each month would change | Phone; AI explains | 1 |
| Savings | Progress to their named goal and a realistic weekly amount | Phone | 1 |
| T-bill and other calculators | Explain the result in one sentence. No advice to buy | Phone | 3 |

### Pay and tax

| Screen | Smart help | Where | Phase |
|---|---|---|---|
| Salary calculator | "Out of ₵5,000 you take home ₵3,939. Here is where the rest goes" | Phone | 1 |
| Payslip check | Say if the tax looks different from expected and what to ask HR | Phone | 2 |

### MoMo

| Screen | Smart help | Where | Phase |
|---|---|---|---|
| Import MoMo | Suggest a category from past choices for the same person or shop | Phone | 2 |
| MoMo review | Group similar payments: "5 payments to Melcom. Put all in Shopping?" | Phone | 2 |

MoMo message text stays off the AI. Only the saved expense (amount, category, date) is used, as today.

### Business

| Screen | Smart help | Where | Phase |
|---|---|---|---|
| Business home | Profit this month compared with last, and the main reason | Phone; AI wording on paid plans | 2 |
| Add sale or cost, add many | Guess category; notice unusual amounts | Phone | 2 |
| Scan receipt | Fill in the form; warn if already saved. Extends what exists | Receipt reader + phone | 2 |
| Sale or cost details | "This supplier costs 12% more than last month" | Phone | 3 |
| VAT limit tracker | Roughly when sales may reach ₵750,000, and what to prepare | Phone | 2 |
| Business set-up | Suggest categories for the kind of business | Phone | 3 |

### Learning

| Screen | Smart help | Where | Phase |
|---|---|---|---|
| Learn home | One lesson that matches what is happening in their money | Phone | 2 |
| Lesson and quiz | "Explain it more simply" and an example using their own numbers | AI, limited to the approved lesson | 3 |
| Glossary | "What this means for you" under each word | Phone | 3 |
| Module complete, scoreboard | One small action to try with real money | Phone | 3 |

### Getting started and account

| Screen | Smart help | Where | Phase |
|---|---|---|---|
| Welcome slides | None of their data exists yet. Ask their main goal early so the rest is personal | Phone | 2 |
| Set-up questions | Suggest a starting budget and explain it. Exists; failures fixed locally on 17 Dec | AI | 1 |
| Profile | "Add your payday to get better tips": only missing details that improve help | Phone | 2 |
| AI privacy | See, correct and delete what the AI remembers. Seeing exists; correcting is new | — | 1 |
| Notifications | One weekly summary; a daily limit that already exists in the code | AI | 2 |
| Feedback | Suggest a likely fix before sending | Phone | 3 |
| Waiting to save (sync) | Plain reason why something has not saved and what to do | Phone | 1 |
| What's new, guides | Show the new thing that matters to this person first | Phone | 3 |
| Plans and upgrade | Show which plan fits how they use the app, including "Free is enough for you" | Phone | 3 |

### Screens that get plain help, not AI

Sign-in, code entry, the payment step, security, terms and privacy policy. A wrong or surprising AI message here can lock someone out, cost them money or misstate a legal promise. These get clear words, good error messages and a support link.

## 6. Rules for every smart feature

1. **The app does the maths.** The AI may only repeat figures it was given. If its answer contains another figure, show the ready sentence instead.
2. **Nothing changes without a tap.** Show before and after.
3. **Ask permission first.** Without AI permission, phone-only tips still work and nothing is sent out.
4. **No investment picks, no tax rulings, always warn about scams.** Already in the chat rules; apply them to every new AI feature.
5. **Never block the task.** If help is slow or fails, the screen works as if it were not there.
6. **Say when unsure.** "About", "may", and what is missing: "Add your rent for a better answer".
7. **Every feature has an off switch** using the existing `mobile_feature_flags` table, with gradual release.
8. **Do not send more than needed**, and never put money amounts in analytics.

## 7. Plain words

### What we found

The app has about 3,800 pieces of on-screen text. A keyword search flags about 730 with technical words; about 420 of those are in quizzes and the glossary, where the words are being taught. That leaves **roughly 300 to rewrite**. Some flagged text will be fine, and some hard sentences without these keywords will be missed, so each screen also needs a person to read it.

### Writing rules

1. Write like you are explaining to your aunt at the market.
2. One idea per sentence. Aim for 12 words or fewer, 20 at most.
3. Use the same word for the same thing everywhere.
4. Say what happened, then what to do.
5. Buttons say what they do: "Save expense", not "Submit".
6. Never mention servers, sync, queues, caches or providers.
7. Keep official words people will see on a payslip or letter (SSNIT, PAYE, VAT), and explain them the first time on each screen.
8. Simple does not mean childish. No baby talk, no forced Pidgin.
9. No blame, no fear.

### Word list

| Now | Use |
|---|---|
| Net income, net take-home | Take-home pay |
| Gross salary | Full salary (before deductions) |
| PAYE | Income tax (PAYE) |
| SSNIT contribution | Pension (SSNIT) |
| Deductions | Money taken out |
| Budget cycle | Budget month |
| Bucket | Group (Needs, Wants, Savings) |
| Allocate, allocation | Share out; amount for |
| Reallocate, rebalance | Move money |
| Surplus | Money left over |
| Deficit, overspend | Went over |
| Rollover | Carry over to next month |
| Recurring expenses | Regular bills |
| Cash flow, runway | Will my money last? |
| Projected | Expected |
| Discretionary | Extra spending |
| Outstanding balance | What you still owe |
| Principal | Amount you borrowed |
| Snowball | Smallest debt first |
| Avalanche | Highest interest first |
| Turnover | Total sales |
| Threshold | Limit |
| Ledger | Sales and expenses book |
| Sync | Save online |
| Queued, pending | Waiting to save |
| Reversal (MoMo) | Money returned |
| Provider (sign-in) | Google or Apple account |
| Consent | Permission |
| Vitals | Your details |

"Budget month" needs care: some people are paid weekly or mid-month. Show the dates beside it ("25 Nov – 24 Dec"), and test the term in the reading check below.

### Real examples from the app

| Screen | Now | Better |
|---|---|---|
| Budget | Your changes stay queued and sync when you're back online. | You are offline. Your changes are safe and will save when you are back online. |
| Budget | Category limits exceed your net income envelope. Review allocations or turn off auto-allocate on recurring bills. | Your budget is more than your take-home pay. Lower a category, or stop adding bills automatically. |
| Cash flow | Monthly income is excluded until you confirm a net take-home amount. Existing saved income may come from legacy gross or combined income data. | Tell us how much reaches your hand each month, so we can work this out. |
| Business | Turnover Threshold | VAT limit tracker |
| Business | Transaction added to sync queue | Saved on this phone. It will save online soon. |
| Savings | Total you've built in CediWise from your starting balance and cycle-end surpluses (not linked to bank balances). | What you started with, plus money left over each month. This is not your bank balance. |
| Salary | Enter your gross salary to compute SSNIT, PAYE, and net take-home. | Enter your full salary to see your pension, tax and take-home pay. |
| Debts | Void pending sync | Cancel this change |
| Chat | Snowball vs Avalanche: which is better for me? | Which debt should I pay first? |
| Security | Connect a provider to this account. | Add another way to sign in. |
| AI privacy | When enabled, the financial context needed for a request… may be sent to Groq. | When AI is on, we send the money details it needs to answer you to a company called Groq. |

The last row and all privacy, tax and payment wording must keep the same meaning and needs the owner's approval before release. The terms and privacy policy stay as legal text, with a short plain summary above each.

### Keeping it plain

- Put the word list in one document that writers, developers and the AI prompt all use.
- Add a test that fails when a banned word appears in new on-screen text, with an allowed list for lessons and legal pages.
- Give the AI the same rules, so chat and screens sound the same.
- **Reading check:** show 10 rewritten screens to at least 5 everyday users who do not work in finance or tech. Each should explain the screen back correctly. Rewrite anything two or more people misread.

Twi and other languages are not in this plan. Plain English comes first and makes later translation easier.

## 8. Cost and plans

- **Phone tips cost nothing to run**, but they are part of what people pay for. Free users get one on Home only.
- **AI wording is cheap if kept short.** The nearest measured call (memory saving, about 670 tokens) cost about $0.00025. Three short AI messages a day would be about **$0.02–0.03 per person each month**. This is an estimate; measure it in phase 1.
- **Reuse answers.** Save each AI sentence and only write a new one when the numbers behind it change.
- **Chat is the main cost**, at about $0.0015–0.0028 each.
- **Today's limit of $0.10 per person each month must change first.** It stops chat after about 35–65 messages, while plans promise 5, 20 or 50 a day. Proposed: $0.10 free, $0.50 budget, $1.00 business. When the limit is reached, phone tips continue.

| | Free | Budget | Business |
|---|---|---|---|
| Smart tips | One on Home | Every screen they can open | Every screen |
| Smart fill, Do it for me | No | Yes | Yes |
| AI-written text on screens | No | Yes | Yes |
| Chat | 2 a day (5 today) | 20 a day | 50 a day |
| Monthly AI spending limit | $0.10 | $0.50 | $1.00 |

Business trials count as Business. Plain words are for everyone, on every plan. The free chat number is a proposal; the owner asked for a daily limit but did not give a number.

The monthly limit can still stop a very heavy user before the daily one does: $0.50 is about 180–330 chats and $1.00 about 360–660. Show "You have reached this month's AI limit" in that case, never an error.

No price changes are proposed.

## 9. Order of work

**Nothing here should go into the 20 December release.** It is three days away, and that release still has open P0 items.

| Phase | What | Done when |
|---|---|---|
| **0. Make it safe** (right after release) | Commit the pending AI fixes; agree spending limits; deploy AI permission and limits; finish the word list | Live AI shows correct figures and no one is cut off early |
| **1. Core money screens** | Build the four pieces once. Use them on Home, Budget, Expenses, Regular bills, Cash flow, Debts, Savings, Salary. Rewrite the words on those screens. Let people correct what the AI remembers | Every phase 1 tip is tested with real figures, works offline and can be dismissed |
| **2. Faster and deeper** | Type-to-add, plain-word search, monthly summary, MoMo grouping, business screens, lesson matching, weekly summary | Cost per person is under the agreed limit |
| **3. Everything else** | Remaining screens in section 5, remaining words | Every screen in section 5 is ticked off |

Each phase gets its own detailed build plan. Within a phase, finish one screen fully (tip, words, tests, both phones) before starting the next. **Start with Budget:** it has the most existing pieces to reuse.

### How to add smart help to one screen

1. Write the one question a person has on this screen.
2. Find the calculator that already answers it. Build one only if none exists.
3. Write the ready sentence in plain words, with a version for new users and one for no data.
4. Choose the single best action. Show before and after if it changes anything.
5. Add "Ask about this" with three ready questions.
6. Decide if AI wording adds anything. If not, stop here.
7. Rewrite the rest of the screen using the word list.
8. Check it: two different people get different tips; offline; AI off; no data; large text; screen reader; iPhone and Android.
9. Release to a small group with the off switch, then widen.

## 10. How we know it works

| Measure | Target to start with |
|---|---|
| People who tap the action on a tip | 15% or more |
| "Not useful" taps | Under 10% for each kind of tip; above 20%, switch that kind off |
| Wrong figures shown | Zero |
| AI answers that fail | Under 1% |
| Reading check | 4 of 5 people explain the screen correctly |
| Still using the app after 30 days | Higher than a small group that does not get tips |

These targets are starting guesses, not based on past results. Reset them after the first month.

## 11. Main risks

| Risk | What we do |
|---|---|
| Too many tips, so people ignore or delete the app | One per screen, 30-day mute, existing daily notification limit |
| Wrong advice about money | App does the maths; person confirms; tests for each tip |
| People feel watched | Clear permission, visible memory, easy delete, phone-only tips without AI |
| Simple words change a legal or tax meaning | Owner approves tax, privacy and payment wording |
| Cost grows with users | Limits for each person, reused answers, cost checked weekly |
| Most AI use depends on one company (Groq) | Ready sentences always work without it |

## 12. Owner decisions

1. **Approach:** option C approved.
2. **Spending limits:** $0.10 / $0.50 / $1.00 per person each month approved.
3. **Free and paid split:** approved, with the stricter free plan now in section 8. Open: is 2 free chats a day right?
4. **Words:** word list approved as written. "Budget month" and "Regular bills" still go through the reading check.
