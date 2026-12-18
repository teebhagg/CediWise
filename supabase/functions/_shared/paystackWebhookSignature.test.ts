import {
  signPaystackSigningSecretHeader,
  verifyLegacyPaystackSignature,
  verifyPaystackSigningSecret,
} from "./paystackWebhookSignature.ts";

Deno.test("Paystack signing secret verifies timestamped signatures and enforces the replay window", async () => {
  const body = '{"event":"charge.success"}';
  const now = 1_796_000_000;
  const header = await signPaystackSigningSecretHeader(body, "whsec_test", now);
  if (!await verifyPaystackSigningSecret(body, header, "whsec_test", now)) throw new Error("valid signature failed");
  if (await verifyPaystackSigningSecret(body, header, "wrong-secret", now)) throw new Error("wrong key passed");
  if (await verifyPaystackSigningSecret(body, header, "whsec_test", now + 301)) throw new Error("stale signature passed");
  if (await verifyPaystackSigningSecret(body, `${header},t=${now}`, "whsec_test", now)) throw new Error("duplicate timestamp passed");
});

Deno.test("Paystack legacy signature uses the API secret without a timestamp", async () => {
  const body = '{"event":"charge.success"}';
  const modern = await signPaystackSigningSecretHeader(body, "sk_test", 1_796_000_000);
  const digest = modern.match(/v1=internal:([a-f0-9]{128})/)?.[1];
  if (!digest) throw new Error("signature digest missing");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("sk_test"), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  const legacy = Array.from(new Uint8Array(mac), (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (!await verifyLegacyPaystackSignature(body, legacy, "sk_test")) throw new Error("valid legacy signature failed");
  if (await verifyLegacyPaystackSignature(body, digest, "sk_test")) throw new Error("timestamped signature passed as legacy");
});
