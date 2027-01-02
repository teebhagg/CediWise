import { formatExtractionMessage } from "./aiPromptTemplates.ts";

Deno.test("memory extraction never sees the assistant's words", () => {
  const text = formatExtractionMessage(
    [{ role: "user", content: "How am I doing?" }, { role: "assistant", content: "Keep wants under 200." }],
    "I support my mother.",
    [],
    "2026-12-30",
  );
  if (text !== "TODAY: 2026-12-30\n\nEARLIER: How am I doing?\n\nNEW MESSAGE: I support my mother.") throw new Error(text);
});

Deno.test("memory extraction is told today's date and what is already remembered", () => {
  const text = formatExtractionMessage([], "I am now paid weekly.", ["paid monthly"], "2026-12-30");
  if (!text.includes("TODAY: 2026-12-30") || !text.includes("ALREADY REMEMBERED:\npaid monthly")) throw new Error(text);
});
