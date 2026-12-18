import { pendingWhatsNewEntries, pickWhatsNewCardEntry, pickWhatsNewEntry } from "@/utils/featureGuideStateCore";

const entries = [
  { key: "a", revision: 1 },
  { key: "b", revision: 1 },
  { key: "c", revision: 2 },
];

describe("What's New batching", () => {
  it("lists every entry the account has not seen at its revision", () => {
    const states = { a: { revision: 1, status: "completed" }, b: { revision: 0, status: "completed" } } as never;
    expect(pendingWhatsNewEntries({ entries, states }).map((e) => e.key)).toEqual(["b", "c"]);
  });

  it("keeps the picker returning the newest pending entry", () => {
    expect(pickWhatsNewEntry({ entries, states: {}, meta: {}, now: 0 })?.key).toBe("a");
  });

  const snoozedNewest = {
    a: { revision: 1, shownAt: null, snoozeCount: 1, snoozedUntil: "2999-01-01T00:00:00.000Z" },
  };

  it("keeps an entry behind the batch card when the newest one is snoozed", () => {
    expect(pickWhatsNewCardEntry({ entries, states: {}, meta: snoozedNewest, now: 0 })?.key).toBe("a");
  });

  it("still honours the snooze when only one entry is pending", () => {
    const states = { b: { revision: 1, status: "completed" }, c: { revision: 2, status: "completed" } } as never;
    expect(pickWhatsNewCardEntry({ entries, states, meta: snoozedNewest, now: 0 })).toBeNull();
  });
});
