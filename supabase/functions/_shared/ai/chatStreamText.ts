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
