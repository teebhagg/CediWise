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
