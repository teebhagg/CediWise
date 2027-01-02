/**
 * Streamed chat replies arrive as JSON text. These helpers turn that raw text into what the user reads.
 */

/** Unescapes JSON string escapes as they stream; a backslash split across chunks waits for its pair. */
export function makeStreamUnescaper(emit: (text: string) => void): (chunk: string) => void {
  const simple: Record<string, string> = { n: "\n", t: "\t", r: "\r", '"': '"', "\\": "\\", "/": "/" };
  let carry = "";
  return (chunk: string) => {
    const s = carry + chunk;
    carry = "";
    let out = "";
    for (let i = 0; i < s.length; i++) {
      if (s[i] !== "\\") {
        out += s[i];
        continue;
      }
      if (i + 1 >= s.length) {
        carry = "\\";
        break;
      }
      // shortcut: \uXXXX escapes pass through as the letter "u" plus digits, upgrade if the model starts sending them.
      out += simple[s[i + 1]] ?? s[i + 1];
      i++;
    }
    if (out) emit(out);
  };
}

/** Recovers the "text" value from a reply cut off before its JSON closed. */
export function salvagePartialText(raw: string): string | null {
  const start = /"text"\s*:\s*"/.exec(raw);
  if (!start) return null;
  let body = raw.slice(start.index + start[0].length);
  const end = body.search(/(?<!\\)"/);
  if (end !== -1) body = body.slice(0, end);
  body = body.replace(/\\$/, "");
  try {
    return JSON.parse(`"${body}"`) as string;
  } catch {
    return null;
  }
}

/** True once the reply is known to propose a change. Its draft wording is never shown, because it can claim the change is done. */
export const isActionReply = (raw: string) => /"type"\s*:\s*"action"/.test(raw);

/**
 * Groq ends the stream with an error when the model ignores the JSON format, and includes what it wrote.
 * - tool_use_failed: an action written as a tool call. Turned into the action reply we asked for, which
 *   is still validated and confirmed like any other proposal.
 * - json_validate_failed: usually a normal answer in plain text. Shown as a text reply.
 */
export function replyFromStreamError(error: unknown): string | null {
  const failed = (error as { code?: unknown; failed_generation?: unknown } | null);
  if (typeof failed?.failed_generation !== "string") return null;
  if (failed.code === "json_validate_failed") {
    const text = failed.failed_generation.trim();
    if (!text) return null;
    return text.includes("{") ? text : JSON.stringify({ type: "text", text });
  }
  if (failed.code !== "tool_use_failed") return null;
  try {
    const call = JSON.parse(failed.failed_generation) as { name?: unknown; arguments?: unknown };
    const args = typeof call.arguments === "string" ? JSON.parse(call.arguments) : call.arguments;
    if (!args || typeof args !== "object" || Array.isArray(args)) return null;
    if ("type" in args) return JSON.stringify(args);
    if (typeof call.name !== "string") return null;
    return JSON.stringify({ type: "action", action: call.name.split(".").pop(), text: "", payload: args });
  } catch {
    return null;
  }
}
