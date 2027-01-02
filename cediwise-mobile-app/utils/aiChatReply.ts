import type { AIChatStructuredMessage } from "@/types/ai";

export const EMPTY_REPLY_TEXT = "I couldn't finish that reply. Please try again.";

/** What an assistant bubble shows. Empty only while the reply has not arrived, which is when the typing dots show. */
export function replyText(message: { text?: unknown; structured?: AIChatStructuredMessage | null }): string {
  const text = String(message.text ?? "").trim();
  if (text || !message.structured) return text;
  return message.structured.text?.trim() || "Here's what I found.";
}

/** The final state of a finished reply: it always has text, so it can never stay on the typing dots. */
export function finishReply(
  structured: AIChatStructuredMessage | null,
  streamed: string,
): { text: string; failed: boolean } {
  const text = replyText({ text: structured?.text?.trim() || streamed, structured });
  return text ? { text, failed: false } : { text: EMPTY_REPLY_TEXT, failed: true };
}
