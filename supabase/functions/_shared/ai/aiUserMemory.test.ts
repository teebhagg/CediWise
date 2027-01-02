import { buildMemoryMarkdown } from "./aiUserMemory.ts";

Deno.test("each user's MEMORY.md holds only their own details", () => {
  const now = Date.now();
  const ama = buildMemoryMarkdown(
    { life_stage: "young_professional", primary_goal: "emergency_fund" },
    { key_facts: [{ value: "saving for a June wedding", created_at_ms: now }], preferences: [] },
  );
  const kojo = buildMemoryMarkdown({ dependents_count: 3 }, null);
  if (!ama.includes("June wedding") || !ama.includes("emergency fund")) throw new Error(ama);
  if (kojo.includes("wedding") || !kojo.includes("Dependants: 3") || !kojo.includes("Nothing yet")) throw new Error(kojo);
});

Deno.test("an old fact stays beside many preferences, and is dated", () => {
  const now = Date.now();
  const text = buildMemoryMarkdown(null, {
    key_facts: [{ value: "supports mother", created_at_ms: now - 400 * 86_400_000 }],
    preferences: Array.from({ length: 40 }, (_, i) => ({ value: `pref ${i}`, created_at_ms: now - 1000 - i })),
  });
  const day = new Date(now - 400 * 86_400_000).toISOString().slice(0, 10);
  if (!text.includes(`- supports mother (${day})`) || !text.includes("pref 39")) throw new Error(text);
});

Deno.test("only the last three chats are listed, without cycle insights", () => {
  const now = Date.now();
  const text = buildMemoryMarkdown(null, {
    session_summaries: ["[CYCLE INSIGHT - Nov 2026]: x", "chat a", "chat b", "chat c", "chat d"]
      .map((value) => ({ value, created_at_ms: now })),
  });
  if (text.includes("CYCLE") || text.includes("chat a") || !text.includes("chat b") || !text.includes("chat d")) throw new Error(text);
});
