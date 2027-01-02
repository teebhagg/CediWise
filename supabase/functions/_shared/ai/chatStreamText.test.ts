import { assertEquals } from "jsr:@std/assert@1";
import { isActionReply, makeStreamUnescaper, replyFromStreamError, salvagePartialText } from "./chatStreamText.ts";

Deno.test("unescaper turns JSON escapes into characters", () => {
  const out: string[] = [];
  const push = makeStreamUnescaper((t) => out.push(t));
  push("Line one\\n");
  push("- item \\\"quoted\\\"");
  assertEquals(out.join(""), "Line one\n- item \"quoted\"");
});

Deno.test("unescaper holds a backslash split across chunks", () => {
  const out: string[] = [];
  const push = makeStreamUnescaper((t) => out.push(t));
  push("a\\");
  push("nb");
  assertEquals(out.join(""), "a\nb");
});

Deno.test("salvage recovers text from a reply cut off mid-way", () => {
  assertEquals(salvagePartialText('{"type":"text","text":"Save \\u20b5"}'.replace("\\u20b5", "5")), "Save 5");
  assertEquals(salvagePartialText('{"type":"text","text":"Half done\\n- tip'), "Half done\n- tip");
});

Deno.test("salvage returns null when there is no text field", () => {
  assertEquals(salvagePartialText('{"type":"chips"'), null);
});

Deno.test("a failed tool call becomes the action reply we asked for", () => {
  const recovered = replyFromStreamError({
    code: "tool_use_failed",
    failed_generation: '{"name": "functions.record_debt_payment", "arguments": {"debt_name":"Susu loan","amount":90}}',
  });
  if (recovered !== '{"type":"action","action":"record_debt_payment","text":"","payload":{"debt_name":"Susu loan","amount":90}}') {
    throw new Error(String(recovered));
  }
  if (!isActionReply(recovered)) throw new Error("not recognised as an action");
  for (const bad of [null, { code: "rate_limit_exceeded" }, { code: "tool_use_failed", failed_generation: "not json" }]) {
    if (replyFromStreamError(bad) !== null) throw new Error(JSON.stringify(bad));
  }
});

Deno.test("a plain-text answer rejected for not being JSON is still shown", () => {
  const reply = replyFromStreamError({ code: "json_validate_failed", failed_generation: "Noted: 400 a month." });
  if (reply !== '{"type":"text","text":"Noted: 400 a month."}') throw new Error(String(reply));
  if (replyFromStreamError({ code: "json_validate_failed", failed_generation: "" }) !== null) throw new Error("empty");
});
