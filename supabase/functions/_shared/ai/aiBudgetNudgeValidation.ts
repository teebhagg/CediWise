export type BudgetNudgeOutput =
  | { should_nudge: false }
  | {
      should_nudge: true;
      title: string;
      body: string;
      initial_message: string;
    };

/** Parse untrusted model output; malformed responses must never trigger a push. */
export function parseBudgetNudgeResponse(value: unknown): BudgetNudgeOutput | null {
  if (typeof value !== "string") return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return null;
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }

  const candidate = parsed as Record<string, unknown>;
  if (typeof candidate.should_nudge !== "boolean") return null;
  if (!candidate.should_nudge) return { should_nudge: false };

  if (
    typeof candidate.title !== "string" || candidate.title.trim() === "" ||
    typeof candidate.body !== "string" || candidate.body.trim() === "" ||
    typeof candidate.initial_message !== "string" || candidate.initial_message.trim() === ""
  ) {
    return null;
  }

  return {
    should_nudge: true,
    title: candidate.title.trim(),
    body: candidate.body.trim(),
    initial_message: candidate.initial_message.trim(),
  };
}
