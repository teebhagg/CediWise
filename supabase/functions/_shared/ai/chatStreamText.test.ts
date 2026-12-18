import { assertEquals } from "jsr:@std/assert@1";
import { makeStreamUnescaper, salvagePartialText } from "./chatStreamText.ts";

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
