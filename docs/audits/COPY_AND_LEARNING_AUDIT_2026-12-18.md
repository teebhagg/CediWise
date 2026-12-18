# Mobile app: copy, first-run clarity and learning content audit

Last reviewed: 2026-12-18.

**Fix status (same day, uncommitted).** The findings below describe the state *before* the fixes. Done in the working tree: all 205 quizzes rewritten, the listed lesson and glossary errors corrected, unproven statistics in modules 1, 3 and 6 replaced with plain tips, and lesson buttons with no screen hidden; the ten lessons and the "Real or Scam?" game added (migration `20261218190000` not yet applied). Not done: publishing lesson content to Supabase, app-screen copy (section 3), first-run changes (section 4), professional sign-off, and the remaining unverified statistics (financial literacy 32%, fraud losses, and most lesson headline figures).

**How this was checked.** Static reading of the working tree: all 41 bundled lessons, all 205 quiz questions, and user-facing strings pulled by script from `app/` and `components/`. Key facts checked by web search. Arithmetic recomputed by script.

**Not checked.** The app was not run on a device or simulator. Published overrides in Supabase (`literacy_quizzes`, `literacy_glossary`) were not read, so users may see different text. Privacy and Terms were not reviewed. Many headline statistics could not be traced.

## Verdict

| Area | Score | Summary |
|---|---|---|
| Learning accuracy | 2/10 | Core figures on T-bills, tax, pensions and credit are wrong or contradict each other. Do not promote the Learn tab until fixed. |
| Quiz quality | 2/10 | Unreadable for most people, several marked answers are wrong, and it tests invented facts. |
| Copy (app screens) | 6/10 | Error messages are good. Jargon and technical leftovers remain. |
| First-run clarity | 5/10 | The promise is clear. The path after it asks too much and names things inconsistently. |

Scores are judgement, not measurement. No user testing was done.

## 1. Accuracy: fix before anything else (P0)

"Confirmed" means a source or recomputation shows it. "Likely" means it needs an official check.

| # | Where | App says | Reality | Status |
|---|---|---|---|---|
| 1 | invest-01/02, all T-bill quizzes | T-bills 14–18%, "6–13%", quizzes assume **25%** | 11 Dec 2026 auction: 91-day 4.76%, 182-day 6.09%, 364-day 9.86% [S1] | Confirmed |
| 2 | invest-02 lesson and quiz | T-bill interest taxed 10% (quiz: 25%) | Exempt for individuals [S2] | Confirmed |
| 3 | invest-02 quizzes | "GHS-denominated Eurobond" at 14.5% | Eurobonds are foreign-currency debt | Confirmed |
| 4 | intl-01 quiz | Ghana issued a USD 2bn diaspora bond in 2024 at 7.95% | Ghana was in external default and restructuring in 2024. No such issue known | Likely fabricated |
| 5 | credit-02 flat rate table | 5%/2y ≈17% APR; 4%/3y ≈13.5%; 6%/5y ≈18.5% | 9.3%, 7.5%, 10.8% | Confirmed (recomputed) |
| 6 | retirement-01 table | GHS 200/month at 8%: ~300k / 120k / 55k | ~459k / 190k / 69k | Confirmed (recomputed) |
| 7 | retirement-01 quiz | SSNIT pension = 1.5% per year, so 52.5% after 35 years | 37.5% at 15 years, +1.125%/year, 60% at 35 [S3] | Confirmed |
| 8 | retirement-01/02/03 quizzes | Tier 2 pays 25% lump sum, rest as annuity; SSNIT pays no lump sum | Tier 2 is a lump sum [S4]; SSNIT pays one under 180 months (the lesson says so) | Confirmed |
| 9 | retirement-04 quiz | Early pension cut 0.5–1% per year; deferring adds 1% per year | SSNIT reduction is far steeper; no deferral increase known | Likely |
| 10 | retirement-05 quiz | NHIS free at 60+ | Age exemption is 70+ (SSNIT pensioners are also exempt) | Likely |
| 11 | tax-03/retirement-03 | GHS 200,000 income falls in the 30% band | 30% starts above 236,016 (the app's own table) | Confirmed |
| 12 | retirement-03 example | GHS 80,000 income: relief at 17.5% | That income is in the 25% band | Confirmed |
| 13 | retirement-03 | Tier 3 locked until 60 | Tax-free access depends on years held, not age 60 [S4] | Likely |
| 14 | invest-06 | "Only 1% of Ghanaians have insurance" | ~1% is the usual figure for premiums as a share of GDP, not people | Likely |
| 15 | intl-02 lesson examples | Bank rate 14.50 etc; "Nana gets GHS 689 vs 655" | Mixes dollars and cedis, and picks the *worse* rate (14.90 gives fewer dollars than 14.50). Cedi is about 12/USD [S5] | Confirmed |
| 16 | credit-01/03/04 quizzes | Bureaus: TransUnion, XDS, CRC, Hudson Knight; fixed 1–500 score and weights | Licensed: XDS, Dun & Bradstreet, MyCredit Score [S6]. The lesson itself says this | Confirmed (bureaus) |
| 17 | mobile-03 quiz | MoMo daily limit GHS 1,000 | The app's own limits table says 3,000 minimum tier | Confirmed contradiction |
| 18 | mobile-01 table | "Vodafone Cash", "AirtelTigo Money" | Now Telecel Cash and AT Money [S7]. USSD codes need checking | Confirmed (names) |
| 19 | sme-03 quiz | SME corporate rate 20% under GHS 5M turnover | No such general rate found; standard is 25% [S8] | Likely invented |
| 20 | tax-01 quiz | Late filing GHS 300/month, 3% interest/month | Not in any lesson; does not match the Revenue Administration Act as I know it | Likely invented |
| 21 | sme quizzes | NBSSI, CAP-BuSS loans still open | NBSSI became the Ghana Enterprises Agency in 2020 [S9]; CAP-BuSS was a COVID fund | Confirmed (NBSSI) |
| 22 | budgeting-01 rent quiz | Marked answer: 58.3% + 12.5% + 20.8% | Sums to 91.6%. Another option sums to 100% | Confirmed |
| 23 | credit-04 quiz vs its "did you know" | Disputes resolved in 45 days / 30 days | Contradicts itself | Confirmed |
| 24 | invest-01 vs invest-02 | Two different T-bill ranges; bonds "16–20%" | Contradiction, both stale | Confirmed |
| 25 | invest-06 quiz | T-bill Sharpe ratio 5.0 with risk-free rate 0% | Meaningless: the T-bill *is* the risk-free rate | Confirmed |

**Statistics.** Claims such as "80% of Ghanaians cannot account for their money", "3× more likely to have an emergency fund", "3× more wealth", "22% vs 9% savings rate" and "over 70% die without a will" cite only a homepage or a report name. Fraud losses appear as GHS 16M, 88M and 100M. I did not verify these. Treat each as unproven: cite the exact page or delete it.

**Already right:** the 2026 PAYE bands match secondary sources [S10] (check GRA's table), VAT 15% + 2.5% + 2.5% and the GHS 750,000 goods threshold [S8], E-levy repeal, SSNIT 5.5% / 13% split, cyber hotline 292 [S11].

**Root cause.** `factual-claims-catalog.json` lists the claims, but listing is not verifying. `constants/quizzes.ts` says it was generated by a script. Nothing blocks a stale rate from shipping.

## 2. Other learning defects

- **P0: 24 of 41 lesson action buttons point nowhere.** `CtaLinkSection.tsx:16` maps only five `feature://` links. The rest are pushed as they are (e.g. `feature://risk-profiler`, `feature://bank-comparison`). Confirm on device.
- **P1: Quizzes are unreadable.** Median question 256 characters, longest 469. Answers are clipped notes: "Float 774% APR loan 120% APR."
- **P1: Answer is guessable.** The correct option is the longest in 96 of 205 questions (47%; chance is 25%).
- **P1: Explanations leak authoring notes.** "Option 0 follows all three principles." "Shows understanding of hard inquiry vs utilisation trade-off AND…" Shuffling makes "Option 0" wrong on screen.
- **P1: Quizzes test things never taught** (Sharpe, CAPM, PEG, YTM, PPP, annuities). This is a jump in difficulty, not a small step.
- **P2:** Retirement and Investing lessons read like a finance course. Dividing "GHS 4,000/month" examples from annual bands (tax-02) confuses even careful readers.
- **P2:** Lessons give allocation advice ("40% T-bills, 30% funds, 20% stocks, 10% insurance", "30–50% in foreign assets"). This looks like personal investment advice; get it reviewed.

## 3. Copy

**Good:** `utils/plainLanguageErrors.ts` is the standard the whole app should meet: what happened, what to do, no codes. Consent and delete dialogs are honest.

### Rewrite these

| Now | Suggested | Why |
|---|---|---|
| Master Your Cedi with CediWise | Know where your money goes | Says the benefit |
| This clears your local Budget data and deletes your Budget data from Supabase. | This deletes your budget from this phone and your account. You can't undo it. | "Supabase" means nothing to users (`BudgetModals.tsx:211,225,246`) |
| Budget local storage cleared… / Clear local cache? | Hide from users, or "Refresh data on this phone" | Developer language (dev-only ones: confirm they are gated) |
| Sync Queue / "added to sync queue" | Waiting to upload / "Saved on your phone. It will upload when you're online." | |
| Needs / Wants / Savings — payday-based. | Must-pays, Nice-to-haves, Savings. Starts on your payday. | |
| Bucket | Group | |
| Allocation / envelope / "net income envelope" | Amount set aside / your take-home pay | |
| Reallocation suggested | Move money between groups? | |
| Auto-rolls to Savings at cycle end | Money left over goes to Savings | |
| Cash flow data is stale | Your balance is old. Update it. | |
| Estimated runway range | Your money may last… | |
| High-spend case / Typical observed-spend case | If you keep spending a lot / If you spend as usual | |
| Debt-to-Income Ratio ⚠️ Above recommended 36% | Loan payments take more than 36% of your pay | |
| Estimate (principal only) | Does not include interest | |
| Apply SSNIT + PAYE deductions | Remove tax and SSNIT from my salary | |
| Monthly P&L Summary | Monthly profit or loss | |
| VAT Applicable (20%) / Under Act 1151 — 20% unified rate | Add VAT (20%) | |
| Turnover Threshold / Rolling 12 Months | Sales limit / last 12 months | |
| Employer-claimed PAYE (GHS) | Tax shown on your payslip | |
| Classify each selected person-to-person payment | Tell us: was this spending, or just moving money? | |
| Retrying can reach "Could not verify the saved retry. Keep this conflict open…" | We couldn't check this. Try again later. | |
| Snowball / Avalanche | Smallest debt first / Highest interest first | |

Also:
- **One thing, several names:** "Survive the Month" / "cash flow" / "runway"; "Personalization" / "vitals" / "profile setup"; "Smart Budget" / "Premium". Pick one each.
- **MoMo setup on iPhone** asks people to add "URL Encode" and "Open URLs" in Shortcuts. A layman will not finish. Ship a one-tap shortcut and a short video.
- **Error toasts titled "Error"** add nothing. Use "Not saved".
- **Personal email** `joshua.ansah@cediwise.app` on sign-in screens: prefer a support address.
- **English only.** No Twi or other language option. Plain English first; then test Twi for onboarding and errors.

## 4. First-time clarity

Path: launch → welcome → 3 video slides → sign in → name → Home → 4-step setup → plans/trial.

**Clear:** the welcome sentence ("Budget your pay, check your tax and learn to manage money, built for Ghana") and the three slide titles. These are the best copy in the app.

**Unclear:**
1. "Get Started" leads to videos, then a sign-in wall. No one can try the tax calculator first. It is the strongest hook.
2. The sign-in screen shows "Phone sign-in ends 1 February 2027" to people who never had an account. Show it only to returning phone users.
3. Setup asks for frequency, payday, deductions, life stage, priority, style, interests and top expenses before showing value. Ask salary and payday, show the budget, ask the rest later.
4. Plans and trial appear as step 4 of setup, before any use.
5. Four tabs, but debt, vault, cash flow, expenses, MoMo import and calculator sit inside other screens. A new user will not find them.
6. "Business" tab is shown to everyone, including salaried users.
7. Tour text says things like "keep your budget healthy" instead of the one action to take now.

**Test it:** give five people who are not tech workers one task each (set a budget, add GHS 20 trotro fare, find take-home pay). Watch without helping.

## 5. New lessons (drafts to verify before publishing)

| Id | Title | Key points | Level |
|---|---|---|---|
| L1 | Is this MoMo message real? | Check your balance yourself; never "reverse" money by sending; never share PIN or code | Easy |
| L2 | Irregular pay: traders, drivers, artisans | Pay yourself a fixed weekly amount; keep a "slow week" pot | Easy |
| L3 | Family requests without going broke | Set a monthly "family and funeral" amount; how to say "next month" | Easy |
| L4 | Rent advance: saving for the lump sum | Divide the advance by months left; know the legal limit (verify Rent Act) | Easy |
| L5 | Price rises and your savings | If prices rise faster than your interest, you lose buying power | Medium |
| L6 | Before you guarantee someone's loan | If they don't pay, you pay | Medium |
| L7 | The true cost of a MoMo loan | Fee in cedis first, then yearly rate | Medium |
| L8 | Does your stall make profit? | Sales minus stock minus costs minus your own pay | Medium |
| L9 | Susu safely | Collector checks, a record book, what to do if money is missing | Easy |
| L10 | Read your payslip | Line by line using the current bands | Medium |

## 6. Quizzes: make them a game

Rules: question under 140 characters, options under 60, one idea each, four options of similar length, only what the lesson taught. Three rounds: Spot it, Work it out, Decide.

**Formats**
- **Real or Scam?** Swipe on a mock SMS. Best for fraud lessons.
- **Market Day** Spend a GHS 500 weekly budget through surprise events.
- **Which costs more?** Two loans, tap one.
- **Spot the leak** Tap the line that broke Yaa's budget.
- **Streak and badges** Three correct in a row; no punishment for retries.

**Sample questions** (arithmetic checked; no rates that expire)

1. *Real or scam?* "You got GHS 500 by mistake. Send it back to 024…" — **Check your balance and call your provider yourself.** / Send it back / Send half / Reply with your PIN.
2. You earn GHS 2,000. Using 50/30/20, how much is for savings? — **GHS 400** / 200 / 600 / 1,000.
3. Lunch costs GHS 15, five days a week, four weeks. Monthly cost? — **GHS 300** / 75 / 150 / 450.
4. Borrow GHS 200, pay back GHS 230 in two weeks. What did it cost? — **GHS 30** / 15 / 200 / 230.
5. You need GHS 3,600 for emergencies and save GHS 300 a month. How long? — **12 months** / 6 / 9 / 18.
6. *Harder.* Loan A: GHS 1,000, repay 1,100 after 1 month. Loan B: repay 1,200 after 6 months, all at the end. Which is cheaper per month? — **B** (about GHS 33) / A / Same / Cannot tell.
7. *Harder.* Savings pay 5% a year; prices rise 8%. After a year your money buys… — **less** / more / the same / twice as much.
8. *Harder.* You sell GHS 900, stock cost 600, transport 100, table fee 50. Profit? — **GHS 150** / 300 / 900 / 200.
9. *Decide.* Rent advance of GHS 3,600 is due in 9 months. Save monthly? — **GHS 400** / 300 / 360 / 600.
10. *Decide.* A scheme pays 20% a month if you bring two friends. — **Refuse and report it to SEC.** / Join small / Join, then leave early / Ask for a receipt.

## 7. Order of work

1. Remove or rewrite wrong quizzes (rows 1–25), or switch quizzes off until reviewed. Fix or hide the 24 dead buttons.
2. Take live rates from one config (the app already loads T-bill and tax rules) instead of typing them into lessons. Add "Checked on <date>" and a review date to each lesson.
3. Have a Ghanaian tax/pension professional sign off modules 2, 3, 5, 6 and 8.
4. Plain-language pass on screens; shorten setup; let people try the calculator before sign-in.
5. Then add the new lessons and quiz formats.

## Sources

- S1 [Citi Newsroom: T-bill auction, Dec 2026](https://www.citinewsroom.com/2026/12/t-bill-auction-91-day-364-day-rates-rise-as-govt-misses-target/)
- S2 [PwC: Ghana individual income determination](https://taxsummaries.pwc.com/ghana/individual/income-determination)
- S3 [SSNIT: old age benefit](https://www.ssnit.org.gh/old-age-benefit/)
- S4 [Databank: three-tier scheme](https://www.databankgroup.com/knowledge_resource_centre/topic/273-q-what-is-the-three-tier-ssnit-pension-scheme) (dated; confirm with NPRA)
- S5 [GNA: cedi in 2026](https://gna.org.gh/2026/12/cedi-maintains-relative-stability-in-2026-despite-reversal-of-last-years-gains/)
- S6 [Modern Ghana: BoG credit reporting](https://www.modernghana.com/news/1477438/bank-of-ghana-expands-credit-reporting-system-to.html), [CBA Ghana](https://cbaghana.org/)
- S7 [3News: MoMo charges 2026](https://3news.com/business/telecom/mobile-money-transfer-charges-mtn-telecel-at-2026)
- S8 [Firmus: business taxes 2026](https://firmusadvisory.com/taxes-in-ghana-all-you-need-to-know/) (secondary)
- S9 [Graphic: NBSSI now Ghana Enterprises Agency](https://graphic.com.gh/business/business-news/nbssi-now-ghana-enterprises-agency.html)
- S10 [Mercans: PAYE from 1 Sept 2026](https://mercans.com/resources/statutory-alerts/ghana-revised-personal-income-tax-paye-rates-1st-september-2026/)
- S11 [ISD: Cyber Security Authority](https://www.isd.gov.gh/cyber-security-authority-director-general-urges-vigilance-against-cybercrime/)
