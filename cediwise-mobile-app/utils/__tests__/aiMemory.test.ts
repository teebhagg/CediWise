import { readAIMemoryItems } from "@/utils/aiMemory";

it("lists every remembered item once, newest first, with readable insight labels", () => {
  const items = readAIMemoryItems({
    key_facts: [{ value: "supports mother", created_at_ms: 1 }, "old plain fact"],
    preferences: [{ value: "supports mother", created_at_ms: 2 }],
    session_summaries: [{ value: "[CYCLE INSIGHT - Nov 2026]: Food rose", created_at_ms: 3 }],
  });
  expect(items).toEqual([
    { kind: "told", value: "old plain fact", label: "old plain fact" },
    { kind: "told", value: "supports mother", label: "supports mother" },
    { kind: "chat", value: "[CYCLE INSIGHT - Nov 2026]: Food rose", label: "Your Nov 2026 budget: Food rose" },
  ]);
  expect(readAIMemoryItems(null)).toEqual([]);
});
