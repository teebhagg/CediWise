# E4a pretest local-state baseline

Date: 2026-12-04
Platform: iPhone 17 Pro simulator, existing QA account

## P2

- Exactly one Expo/Metro listener: PID 31380 on port 8081.
- Working directory: `cediwise-mobile-app`.
- `curl -s localhost:8081/status`: `packager-status:running`.

## Local state before E4a setup

- Stored SME drafts: 0; list: `[]`.
- SME mutation queue: 0; per-account queue key absent.
- Shared outbox: 0 items.
- Budget mutation queue: 0; per-account queue key absent.
- Expense batch draft list: `[]`.

The state was read from the simulator's local AsyncStorage only. No state was changed.
