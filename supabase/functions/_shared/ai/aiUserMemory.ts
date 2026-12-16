/**
 * One MEMORY.md per user, built from their own rows each time it is needed, so it is
 * always current and is deleted with their data. The AI reads it; the user can too.
 */
import { freshAIMemoryEntries, memoryEntryText } from "./aiMemoryRetention.ts";

export const MEMORY_PROFILE_COLUMNS =
  "life_stage, dependents_count, primary_goal, financial_priority, spending_style, interests, income_frequency, payday_day";

type Row = Record<string, unknown> | null | undefined;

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
    ["Paid", p.income_frequency],
    ["Payday", p.payday_day],
  ] as [string, unknown][])
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(([label, value]) => `- ${label}: ${words(value)}`);

  const said = [...freshAIMemoryEntries(memory?.key_facts), ...freshAIMemoryEntries(memory?.preferences)]
    .map((entry) => `- ${memoryEntryText(entry)}`);

  return [
    "# MEMORY.md",
    "## About you",
    ...(about.length ? about : ["- Nothing set yet"]),
    "## You told CediWise",
    ...(said.length ? said.slice(-20) : ["- Nothing yet"]),
  ].join("\n");
}
