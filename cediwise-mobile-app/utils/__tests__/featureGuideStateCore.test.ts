import {
  canShowWhatsNew,
  chooseFeatureGuideState,
  currentCardMeta,
  pickWhatsNewEntry,
  snoozeCard,
  WHATS_NEW_SNOOZE_MS,
} from "../featureGuideStateCore";
import type { FeatureGuideState } from "../featureGuideStateCore";

function state(
  revision: number,
  status: FeatureGuideState["status"],
): FeatureGuideState {
  return {
    userId: "qa-user",
    guideKey: "batch-expense-entry",
    revision,
    status,
    startedAt: null,
    dismissedAt: null,
    completedAt: null,
    updatedAt: "2026-11-26T00:00:00.000Z",
  };
}

const entries = [
  { key: "newer-feature", revision: 1 },
  { key: "batch-expense-entry", revision: 1 },
];
const NOW = Date.parse("2026-11-27T00:00:00.000Z");

describe("canShowWhatsNew", () => {
  const ready = {
    setupCompleted: true,
    firstRunGuideStatus: "completed" as const,
    isTourActive: false,
  };

  it.each(["in_progress", "dismissed", "completed"] as const)(
    "allows the card once the first-run tour is %s",
    (firstRunGuideStatus) => {
      expect(canShowWhatsNew({ ...ready, firstRunGuideStatus })).toBe(true);
    },
  );

  it("waits for setup, the tour to start, and the tour to leave the screen", () => {
    expect(canShowWhatsNew({ ...ready, setupCompleted: false })).toBe(false);
    expect(canShowWhatsNew({ ...ready, firstRunGuideStatus: "never_seen" })).toBe(false);
    expect(canShowWhatsNew({ ...ready, firstRunGuideStatus: null })).toBe(false);
    expect(canShowWhatsNew({ ...ready, isTourActive: true })).toBe(false);
  });
});

describe("pickWhatsNewEntry", () => {
  const pick = (
    states: Record<string, FeatureGuideState>,
    meta = {},
    now = NOW,
  ) => pickWhatsNewEntry({ entries, states, meta, now })?.key ?? null;
  const seen = (guideKey: string) => ({ ...state(1, "completed"), guideKey });

  it("shows an account with no record the newest entry first", () => {
    expect(pick({})).toBe("newer-feature");
    expect(pick({ "newer-feature": seen("newer-feature") })).toBe("batch-expense-entry");
  });

  it("shows nothing to an account marked up to date", () => {
    expect(
      pick({
        "newer-feature": seen("newer-feature"),
        "batch-expense-entry": seen("batch-expense-entry"),
      }),
    ).toBeNull();
  });

  it.each(["in_progress", "dismissed", "completed"] as const)(
    "treats a %s entry as seen",
    (status) => {
      expect(
        pickWhatsNewEntry({
          entries: [entries[1]],
          states: { "batch-expense-entry": state(1, status) },
          meta: {},
          now: NOW,
        }),
      ).toBeNull();
    },
  );

  it("announces a newer revision again", () => {
    expect(
      pickWhatsNewEntry({
        entries: [{ key: "batch-expense-entry", revision: 2 }],
        states: { "batch-expense-entry": state(1, "completed") },
        meta: {},
        now: NOW,
      }),
    ).not.toBeNull();
  });

  it("stays quiet while the newest entry is snoozed, then brings it back", () => {
    const meta = {
      "newer-feature": snoozeCard(currentCardMeta(undefined, 1), NOW),
    };
    expect(pick({}, meta)).toBeNull();
    expect(pick({}, meta, NOW + WHATS_NEW_SNOOZE_MS)).toBe("newer-feature");
  });

  it("ignores a snooze saved for an older revision", () => {
    const old = snoozeCard(currentCardMeta(undefined, 1), NOW);
    expect(currentCardMeta(old, 2).snoozeCount).toBe(0);
  });
});

describe("chooseFeatureGuideState", () => {
  it("prefers the newest local write so an offline dismissal is not undone", () => {
    const local = {
      ...state(1, "dismissed"),
      updatedAt: "2026-11-26T10:00:00.000Z",
    };
    const remote = {
      ...state(1, "in_progress"),
      updatedAt: "2026-11-26T09:00:00.000Z",
    };
    expect(chooseFeatureGuideState(local, remote)).toEqual(local);
  });

  it("prefers a newer server revision from another signed-in device", () => {
    const local = state(1, "completed");
    const remote = state(2, "in_progress");
    expect(chooseFeatureGuideState(local, remote)).toEqual(remote);
  });

  it("handles missing local and remote state", () => {
    expect(chooseFeatureGuideState(null, null)).toBeNull();
    expect(chooseFeatureGuideState(null, state(1, "completed"))).toEqual(
      state(1, "completed"),
    );
  });
});
