export const AI_MEMORY_RETENTION_DAYS = 90;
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

function asFreshEntry(value: unknown, nowMs: number): AIMemoryEntry | null {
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
  if (createdAtMs > nowMs || nowMs - createdAtMs >= RETENTION_MS) return null;
  return { value: text.trim(), created_at_ms: createdAtMs };
}

export function freshAIMemoryEntries(
  values: unknown,
  now = new Date(),
): AIMemoryEntry[] {
  if (!Array.isArray(values)) return [];
  const nowMs = now.getTime();
  const unique = new Map<string, AIMemoryEntry>();
  for (const value of values) {
    const entry = asFreshEntry(value, nowMs);
    if (entry) unique.set(entry.value.toLocaleLowerCase(), entry);
  }
  return [...unique.values()];
}

export function mergeAIMemoryEntries(
  existing: unknown,
  incoming: string[],
  now = new Date(),
): AIMemoryEntry[] {
  const merged = new Map(
    freshAIMemoryEntries(existing, now)
      .map((entry) => [entry.value.toLocaleLowerCase(), entry]),
  );
  for (const value of incoming) {
    const clean = typeof value === "string" ? value.trim() : "";
    if (!clean) continue;
    const key = clean.toLocaleLowerCase();
    if (!merged.has(key)) merged.set(key, { value: clean, created_at_ms: now.getTime() });
  }
  return [...merged.values()];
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
