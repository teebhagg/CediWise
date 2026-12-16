import { formatExtractionMessage } from "./aiPromptTemplates.ts";

Deno.test("memory extraction never sees the assistant's words", () => {
  const text = formatExtractionMessage(
    [{ role: "user", content: "How am I doing?" }, { role: "assistant", content: "Keep wants under 200." }],
    "I support my mother.",
  );
  if (text !== "user: How am I doing?\n\nuser: I support my mother.") throw new Error(text);
});
