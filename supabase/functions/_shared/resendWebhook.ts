/** Pure helpers for resend-webhook: signature check and payload parsing. */

const encoder = new TextEncoder();
const TOLERANCE_SECONDS = 300;

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

/** Resend signs webhooks with Svix: HMAC-SHA256 over `id.timestamp.body`. */
export async function verifyResendSignature(
  rawBody: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  const { id, timestamp, signature } = headers;
  if (!id || !signature || !timestamp || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > TOLERANCE_SECONDS) return false;
  const keyBytes = base64ToBytes(secret.replace(/^whsec_/, ""));
  if (!keyBytes || keyBytes.length === 0) return false;

  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, encoder.encode(`${id}.${timestamp}.${rawBody}`)),
  );
  return signature.split(" ").some((part) => {
    const [version, value] = part.split(",", 2);
    const received = version === "v1" && value ? base64ToBytes(value) : null;
    return received !== null && constantTimeEqual(expected, received);
  });
}

export type InboundRoute = { recipientId: string | null };

/**
 * Accepts `reply+<recipient id>@domain` and `support@domain`. Every other
 * address at the domain is ignored, because the domain receives all mail sent to it.
 */
export function routeInboundAddress(addresses: string[], replyDomain: string): InboundRoute | null {
  let route: InboundRoute | null = null;
  for (const address of addresses) {
    const [local, domain] = address.trim().toLowerCase().split("@");
    if (domain !== replyDomain.toLowerCase()) continue;
    const token = /^reply\+([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})$/.exec(local);
    if (token) return { recipientId: token.slice(1).join("-") };
    if (local === "support") route = { recipientId: null };
  }
  return route;
}

export function headerValue(headers: Record<string, unknown> | null | undefined, name: string): string | null {
  for (const [key, value] of Object.entries(headers ?? {})) {
    if (key.toLowerCase() === name) return Array.isArray(value) ? String(value[0]) : String(value);
  }
  return null;
}

/** Out-of-office replies, bounce notices and mailing lists. */
export function isAutomaticEmail(headers: Record<string, unknown> | null | undefined, from: string): boolean {
  const autoSubmitted = headerValue(headers, "auto-submitted")?.trim().toLowerCase();
  if (autoSubmitted && !autoSubmitted.startsWith("no")) return true;
  if (headerValue(headers, "x-autoreply") || headerValue(headers, "x-autorespond")) return true;
  const precedence = headerValue(headers, "precedence")?.trim().toLowerCase();
  if (precedence && ["bulk", "junk", "list", "auto_reply"].includes(precedence)) return true;
  return /^(mailer-daemon|postmaster|no-?reply)@/i.test(from);
}

export function displayNameFromHeader(from: string | null): string | null {
  const name = /^\s*"?([^"<]*?)"?\s*</.exec(from ?? "")?.[1]?.trim();
  return name && !name.includes("@") ? name : null;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Plain text for emails sent without a text part. The HTML itself is never stored. */
export function htmlToPlainText(html: string): string {
  return html
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote)\s*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
      if (entity[0] !== "#") return ENTITIES[entity.toLowerCase()] ?? match;
      const code = /^#x/i.test(entity) ? Number.parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export type DeliveryEvent = {
  status: "bounced" | "complained" | "suppressed" | "failed";
  blockReason: "bounce" | "complaint" | null;
  providerEmailId: string;
  recipientId: string | null;
  emails: string[];
  message: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Null for events that say nothing about a failed delivery. */
export function parseDeliveryEvent(type: string, data: Record<string, unknown>): DeliveryEvent | null {
  const tags = (data.tags ?? {}) as Record<string, unknown>;
  const base = {
    providerEmailId: String(data.email_id ?? ""),
    recipientId: typeof tags.recipient_id === "string" && UUID.test(tags.recipient_id) ? tags.recipient_id : null,
    emails: Array.isArray(data.to) ? data.to.map(String) : [],
  };
  switch (type) {
    case "email.bounced": {
      const bounce = (data.bounce ?? {}) as Record<string, unknown>;
      // Only a permanent rejection means the address should not be tried again.
      const permanent = bounce.type === "Permanent";
      return { ...base, status: "bounced", blockReason: permanent ? "bounce" : null, message: String(bounce.message ?? "The email bounced.") };
    }
    case "email.complained":
      return { ...base, status: "complained", blockReason: "complaint", message: "The recipient marked the email as spam." };
    case "email.suppressed":
      return { ...base, status: "suppressed", blockReason: "bounce", message: "Resend blocked this address after an earlier bounce or complaint." };
    case "email.failed": {
      const failure = (data.failed ?? {}) as Record<string, unknown>;
      return { ...base, status: "failed", blockReason: null, message: String(failure.reason ?? "The provider could not send the email.") };
    }
    default:
      return null;
  }
}
