import { chatStaticPrompt, chatUnifiedSystemPrompt } from "./aiPromptTemplates.ts";

Deno.test("the assistant is Kwadwo in every chat, and never poses as a human", () => {
  for (const context of ["budget", "debt", "sme"] as const) {
    const prompt = chatUnifiedSystemPrompt("CONTEXT", context);
    if (!prompt.startsWith("You are Kwadwo, the CediWise AI")) throw new Error(`${context}: name missing`);
    if (!prompt.includes("Never claim or imply that you are a human")) throw new Error(`${context}: AI rule missing`);
    if (!prompt.includes("CONTEXT")) throw new Error(`${context}: context block missing`);
  }
});

Deno.test("the shared prompt comes first and is identical for every user, so the provider can reuse it", () => {
  for (const context of ["budget", "debt", "sme"] as const) {
    const shared = chatStaticPrompt(context);
    for (const data of ["Today:2026-12-30 ₵1", "Today:2027-01-01 ₵2"]) {
      const prompt = chatUnifiedSystemPrompt(data, context);
      if (!prompt.startsWith(shared) || !prompt.endsWith(data)) throw new Error(`${context}: user data is not last`);
    }
    if (/20\d\d-\d\d-\d\d/.test(shared)) throw new Error(`${context}: a date would break reuse`);
    if (shared.length > 6_000) throw new Error(`${context}: shared prompt grew to ${shared.length} characters`);
  }
});

Deno.test("safety rules reach every chat, and only money chats can propose changes", () => {
  for (const context of ["budget", "debt", "sme"] as const) {
    const prompt = chatStaticPrompt(context);
    for (const rule of ["signs of a scam", "does not give investment advice", "SEC Ghana"]) {
      if (!prompt.includes(rule)) throw new Error(`${context}: missing ${rule}`);
    }
    if (prompt.includes("bulk_create_transactions") !== (context !== "sme")) throw new Error(`${context}: wrong actions`);
  }
});
