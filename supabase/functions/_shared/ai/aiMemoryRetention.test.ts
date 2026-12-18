import {
  freshAIMemoryEntries,
  freshAIMemorySummary,
  mergeAIMemoryEntries,
} from "./aiMemoryRetention.ts";

Deno.test("AI memory preserves only timestamped content younger than 90 days", () => {
  const now = new Date("2026-12-11T12:00:00.000Z");
  const entries = freshAIMemoryEntries([
    { value: "recent", created_at_ms: now.getTime() - 89 * 24 * 60 * 60 * 1000 },
    { value: "expired", created_at_ms: now.getTime() - 90 * 24 * 60 * 60 * 1000 },
    "unversioned legacy fact",
  ], now);
  if (entries.length !== 1 || entries[0].value !== "recent") {
    throw new Error("Expired and unversioned memory must not be used");
  }
});

Deno.test("AI memory merge preserves original age and timestamps new facts", () => {
  const now = new Date("2026-12-11T12:00:00.000Z");
  const oldTimestamp = now.getTime() - 30 * 24 * 60 * 60 * 1000;
  const entries = mergeAIMemoryEntries(
    [{ value: "prefers snowball", created_at_ms: oldTimestamp }],
    ["saves for school fees"],
    now,
  );
  const prior = entries.find((entry) => entry.value === "prefers snowball");
  const recent = entries.find((entry) => entry.value === "saves for school fees");
  if (prior?.created_at_ms !== oldTimestamp || recent?.created_at_ms !== now.getTime()) {
    throw new Error("Memory merge refreshed an old fact's retention clock");
  }
});

Deno.test("re-extracted facts do not refresh their retention clock", () => {
  const now = new Date("2026-12-11T12:00:00.000Z");
  const oldTimestamp = now.getTime() - 30 * 24 * 60 * 60 * 1000;
  const entries = mergeAIMemoryEntries(
    [{ value: "prefers snowball", created_at_ms: oldTimestamp }],
    ["PREFERS SNOWBALL"],
    now,
  );
  if (entries.length !== 1 || entries[0].created_at_ms !== oldTimestamp) {
    throw new Error("Repeated extraction must not extend memory retention");
  }
});

Deno.test("AI summary expires using its own update timestamp", () => {
  const now = new Date("2026-12-11T12:00:00.000Z");
  const fresh = freshAIMemorySummary("recent goal", "2026-12-01T00:00:00.000Z", null, now);
  const expired = freshAIMemorySummary("old goal", "2026-09-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z", now);
  if (fresh !== "recent goal" || expired !== null) {
    throw new Error("Summary retention must use its own timestamp");
  }
});
