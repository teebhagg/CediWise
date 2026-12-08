import { pendingWhatsNewEntries, pickWhatsNewEntry } from "@/utils/featureGuideStateCore";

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
});
