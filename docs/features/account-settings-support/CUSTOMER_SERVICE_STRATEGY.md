# Mobile customer service strategy

**Feature area:** CW-MOB-16 (account settings, support, updates, sync)
**Last reviewed:** 2026-11-25
**Status:** Proposal. No application code, schema, or configuration changed.
**Evidence basis:** Static source review of the mobile app, dashboard, and canonical migrations (paths cited inline). No support-ticket data, analytics, or user interviews were available; every user-need claim below is a hypothesis until the research in §5 runs.

---

## 1. Bottom line

CediWise has a **feedback form, not a support system**. Users can send a one-way message; they get no ticket, no status, no in-app reply, and phone-auth users probably never get a reply at all. Most support load in a personal-finance app comes from three things CediWise already produces: sync confusion, "is this number right?" (PAYE/SSNIT/budget), and MoMo import questions. The strategy is:

1. **Fix the broken loop first** (weeks 1–2): make every request reachable, trackable, and answerable.
2. **Prevent tickets at the source** (weeks 2–6): in-context help, clear sync states, explainable calculations.
3. **Add the channel Ghanaian users actually use** (weeks 4–8): WhatsApp, with the in-app thread as the system of record.
4. **Measure and learn continuously**: tag every contact, run the research plan in §5, review monthly.

**Confidence:** Medium on the gaps (source-verified), Low on user priorities (no customer data yet).

---

## 2. Current state (observed in source)

| Surface | What exists | Gap |
|---|---|---|
| Feedback form — `cediwise-mobile-app/app/feedback.tsx` | Bug / Idea / Other, 1–5 rating, free text; inserts into `public.feedback` with email, version, platform | No `user_id`, no status, no reference number, no screenshot/logs, no screen context. Blocked entirely when offline. |
| `feedback` table — `supabase/migrations/20260421191814_remote_schema.sql:608` | category, rating, text, email, version, source, created_at | No owner, status, assignee, priority, resolved_at, or reply thread. Can't compute response time. |
| Dashboard triage — `cediwise-dashboard/app/(dashboard)/feedback/` | Lists feedback; replies go out as an email campaign (`audience_type = 'feedback_reply'`, template `support_response`) | Reply is email-only and not visible in the app. No queue/SLA view. |
| Phone-auth users — `utils/auth.ts:120`, `feedback.tsx:87` | Phone sign-in creates a synthetic `cediwise.phone` email; feedback stores `user.email` | **Likely defect (needs validation):** replies to phone-auth users go to an undeliverable synthetic address. These users get no answer. |
| Store review — `app/profile/index.tsx:595` | Profile row deep-links to Play/App Store review | Unhappy users are sent to a public review with no prior chance to resolve the issue. |
| Error boundary — `components/RootErrorBoundary.tsx` | "Try again" button | No "Report this problem" path; Sentry event isn't linked to a user report. |
| Sync queue — `app/queue/index.tsx` | Pending/retry list | Exposes internal mutation concepts; a testing-only reset is visible (see `CURRENT_STATE.md` §8). |
| Notification inbox — `app/notifications/inbox.tsx` | Exists | Not used for support replies. |
| AI chat — `app/budget/ai-chat.tsx` | Budget assistant | Not grounded in help content; no handoff to a human. |
| Help/FAQ | **None found** in the mobile app | No self-serve answers. |

---

## 3. Principles

- **Every contact gets an answer the user can see in the app.** Email/WhatsApp are notifications, not the record.
- **Context is captured automatically.** Users shouldn't have to explain app version, device, screen, sync state, or plan tier.
- **Prevent before you respond.** Every recurring ticket tag should map to a product fix or a help article.
- **Financial answers are high-stakes.** Tax/PAYE explanations must cite the verified rule set (`docs/audits/FINANCIAL_RULE_SOURCE_LEDGER.md`); support staff do not improvise numbers.
- **Privacy by default.** Never ask users to paste MoMo SMS, PINs, or full statements into a support channel. Diagnostics shared with support must be opt-in and redacted.
- **Work offline.** Drafts queue like other writes and send on reconnect.

---

## 4. Initiatives (prioritised)

### P0 — Close the loop (weeks 1–2)

**S1. Make every request answerable**
- Add `user_id` (FK, RLS: owner can read own rows) and a `contact_channel` / `contact_value` (verified phone or real email) to feedback; stop relying on `user.email` for phone-auth users.
- For phone-auth users without email: reply in-app (S2) plus SMS/WhatsApp notification, or ask for an optional email at submit.
- *Acceptance:* a phone-auth test user submits, an admin replies, the user sees the reply.

**S2. Turn feedback into tickets with an in-app thread**
- New migration: `support_tickets` (id, user_id, short reference e.g. `CW-4821`, category, status `open|waiting_on_user|resolved`, priority, assignee, first_response_at, resolved_at) and `support_messages` (ticket_id, author `user|agent|system`, body, created_at). Keep `feedback` for ratings/ideas or migrate it.
- Mobile: "Help & support" screen in Profile → *My requests* list with status and replies; push via the existing notification service when an agent replies.
- Dashboard: queue view with filters (status, age, category, plan tier), assignment, canned replies, internal notes.
- *Acceptance:* user sees reference number on submit; reply appears in app ≤ 1 min after send; dashboard shows first-response time.

**S3. Auto-attach diagnostics (opt-in, redacted)**
- At submit: app version/build, OS, device model, current route, plan tier, network state, pending queue counts per domain, last successful sync per domain, recent Sentry event ID.
- Optional screenshot attachment (Supabase Storage, owner-scoped bucket).
- Exclude amounts, SMS bodies, names of payees.

**S4. Allow offline submission**
- Queue the ticket locally (same semantics as budget writes) and send on reconnect, instead of the current hard block.

### P1 — Prevent tickets (weeks 2–6)

**S5. In-context help, not a help centre nobody opens**
- "?" affordance on high-confusion screens: salary/PAYE calculator, budget allocation, MoMo import setup, SME VAT threshold, sync queue, subscription.
- Each opens a short sheet: what this shows, how it's calculated (with source and "last verified" date for tax rules), common problems, "Still stuck? Contact us" (pre-fills category + screen).
- Content lives in the backend (or Sanity, if already used for web) so it can change without an app release.

**S6. Searchable Help & FAQ**
- 20–30 articles seeded from the categories in §6, written in plain English; consider Twi/Pidgin summaries for the top 5 after research confirms demand.
- Search before submit: show matching articles as the user types their request (deflection, tracked).

**S7. Make sync status self-explanatory** (aligns with `IMPROVEMENTS.md` B1)
- Replace mutation jargon with "Saved on this phone / Waiting to upload / Saved to your account", with last-sync time per area and a single "Fix it" action. Hide testing-only reset in production builds.

**S8. Error states that offer help**
- Error boundary and failed-save toasts get a "Report this problem" button that opens S2 pre-filled with the Sentry event ID.

**S9. Smarter review prompt**
- Before linking to the store, ask "How's CediWise working for you?" Happy → store review. Unhappy → open a support request. Trigger only after positive moments (e.g., first month budget completed), never after an error.

### P2 — Channels and automation (weeks 4–8)

**S10. WhatsApp support**
- WhatsApp is the default support expectation for Ghanaian consumers and SMEs. Use WhatsApp Business (Cloud API via a provider) connected to the same `support_tickets` record; deep-link "Chat on WhatsApp" from Help with the ticket reference prefilled.
- Gate: privacy review, opt-in consent, business-hours message, and a policy that agents never request PINs/OTPs.

**S11. AI first-line assistant with human handoff**
- Ground the existing AI chat on help articles and the verified rule ledger; it answers how-to questions and explains calculations, and offers "Talk to a person" which creates a ticket with the chat transcript.
- Never let it change data, promise refunds, or give personalised investment advice.

**S12. Proactive service**
- Use the notification inbox for known-issue notices ("MoMo import delayed for MTN SMS since 10:00") and post-fix follow-ups to users who reported the issue.
- Detect stuck sync (queue items failing > 24h) and prompt the user with a fix or a one-tap report.

**S13. Subscription & billing support**
- Self-serve: current plan, renewal date, receipt, cancel/restore — plus a dedicated "Billing problem" category routed with higher priority. Refunds and payment disputes always escalate to a human.

---

## 5. Research plan (to validate priorities)

Customer data was not available to this review: Intercom/HubSpot/Amplitude connectors are not authorised, and no ticket export was provided. Run the following before committing to P1/P2 order.

| Study | Method | Sample | Time | Question answered |
|---|---|---|---|---|
| Ticket audit | Tag every `feedback` row from the last 6 months using §6 taxonomy | All rows | 3 days | What do people actually contact us about? |
| Review mining | Code Play/App Store reviews ≤ 3★ | Last 12 months | 2 days | What do unhappy users never tell us directly? |
| Funnel data | PostHog: feedback screen opens vs. submits; error-boundary hits; queue screen visits | 90 days | 2 days | Where do users get stuck silently? |
| Support interviews | 1:1 calls (phone/WhatsApp) | 6–8 users: mix of salaried, SME owners, phone-auth, Android low-end | 2 weeks | How do they expect to get help; which channel; language |
| Usability test | Task-based test of the new Help + request flow (prototype) | 5–6 users | 1 week | Can they find help and understand ticket status? |
| CSAT pulse | 1-question survey after each resolved ticket | Ongoing | — | Are we actually helping? |

**Interview guide (45 min):** warm-up (5) → how they manage money and use CediWise (10) → last time something went wrong in any finance app, what they did, who they contacted (15) → walk through CediWise help today; react to WhatsApp vs. in-app vs. call (10) → anything else (5). Probe: trust concerns sharing data with support, language preference, expected reply time.

**Synthesis:** affinity map → top 5 contact drivers → impact/effort matrix → update §4 order.

---

## 6. Contact taxonomy (use for tagging from day one)

`account_login` · `sync_data_missing` · `budget_how_to` · `salary_tax_accuracy` · `sme_ledger_vat` · `momo_import` · `subscription_billing` · `notifications` · `bug_crash` · `feature_request` · `privacy_deletion` · `other`

---

## 7. Metrics and targets

Set real targets after the first month of baseline data. Suggested starting points:

| Metric | Definition | Starting target |
|---|---|---|
| First response time (median) | ticket created → first agent message | < 4 business hours |
| Resolution time (median) | created → resolved | < 2 business days |
| Unanswered rate | tickets with no agent reply after 48h | 0% |
| CSAT | 👍 on resolution | ≥ 85% |
| Self-serve deflection | help-article views that end without a ticket ÷ help-flow starts | ≥ 40% |
| Contacts per 1,000 MAU | by taxonomy tag | trending down month over month |
| Store rating | Play / App Store | track; correlate with S9 |

Dashboard: add a Support overview page in `cediwise-dashboard` with these, by tag and plan tier.

---

## 8. Operations

- **Hours:** publish them in-app (e.g., Mon–Sat 8:00–18:00 GMT) with an auto-reply outside hours.
- **Escalation:** tax/PAYE accuracy → product owner using the rule ledger; billing/refunds → finance; data deletion/privacy → account-deletion contract (`IMPROVEMENTS.md` A1); suspected security issue → engineering immediately.
- **Macros:** 15–20 canned replies for the top tags; review monthly.
- **Weekly loop:** top 5 tags → each gets an owner and either a product fix, a help article, or "accepted cost".
- **Security:** agents never request PINs, OTPs, or passwords; dashboard access stays admin-only with audit logging.

---

## 9. Roadmap

| Weeks | Ship |
|---|---|
| 1–2 | S1 phone-auth reply fix, S2 tickets + in-app thread, S3 diagnostics, S4 offline queue, taxonomy tagging; start ticket audit + review mining |
| 2–4 | S7 sync wording, S8 error "Report problem", S9 review gate; interviews |
| 4–6 | S5 in-context help, S6 Help/FAQ with search-before-submit; usability test |
| 6–8 | S10 WhatsApp (after privacy review), S11 AI handoff, S12 proactive notices, S13 billing self-serve |
| Monthly | Metrics review; re-prioritise from tag data |

---

## 10. Open decisions

1. Who staffs support, and what hours can be promised?
2. In-app chat thread only, or also WhatsApp from launch?
3. Is an optional email requested from phone-auth users, or are replies in-app/SMS only?
4. Which languages beyond English?
5. Should Pro subscribers get a faster response target?
6. Does help content live in the backend or in Sanity?

## 11. Needs external verification

- Whether email replies to `cediwise.phone` synthetic addresses actually bounce (check `send-email-campaign` logs).
- Current feedback volume and response times (no data in this review).
- WhatsApp Business API provider cost and Ghana data-protection (Act 843) requirements for support transcripts.

## Implementation

Ordered tasks, decision gates and acceptance criteria: [IMPLEMENTATION_PLAN.md §CS](IMPLEMENTATION_PLAN.md). Recommendations: [IMPROVEMENTS.md §D](IMPROVEMENTS.md).
