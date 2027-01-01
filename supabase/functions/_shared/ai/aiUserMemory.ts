/**
 * One MEMORY.md per user, built from their own rows each time it is needed, so it is
 * always current and is deleted with their data. The AI reads it; the user can too.
 */
import { type AIMemoryEntry, freshAIMemoryEntries, isCycleInsight, lastingAIMemoryEntries } from "./aiMemoryRetention.ts";

export const MEMORY_PROFILE_COLUMNS =
  "life_stage, dependents_count, primary_goal, financial_priority, spending_style, interests, income_frequency, payday_day, income_pattern";

type Row = Record<string, unknown> | null | undefined;

const RECENT_CHATS = 3;

/** The date matters: "wedding in June" means something different six months later. */
const dated = (entry: AIMemoryEntry) =>
  `- ${entry.value} (${new Date(entry.created_at_ms).toISOString().slice(0, 10)})`;

const words = (value: unknown) => String(value).replace(/_/g, " ");

export function buildMemoryMarkdown(profile: Row, memory: Row): string {
  const p = profile ?? {};
  const about = ([
    ["Life stage", p.life_stage],
    ["Dependants", p.dependents_count],
    ["Main goal", p.primary_goal],
    ["Financial priority", p.financial_priority],
    ["Spending style", p.spending_style],
    ["Interests", Array.isArray(p.interests) ? p.interests.join(", ") : null],
    // Pay that varies has no frequency and no payday.
    ["Paid", p.income_pattern === "variable" ? "amount and dates vary" : p.income_frequency],
    ["Payday", p.income_pattern === "variable" ? null : p.payday_day],
  ] as [string, unknown][])
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(([label, value]) => `- ${label}: ${words(value)}`);

  const said = [...lastingAIMemoryEntries(memory?.key_facts), ...lastingAIMemoryEntries(memory?.preferences)]
    .sort((a, b) => a.created_at_ms - b.created_at_ms)
    .map(dated);
  const chats = freshAIMemoryEntries(memory?.session_summaries)
    .filter((entry) => !isCycleInsight(entry.value))
    .slice(-RECENT_CHATS)
    .map(dated);

  return [
    "# MEMORY.md",
    "## About you",
    ...(about.length ? about : ["- Nothing set yet"]),
    "## You told CediWise",
    ...(said.length ? said : ["- Nothing yet"]),
    ...(chats.length ? ["## Recent chats", ...chats] : []),
  ].join("\n");
}
