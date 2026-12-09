# Debt A1.4 — offline payment and retry (iOS simulator, local Supabase)

Date: 2026-12-10 (device clock 2026-12-09 22:40–22:42 UTC). Account: firstrun2-qa (test account, local stack only).

Steps and observations:
1. Baseline: server has 1 payment, remaining 700.
2. API gateway (supabase_kong) stopped. Debt dashboard shows "Payment history may be out of date" and total ₵700.
3. Record payment ₵100 while offline. App shows "Payment saved — saved on this device; sync will retry", card updates to ₵600, 40% paid, history (2). Device queue holds exactly one `record_debt_payment` item (retryCount 1 after the first attempt).
4. API gateway restarted. Queue drained; server now has 2 payments: 800→700 and 700→600. Remaining 600.

Not covered here: duplicate-retry under a repeated network timeout after the server accepted the write, payment edit/void while offline, and the separate standards/spec review.

## Offline void (second run, same day)

Baseline: 2 active payments, remaining 600. API gateway stopped.
1. Voided the ₵100 payment 700→600 while offline. The row showed "Voided" with a yellow "Void pending sync" badge (`05-offline-void-pending-sync.png`). Remaining showed ₵700 locally.
2. API gateway restarted. Device outbox drained to 0.
3. Server: 1 active payment (800→700) and 1 voided payment, remaining 700. The void applied once (`06-after-void-sync.png`).

Still not covered: a lost response followed by a retry of the same void (server replay is covered by the pgTAP suite, 22/22 pass), offline edit, and VoiceOver/large-text review of the pending badge.
