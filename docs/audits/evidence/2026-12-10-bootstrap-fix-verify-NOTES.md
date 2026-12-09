# Bootstrap revision-race fix: device verification, 2026-12-10

Device: Android Pixel_9 emulator, local Supabase at 192.168.1.230, Metro serving the fixed bundle (retryWrite present).
Account: firstrun2-qa@example.test (fresh; app data cleared before sign-in).

Result: budget setup completed (Young Professional, Grow Savings, salary ₵5,000, Apply this budget).
- Home shows gross ₵5,000.00, net ₵3,939.25, flexible left ₵3,939.25.
- No "[Budget] Auto-setup from preferences failed" error in the device log (ReactNativeJS errors: 0).
- DB (read-only): 1 budget cycle and 5 categories for the account.

Limits: the race is timing-dependent. The pre-fix run on firstrun-qa showed the error once; this is one post-fix run with no error. It does not prove the race cannot recur. Not run: 320 px, reduced motion, restart/re-open check.
