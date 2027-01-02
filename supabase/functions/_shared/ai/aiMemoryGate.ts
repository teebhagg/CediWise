type Turn = { role: "user" | "assistant"; content: string };

const QUESTION = /^(what|where|how|when|why|which|who|am i|can i|should i|do i|did i|is|are|show|tell me|explain|compare)\b/i;
const COMMAND = /^(log|record|raise|lower|increase|reduce|change|set|create|add|move|show)\b/i;
/** A second clause is where people mention their lives: "log 50 for milk, we just had a baby". */
const MORE_THAN_ONE_CLAUSE = /[.!?;,]\s+\S|\b(because|since|now that|so that|remember|forget|cause|cos)\b/i;

/**
 * Whether a message could state a lasting fact. Only clearly plain questions and commands are skipped,
 * because the extraction rules already say those are never facts; anything unclear still runs.
 */
export function worthRemembering(message: string): boolean {
  const text = message.trim();
  if (text.length > 90 || MORE_THAN_ONE_CLAUSE.test(text)) return true;
  if (QUESTION.test(text)) return false;
  return !(COMMAND.test(text) && !/\b(i|i'm|im|i’m|we|we're)\b/i.test(text));
}

/** Older turns add cost and rarely change the answer; the user's data and memory are sent fresh every time. */
export function recentHistory(history: Turn[]): Turn[] {
  return history.slice(-10).map((turn) => {
    const max = turn.role === "assistant" ? 700 : 2_000;
    return { role: turn.role, content: turn.content.length > max ? `${turn.content.slice(0, max)}…` : turn.content };
  });
}
