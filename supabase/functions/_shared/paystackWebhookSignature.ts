const encoder = new TextEncoder();

async function hmacSha512(secret: string, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]{128}$/i.test(hex)) return null;
  return new Uint8Array(hex.match(/.{2}/g)!.map((byte) => Number.parseInt(byte, 16)));
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

export async function verifyLegacyPaystackSignature(
  rawBody: string,
  signature: string | null,
  secret: string,
): Promise<boolean> {
  const received = signature ? hexToBytes(signature) : null;
  if (!received) return false;
  return constantTimeEqual(await hmacSha512(secret, rawBody), received);
}

export async function verifyPaystackSigningSecret(
  rawBody: string,
  header: string | null,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!header) return false;
  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (key === "t") {
      if (timestamp !== null || !/^\d+$/.test(value)) return false;
      timestamp = Number(value);
    } else if (key === "v1") {
      const colon = value.indexOf(":");
      if (colon > 0) signatures.push(value.slice(colon + 1));
    }
  }
  if (timestamp === null || signatures.length === 0 || Math.abs(nowSeconds - timestamp) > 300) return false;
  const expected = await hmacSha512(secret, `${timestamp}.${rawBody}`);
  return signatures.some((signature) => {
    const received = hexToBytes(signature);
    return received !== null && constantTimeEqual(expected, received);
  });
}

export async function signPaystackSigningSecretHeader(
  rawBody: string,
  secret: string,
  timestamp = Math.floor(Date.now() / 1000),
): Promise<string> {
  const digest = await hmacSha512(secret, `${timestamp}.${rawBody}`);
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `t=${timestamp},v1=internal:${hex}`;
}
