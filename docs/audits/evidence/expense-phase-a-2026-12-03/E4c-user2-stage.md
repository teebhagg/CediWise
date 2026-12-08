# E4c account isolation — user 2 verification

- P2 before final simulator checks: exactly one Metro listener PID 36271 on `*:8081`, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; status `packager-status:running`.
- Signed in to existing synthetic QA account `iosuser.qa2@example.test`, UID `a7074ea3-47ce-4bd1-be50-075066677a6b`. The Profile screen visibly showed that email.
- In the Expenses screen, searched for `PA-E4C-user1-1204`; the app displayed “No expenses match your filters.”
- Read-only local simulator storage inspection: no key containing `shared_outbox` or `budget_queue` was present. Read-only local DB query for the marker returned zero rows in `public.budget_transactions`.
- UID2 records were not modified. The UID1 synthetic queue item was cleared by the approved sign-out action and never reached the local server.
- Evidence screenshots: `E4c-uid2-profile.png` and `E4c-uid2-expenses-search.png`.
