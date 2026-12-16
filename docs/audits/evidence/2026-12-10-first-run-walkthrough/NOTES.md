# First-run walkthrough, 2026-12-10 (Android Pixel_9, local Supabase)

Test account: firstrun-qa@example.test (local Supabase at 192.168.1.230). App data cleared with pm clear before sign-in.

Steps reached: intro slides 1-3 -> Get Started -> local email code sign-in -> name -> budget setup steps 1-4 -> Apply this budget -> Home with money snapshot tour.

Finding: on Apply, a red toast showed "[Budget] Auto-setup from preferences failed: Budget state changed while saving; reload the latest state and retry." (device log, budgetPreferenceBootstrapCore.ts:134). The budget appears on Home (gross ₵5,000, net ₵3,939.25) and the account has onboarding state_1 invalidated and state_2 in_progress.

Not run: the remaining Home tour steps, the 320 px check, and an account-level re-open check after restart.
