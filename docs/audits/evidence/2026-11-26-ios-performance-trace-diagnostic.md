# iOS performance trace diagnostic

**Checked:** 2026-11-26 13:10 UTC (Africa/Accra)  
**Build:** CediWise 0.3.2 / build 1, Release simulator configuration  
**Device:** iPhone 17 Pro Simulator, iOS 26.3.1  
**Evidence type:** One Instruments App Launch trace. Diagnostic only; not a performance sign-off.

## Capture

- Template: Instruments `App Launch`, 20 second time limit.
- Trace: `/tmp/cediwise-ios-release-app-launch-diagnostic.trace` (354 MB).
- Instruments reports a 20.556 s run and CediWise process exit status 0.
- Trace export contains 15,058 CPU time samples. The App Launch template emitted a warning about an input table and a time-sample interval mismatch (requested 5 ms, configured 1 ms).
- The trace's `life-cycle-period` table exported no rows, so it does not establish first actionable screen or first correct content timing. No launch latency is reported from this trace.

## Limits

- This is one simulator run. There are no ten-run cold/warm medians or p90 values and no matched baseline build, network, fixture, or device comparison.
- No scroll, list-fling, sheet gesture, memory-repeat, Instruments Allocations, or Animation Hitches scenario was recorded.
- Docker Auth and Postgres protocol were unresponsive during this window; the app bundle targets local Supabase only. This trace cannot establish authenticated-dashboard performance with populated local fixtures.
- Continue with a healthy local Supabase target, matching release/profile build, and the planned repeated samples before making performance claims.
