# AI, automation and memory audit

**Last reviewed:** 2027-01-01
**Evidence:** current working-tree source, plus read-only metadata and row counts from the hosted project used by the production build profile. No message, memory or financial content was read. No live inference, push or device test was run. Nothing was deployed.

## Summary

The app has safe foundations (permission, cost limits, confirm-before-write), but almost no working autopilot. In production no schedule runs any AI or money automation. Some AI actions say "Applied" when nothing was saved. AI memory lost data; those faults are fixed in local source.

## What runs today

| Automation | Trigger | State |
| --- | --- | --- |
| New budget cycle and unspent money to Savings | App start, foreground or reconnect; default on | In source. Server runner exists, not scheduled |
| Regular bills reserve category limits | Budget calculation | In source. Reserves only; does not log the expense or remind |
| Budget suggestions / rebalance | User opens and confirms | In source |
| MoMo auto-add (Android) | SMS | Off in all build profiles, by design |
| Weekly AI reminders | Server schedule | Deployed, never scheduled: 0 reminders stored |
| AI budget nudge | Server schedule | Deployed, never scheduled |
| Cash-flow warning | Server schedule | Hard-disabled in source until the forecast is reliable; not scheduled |
| Monthly AI cycle insight | Nothing calls it | Deployed, 0 insights stored |
| Smart tips | Worked out on the phone | In source since 2027-01-01: Budget for paid plans, Home for free |

Production schedules found: data clean-up jobs, trial expiry, and the report-only subscription janitor.

## AI actions

**Update, 2026-12-30:** ACT-1 to ACT-8 are fixed in local source, not deployed. The table records what was found.

- The server turns names into real IDs and checks every value. Anything missing, unknown or invalid becomes a question (`_shared/ai/aiActionResolution.ts`). Business chat offers no actions.
- The app claims an action on the server before saving, so a double tap or second device cannot save it twice (`set_ai_action_status`, `utils/aiActions.ts`).
- Bulk expenses save together or not at all. Cards show before and after, with Undo while the chat stays open. An undone category must have no expenses; a debt payment can be undone only after it syncs.
- Installed app versions keep the old behaviour, including the false "Applied" for a new debt, until they update.

| ID | Priority | Finding | Evidence | Next step |
| --- | --- | --- | --- | --- |
| ACT-1 | P0 | "Create Debt" saves nothing, then shows "Applied". There is no branch for it and no `createDebt` is passed in. | `cediwise-mobile-app/components/features/ai/AIUnifiedChatPanel.tsx` `confirmAction`; `app/budget/ai-chat.tsx` | Implement it; mark applied only after a handler reports success |
| ACT-2 | P0 | "Applied" is not kept on the server. The app updates by a phone-made ID, users have no UPDATE policy (confirmed in production), and the parser drops `status`. When the chat reloads from the server the button is live again, so expenses or a payment can be saved twice. | same file; `hooks/aiChatTransport.ts`; `hooks/aiChatStream.ts` `parseMaybe`; `20260505120000_ai_infrastructure.sql` | Return the saved message ID; add a narrow function that sets status once; keep `status` when parsing |
| ACT-3 | P0 | Confirm has no in-progress guard. A fast second tap can run the action twice. | `AIActionCard.tsx`, `confirmAction` | Disable on first tap; use one operation ID per action |
| ACT-4 | P1 | The AI must return category and debt IDs but is never given them. An invented category ID does nothing, then shows "Applied". An invented debt ID fails with an error. | `aiPromptTemplates.ts` payload schemas; `aiContextAssembly.ts`; `useBudget.updateCategoryLimit` returns silently | Have the AI return names; match them on the phone; block Confirm when there is no match |
| ACT-5 | P1 | Business chat is offered personal-budget actions wired to empty functions, so they also show "Applied". | `app/(sme)/ai-chat.tsx` | Remove actions from the business prompt; later add log-sale and log-expense |
| ACT-6 | P1 | Payloads are not checked. Splits need not total 100%, quantity has no upper limit, and a bad date silently becomes today. | `aiResponseValidation.ts` accepts any payload | One schema per action, on server and phone |
| ACT-7 | P2 | Bulk expenses save one at a time. A failure part-way leaves some saved while the card says it failed. | `confirmAction` loop | Use the existing batch save |
| ACT-8 | P2 | Cards show the new value only: no current value, effect or undo. | `AIActionCard.tsx` | Before and after, then Undo |

## Automations

**Update, 2027-01-01 (local Supabase and iPhone 18 Pro simulator, not hosted):** the schedules ran from local pg_cron with the app closed.

- Rollover: two runs made one cycle and one Savings entry. Opening the app showed the notice.
- Budget warning: two runs sent one warning. It was delivered through a local stand-in for Expo's service, appeared on the simulator, and opened Budget from a closed app. A person who opted out and a signed-out phone got nothing.
- Weekly reminders: two lines were written by the live model, and the second run made no copies.
- Found and fixed: a reminder claimed a category was "close to limit", which could be wrong by the day it showed; phones that removed the app were never switched off; a bill could be logged into last month's cycle when the app opened on old data.
- Added: one Autopilot switch, a weekly recap, and an offer after logging a bill by hand.
- Production has `CRON_SECRET` and `GROQ_API_KEY` but no `EXPO_ACCESS_TOKEN` (secret names read 2027-01-01), so warnings cannot be sent there yet.

**Update, 2026-12-31:** The faults below are fixed in local source, tested on local Supabase and an iPhone 18 Pro simulator. Nothing is deployed or scheduled. Steps: [Switching the automations on](../../supabase/docs/AUTOMATION_SCHEDULES.md).

| ID | Result |
| --- | --- |
| AUTO-1 | Schedules are written, passed locally, and wait for approval. The app now asks for the cycle note itself when a cycle ends, so that one needs no schedule |
| AUTO-2 | Fixed. Sunday's lines carry the coming week's label (`reminderWeekLabel`) |
| AUTO-3 | Fixed in `config.toml`. `EXPO_ACCESS_TOKEN` must also be set; it is missing in production |
| AUTO-4 | Fixed earlier (EFF-8). The nudge opens Budget |
| AUTO-5 | Fixed. AI words are used once on their day; the app's own words cover the four weeks after |
| AUTO-6 | Fixed. A notice says what was added and why, with Undo for 30 days, and Budget Settings lists everything done automatically |
| AUTO-7 | Fixed. Due bills show on Budget with "I paid it, log it", a 9:00 reminder, and an off-by-default switch that logs them |
| AUTO-8, new, P1 | After signing out, the previous person's reminders stayed on the phone. Fixed |
| AUTO-9, new, P0 | A cycle with nothing logged counted as fully unspent, so months away from the app recorded whole salaries as saved. Fixed on the server and phone; starting a cycle by hand now asks first |
| AUTO-10, new, P1 | Opening the app could add leftover money to Savings with the switch off, through the savings store. Fixed |
| AUTO-11, new, P1 | A phone that had not synced could still move money after automation was switched off elsewhere. The server now checks the account's setting |
| AUTO-12, new, P2 | Weekly reminders used the free plan's AI limit for everyone, so busy paying users got none. Fixed |
| EFF-11 | Fixed. The job sends up to three topic lines: 361 input tokens in a live local run. Lines with an amount or number are dropped, because they show on a locked phone |
| EFF-12 | Fixed. The duplicate check comes before paying, low reasoning is set, and empty notes are not saved |

Still open: a warning has not gone through Expo to a real phone; Android was not checked. Deleting an automatically logged bill on one phone does not tell a second phone that has not synced.

| ID | Priority | Finding | Next step |
| --- | --- | --- | --- |
| AUTO-1 | P1 | AI reminders, nudges and cycle insights are deployed but nothing starts them. | Fix AUTO-2 to AUTO-4 first, then schedule for a small group |
| AUTO-2 | P1 | The suggested reminder schedule (Sunday 00:00 UTC) labels messages with the week that is ending. The app looks for the new week from Monday, so it would not find them. | Label for the coming Monday, with a test |
| AUTO-3 | P1 | `ai-budget-nudge` requires a user token at the gateway in production, while the documented scheduler sends only the internal token. The gateway would reject it. | Set `verify_jwt = false` for it in `supabase/config.toml`; the function already checks the internal token |
| AUTO-4 | P1 | Nudges pay for AI wording, discard it, and send "A budget check-in is ready". Opening it shows a normal chat with nothing to review. | Decide with code rules first; save the message and show it in the chat |
| AUTO-5 | P2 | AI reminder text is put on a repeating weekly alert. If the app is not opened, old text and amounts repeat. | One-time alerts for AI text; generic text for repeats |
| AUTO-6 | P1 | Moving unspent money to Savings is on by default. No notice or undo was found in the inspected automatic path. | Show what moved, with Undo |
| AUTO-7 | P2 | Regular bills never remind and never offer to log themselves. | "Rent is due today. Log it?" on the phone, no AI needed |

## Memory (MEMORY.md)

MEMORY.md is not a stored file. It is built for each user from their profile and `ai_user_context`, then sent with budget and debt chats. Production had 5 memory rows; 1 held any fact.

**Fixed in local source, not deployed**

1. A business chat erased all saved memory, because it saved over an empty copy.
2. Memory saving was not registered with the platform, so it could be stopped once the reply finished.
3. Long chats sent the oldest 24 messages, so the AI lost the newest ones.
4. Facts could never be replaced or forgotten. "Paid monthly" stayed beside "paid weekly".
5. Twenty preferences pushed out every fact. The newest 30 of both are now kept.
6. The AI was not told today's date, and facts had no date. Both are now included.
7. Earlier chats were summarized but never read. The last three now appear, and the user can see them.
8. Cycle insights used the oldest three, and chats pushed them out.
9. Two chats at once could overwrite each other. Memory is now re-read just before saving; a very small gap remains.

**Checks:** 60 of 60 shared AI tests pass, 5 of them new. Type checking `ai-chat` and `ai-analyze-cycle` reports only errors in lines this work did not change. The chat function itself was not run, and extraction quality with the real model is untested.

**Still open**

| ID | Priority | Item |
| --- | --- | --- |
| MEM-1 | Done locally | Items can be removed one at a time or all together. Editing an item is not built. Original finding: Users can see memory but cannot edit or delete one item. Give each item an ID, then add Edit and Forget |
| MEM-2 | Done locally | Owner decision, 2026-12-30: facts and preferences stay until the user removes them, up to the newest 50 of each. Chat summaries still expire after 90 days. Original finding: Every fact expires after 90 days, even "I support my mother". Needs an owner and privacy decision: keep lasting facts until deleted, and expire only chat summaries |
| MEM-3 | P2 | Add usual spending per category from past months, calculated by code |
| MEM-4 | P2 | Remember which tips were used or dismissed |
| MEM-5 | P2 | Business chat reads no memory. Give it a separate business memory |

## Documentation mismatch

`CURRENT_STATE.md` and `IMPROVEMENTS.md` describe AI permission as opt-in. Migration `20261220090000_ai_default_consent.sql`, applied in production, turns it on by default. Owner confirmed on 2026-12-30 that this is intended. The app's privacy page, settings screen, chat and Budget insights now say so. Legal review of the wording is still open.

## Recommended order

1. Done locally. ACT-1 to ACT-4: stop false "Applied" messages and double saves.
2. Deploy the memory fixes after a test on the staging project.
3. Done locally. MEM-1 and MEM-2.
4. AUTO-6 and AUTO-7, which work on the phone at no AI cost.
5. Connect smart tips to the Budget screen.
6. AUTO-2 to AUTO-4, then schedule nudges for a small group.

## Autopilot model to aim for

| Level | Behaviour | Use for |
| --- | --- | --- |
| Suggest | Show a tip | Default for everything |
| Prepare | Fill in the change; user confirms | Limits, moving money, bills, debts |
| Automatic | Do it, notify, allow Undo | Only rules the user switched on, with an amount limit |

Code decides and does the maths; the AI explains. Keep an activity list showing what changed, why, and Undo.

## Token, accuracy and UX audit of every AI feature (2026-12-30)

**Evidence:** source review, the local `ai_cost_log`, and real Groq replies on a test key against local Supabase. Nothing here was measured in production. "Tokens" is input + output per call.

### Fixed locally (not deployed)

| ID | Finding | Change | Result |
| --- | --- | --- | --- |
| EFF-1 | Chat put the user's data near the top of a long prompt, so the provider could not reuse it, and carried three long examples | Short shared prompt first, user data last (`aiPromptTemplates.ts`) | Input about 2,770 → 1,800 tokens; cost per chat about $0.0010 → $0.00067. Groq reported 1,024 to 1,536 cached tokens on some calls; reuse is not guaranteed |
| EFF-2 | A chat that fell back after a refused request was charged the maximum for both models, and a reply without usage figures was charged as about 20,000 tokens | Refused requests cost nothing; missing usage is estimated at 3 characters a token (`aiCostTracker.ts`, `ai-chat`) | These chats were logged at $0.008 to $0.012 instead of about $0.0005. On the free plan's $0.10 a month, about 10 could have locked a user out. Covered by unit tests; two attempts to trigger a live fallback after the fix did not hit the limit |
| EFF-3 | Opening chat ran a full budget analysis (about 1,500 tokens) only to read the time zone | Reads the device time zone (`app/budget/ai-chat.tsx`) | One paid call fewer each time chat opens after a budget change |
| EFF-4 | Two screens could request the same analysis at once | One request in flight per user and budget state (`aiAnalysisStore.ts`) | Test: 2 calls → 1 |
| EFF-5 | The memory step (about 600 tokens) ran on plain questions and commands | Skipped when the message cannot state a fact (`aiMemoryGate.ts`); anything unclear still runs | Trade-off: skipped messages no longer add a line to "Recent chats" |
| EFF-6 | Up to 20 old messages of 8,000 characters were resent | Newest 10, long answers shortened | Longest recorded chat input was 4,900 tokens |
| ACC-1 | The model worked out its own percentages (66% where the data gave 71%) and treated savings as spending | Shares, pace, over-limit and near-limit lines are computed in code (`aiContextFacts.ts`) | Correct on retest |
| ACC-2 | "What did I spend on fuel last month?" was answered with this month's Transport total | Prompt says the data covers this cycle only | Now says it cannot see it |
| ACC-3 | "My wedding is in June" could propose a new category with a zero limit | Actions only on a direct request; the server refuses a category without a limit | Now a text reply |
| UX-1 | The typing dots never stopped when a reply had a card but no text, or ended empty | A finished reply always has text; an empty one offers a retry (`utils/aiChatReply.ts`) | Recorded for 10 seconds: dots stop when text appears |
| UX-2 | A tall card could land below the visible chat | The list follows new content unless the reader scrolls up | Confirmed in the simulator |
| EFF-7 | Every expense triggered a full analysis (about 1,500 tokens), and Budget showed one sentence of it | Budget writes that sentence on the phone (`utils/budgetSummaryLine.ts`). Insights asks for the analysis only when the user opens it | Simulator: no request on Budget or on opening Insights; one when AI Insights is opened. About 700 to 1,250 tokens each |
| ACC-4 | The model wrote the Insights facts and figures. In five test budgets it read ₵92.86 as 92.86%, counted savings as spending, said a loan payment was missed, made up amounts, and praised someone ₵597 short | Every fact, figure and forecast is written in code (`aiAnalysisResult.ts`). The model only suggests actions, and any line with a figure, a judgement about the person, an investment or borrowing is dropped | 10 real replies over the same five budgets: all facts matched the data, one line dropped. Seen on the simulator |
| EFF-8 | `ai-budget-nudge` paid for a message, then sent a fixed one | `shouldNudge` decides in code. No model call or AI key | The full function passed 13 local cases: consent, preferences, quiet hours, 72-hour gap, refused and unreachable delivery. Expo's reply was simulated |
| EFF-9 | Features other than chat were charged the maximum after a refused request | `groqClient.ts` reports refused requests, used by its three callers; the direct callers apply the same rule | Unit-tested; no live refusal was triggered |
| ACC-5 | The model overwrote the app's complete balance plan and once left ₵750 unassigned | Balance for me uses the app's plan only | See ACC-6 |
| ACC-6 | Found while checking ACC-5: the app's plan could cut a category to ₵0 after money was spent in it, and left the money meant for "Others" unassigned | Cuts stop at what is already spent; leftovers go to Others, then savings; the user is told if it still cannot fit | Simulator: ₵7,142.85 of limits became exactly ₵5,000, with no category below its spending |
| EFF-10 | Suggest budget paid for working-out nobody sees | Shorter prompt, no `reasoning_scratchpad` | About 3,270 → 2,000 tokens. A missing savings line is now added in code |
| UX-3 | A failed suggestion showed an internal code, at the top of a page the user may have scrolled down | Plain message for allowance used, AI off and other failures; the page scrolls to it | All three seen on the simulator from real server refusals |
| UX-4 | Users were not told who made the balance plan | The preview says what it is worked out from and that nothing changes until applied | Simulator |
| UX-5 | A failed analysis showed nothing | Short reason, with Try again where it can help | All three seen on the simulator; Try again recovered after an outage |
| UX-7 | Tapping a budget check-in opened an empty chat with nothing to review | It opens Budget, which names the reason | Simulator, with the message the function produced. Free accounts see it too, with a warning first when money is running short (`freeBudgetSummary`) |
| ACC-7 | The AI scaled a month-long budget's income to 31/30.44 of a month, so its goals differed from the screen (₵2,036.79 against ₵2,000) | A 28 to 31 day budget holds one month's pay; shorter ones keep the share | Unit-tested; both now show ₵2,000 |

### Open findings

| ID | Priority | Screen | Finding | Recommended change |
| --- | --- | --- | --- | --- |
| EFF-11 | P2 | Weekly reminders | Sends the whole chat context, including MEMORY.md, to write two short lines | Send only the few figures the lines can use |
| EFF-12 | P2 | Cycle insight | No caller of `ai-analyze-cycle` was found in this repository. It allows 150 output tokens without low reasoning, which may leave an empty insight, and checks for a duplicate only after paying | Confirm whether an external schedule calls it, then fix or remove it |
| UX-6 | P3 | Chat | Reply text wraps at about two thirds of the screen, so answers look longer than they are | Use the full width for replies |

Receipt scanning uses OCR.space, not a language model, and needs the user's agreement and review before anything is saved. No token issue was found there.

