# iOS current UI render — 2026-11-27

**Device:** iPhone 17 Pro Simulator, iOS 26.3  
**Build:** Installed local CediWise dev app, existing data preserved  
**Route:** `cediwisemobileapp:///expenses`  
**Capture time:** 2026-11-27 00:11 UTC  
**Method:** `simctl` deep link and screenshot; static visual inspection, not Computer Use.

The current screen shows a compact Expenses title, chevron-only back action, distinct calendar and Plus actions, filter chips, and local fixture-backed transaction history. The captured month shows 70 expenses totaling GH₵1,706.65. No menu, sheet, button, scroll, or return action was performed.

The screenshot confirms the route is live on the simulator. It does not establish scroll-driven blur/fade, whether the header has no divider during movement, or native menu/sheet interaction. HeroNative use is backed by source adapters; the screenshot alone cannot identify the rendered implementation.

- [Screenshot](2026-11-27-ios-expenses-current.png)
- SHA-256: `1e8dba80df29512ec2f71a259638b95fdefc3d0f3e210c6c1082e6d9db3bb802`
