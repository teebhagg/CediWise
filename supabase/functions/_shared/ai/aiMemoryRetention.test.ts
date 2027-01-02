import {
  capSessionSummaries,
  freshAIMemoryEntries,
  freshAIMemorySummary,
  lastingAIMemoryEntries,
  mergeAIMemoryEntries,
  mergeLastingAIMemoryEntries,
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

Deno.test("a fact the user replaced is removed, and unknown text removes nothing", () => {
  const now = new Date("2026-12-11T12:00:00.000Z");
  const existing = [
    { value: "Paid monthly", created_at_ms: now.getTime() - 1000 },
    { value: "supports mother", created_at_ms: now.getTime() - 1000 },
  ];
  const values = mergeLastingAIMemoryEntries(existing, ["paid weekly"], now, ["paid monthly", "supports"]).map((e) => e.value);
  if (values.join("|") !== "supports mother|paid weekly") throw new Error(values.join("|"));
});

Deno.test("many chats never push out cycle insights", () => {
  const entries = [
    { value: "[CYCLE INSIGHT - Nov 2026]: food rose", created_at_ms: 1 },
    ...Array.from({ length: 15 }, (_, i) => ({ value: `chat ${i}`, created_at_ms: i + 2 })),
  ];
  const kept = capSessionSummaries(entries);
  if (kept.length !== 11 || !kept[0].value.startsWith("[CYCLE") || kept[10].value !== "chat 14") {
    throw new Error(JSON.stringify(kept));
  }
});

Deno.test("stated facts never expire, and at most 50 are kept", () => {
  const now = new Date("2026-12-11T12:00:00.000Z");
  const old = { value: "supports mother", created_at_ms: now.getTime() - 400 * 24 * 60 * 60 * 1000 };
  if (lastingAIMemoryEntries([old], now).length !== 1) throw new Error("A lasting fact expired");
  const many = Array.from({ length: 50 }, (_, i) => ({ value: `fact ${i}`, created_at_ms: old.created_at_ms + i }));
  const kept = mergeLastingAIMemoryEntries(many, ["newest"], now);
  if (kept.length !== 50 || kept[49].value !== "newest" || kept[0].value !== "fact 1") throw new Error(JSON.stringify(kept));
});
