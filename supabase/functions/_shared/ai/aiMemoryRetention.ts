export const AI_MEMORY_RETENTION_DAYS = 90;
/** Most facts, and most preferences, kept per person. The oldest go first. */
const MAX_LASTING_ENTRIES = 50;
const RETENTION_MS = AI_MEMORY_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export type AIMemoryEntry = { value: string; created_at_ms: number };

function timestampMs(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return value;
  if (typeof value === "string" && /^\d{1,16}$/.test(value)) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function asEntry(value: unknown, nowMs: number, expires: boolean): AIMemoryEntry | null {
  let text: unknown;
  let createdAtMs: number | null = null;
  if (typeof value === "string") {
    // Legacy content has no item-level age. Do not infer a fresh age from the
    // parent row's updated_at because that timestamp may have been refreshed.
    return null;
  } else if (value && typeof value === "object" && !Array.isArray(value)) {
    const entry = value as Record<string, unknown>;
    text = entry.value;
    createdAtMs = timestampMs(entry.created_at_ms);
  }
  if (typeof text !== "string" || !text.trim() || createdAtMs === null) return null;
  if (createdAtMs > nowMs || (expires && nowMs - createdAtMs >= RETENTION_MS)) return null;
  return { value: text.trim(), created_at_ms: createdAtMs };
}

function readEntries(values: unknown, now: Date, expires: boolean): AIMemoryEntry[] {
  if (!Array.isArray(values)) return [];
  const nowMs = now.getTime();
  const unique = new Map<string, AIMemoryEntry>();
  for (const value of values) {
    const entry = asEntry(value, nowMs, expires);
    if (entry) unique.set(entry.value.toLocaleLowerCase(), entry);
  }
  return [...unique.values()];
}

/** Chat summaries and cycle insights: dropped after 90 days. */
export function freshAIMemoryEntries(values: unknown, now = new Date()): AIMemoryEntry[] {
  return readEntries(values, now, true);
}

/** Facts and preferences the user stated: kept until they remove them, clear memory or turn AI off. */
export function lastingAIMemoryEntries(values: unknown, now = new Date()): AIMemoryEntry[] {
  return readEntries(values, now, false);
}

export function mergeAIMemoryEntries(
  existing: unknown,
  incoming: string[],
  now = new Date(),
): AIMemoryEntry[] {
  return mergeEntries(freshAIMemoryEntries(existing, now), incoming, now);
}

export function mergeLastingAIMemoryEntries(
  existing: unknown,
  incoming: string[],
  now = new Date(),
  outdated: string[] = [],
): AIMemoryEntry[] {
  const removed = new Set(outdated.map((value) => value.trim().toLocaleLowerCase()));
  const kept = lastingAIMemoryEntries(existing, now).filter((entry) => !removed.has(entry.value.toLocaleLowerCase()));
  return mergeEntries(kept, incoming, now).slice(-MAX_LASTING_ENTRIES);
}

function mergeEntries(existing: AIMemoryEntry[], incoming: string[], now: Date): AIMemoryEntry[] {
  const merged = new Map(existing.map((entry) => [entry.value.toLocaleLowerCase(), entry]));
  for (const value of incoming) {
    const clean = typeof value === "string" ? value.trim() : "";
    if (!clean) continue;
    const key = clean.toLocaleLowerCase();
    if (!merged.has(key)) merged.set(key, { value: clean, created_at_ms: now.getTime() });
  }
  return [...merged.values()];
}

const CYCLE_INSIGHT_PREFIX = "[CYCLE INSIGHT";
export const isCycleInsight = (value: string): boolean => value.startsWith(CYCLE_INSIGHT_PREFIX);

/** Caps chat summaries and cycle insights separately, so frequent chats never push out monthly insights. */
export function capSessionSummaries(entries: AIMemoryEntry[]): AIMemoryEntry[] {
  return [
    ...entries.filter((entry) => isCycleInsight(entry.value)).slice(-3),
    ...entries.filter((entry) => !isCycleInsight(entry.value)).slice(-10),
  ];
}

export function freshAIMemorySummary(
  summary: unknown,
  summaryUpdatedAt: unknown,
  rowUpdatedAt: unknown,
  now = new Date(),
): string | null {
  if (typeof summary !== "string" || !summary.trim()) return null;
  const recordedAt = Date.parse(
    typeof summaryUpdatedAt === "string" ? summaryUpdatedAt :
      typeof rowUpdatedAt === "string" ? rowUpdatedAt : "",
  );
  if (!Number.isFinite(recordedAt) || recordedAt > now.getTime() || now.getTime() - recordedAt >= RETENTION_MS) {
    return null;
  }
  return summary.trim();
}

export function memoryEntryText(value: unknown): string | null {
  if (typeof value === "string") return value.trim() || null;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const text = (value as Record<string, unknown>).value;
  return typeof text === "string" && text.trim() ? text.trim() : null;
}
