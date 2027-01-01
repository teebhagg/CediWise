export type AIMemoryItem = {
  kind: "told" | "chat";
  /** Exact stored text, used to remove it. */
  value: string;
  label: string;
};

const INSIGHT = /^\[CYCLE INSIGHT - (.+?)\]:\s*/;

function values(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const texts = raw.map((entry) => (typeof entry === "string" ? entry : (entry as { value?: unknown } | null)?.value));
  return [...new Set(texts.filter((text): text is string => typeof text === "string" && text.trim().length > 0))];
}

/** Everything stored about the user, newest first. Older entries the AI no longer reads are listed too, so they can be removed. */
export function readAIMemoryItems(row: Record<string, unknown> | null): AIMemoryItem[] {
  const told = [...new Set([...values(row?.key_facts), ...values(row?.preferences)])];
  return [
    ...told.reverse().map((value) => ({ kind: "told" as const, value, label: value })),
    ...values(row?.session_summaries).reverse().map((value) => ({
      kind: "chat" as const,
      value,
      label: value.replace(INSIGHT, "Your $1 budget: "),
    })),
  ];
}
