import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  displayNameFromHeader, htmlToPlainText, isAutomaticEmail, parseDeliveryEvent, routeInboundAddress, storableText, verifyResendSignature,
} from "./resendWebhook.ts";

// Published example from the Resend and Svix documentation.
const SECRET = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";
const HEADERS = {
  id: "msg_p5jXN8AQM9LWM0D4loKWxJek",
  timestamp: "1614265330",
  signature: "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=",
};
const BODY = '{"test": 2432232314}';
const NOW = 1614265330;

Deno.test("accepts the documented signature, including among several", async () => {
  assertEquals(await verifyResendSignature(BODY, HEADERS, SECRET, NOW), true);
  assertEquals(await verifyResendSignature(BODY, { ...HEADERS, signature: `v1,AAAA ${HEADERS.signature}` }, SECRET, NOW), true);
});

Deno.test("rejects altered, stale, unsigned and wrong-secret requests", async () => {
  assertEquals(await verifyResendSignature(`${BODY} `, HEADERS, SECRET, NOW), false);
  assertEquals(await verifyResendSignature(BODY, HEADERS, SECRET, NOW + 301), false);
  assertEquals(await verifyResendSignature(BODY, { ...HEADERS, signature: null }, SECRET, NOW), false);
  assertEquals(await verifyResendSignature(BODY, HEADERS, "whsec_AAAA", NOW), false);
  assertEquals(await verifyResendSignature(BODY, HEADERS, "", NOW), false);
});

Deno.test("routes only reply and support addresses on the reply domain", () => {
  const token = "dce73f33c86a46ab8b9607513cc542d0";
  const route = (...addresses: string[]) => routeInboundAddress(addresses, "reply.example.test");
  assertEquals(route(`Reply+${token}@Reply.example.test`), { recipientId: "dce73f33-c86a-46ab-8b96-07513cc542d0" });
  assertEquals(route("support@reply.example.test", `reply+${token}@reply.example.test`)?.recipientId?.slice(0, 8), "dce73f33");
  assertEquals(route("support@reply.example.test"), { recipientId: null });
  assertEquals(route("sales@reply.example.test"), null);
  assertEquals(route("support@example.test"), null);
  assertEquals(route("reply+123@reply.example.test"), null);
});

Deno.test("recognises automatic messages", () => {
  assertEquals(isAutomaticEmail({ "Auto-Submitted": "auto-replied" }, "a@example.test"), true);
  assertEquals(isAutomaticEmail({ "auto-submitted": "no" }, "a@example.test"), false);
  assertEquals(isAutomaticEmail({}, "MAILER-DAEMON@example.test"), true);
  assertEquals(isAutomaticEmail(null, "ama@example.test"), false);
});

Deno.test("reads names and turns HTML into text", () => {
  assertEquals(displayNameFromHeader('"Ama Mensah" <ama@example.test>'), "Ama Mensah");
  assertEquals(displayNameFromHeader("ama@example.test"), null);
  assertEquals(htmlToPlainText("<style>p{}</style><p>Hi &amp; hello</p><div>Line<br>two</div><script>x()</script>"), "Hi & hello\nLine\ntwo");
});

Deno.test("reads hostile HTML in reasonable time", () => {
  for (const part of ["<", "<style", "<a", " ", "</p ", "&#", "<head><title"]) {
    const started = performance.now();
    htmlToPlainText(part.repeat(1_000_000));
    const elapsed = performance.now() - started;
    assertEquals(elapsed < 2_000, true, `${JSON.stringify(part)} took ${Math.round(elapsed)}ms`);
  }
  assertEquals(htmlToPlainText("<STYLE>x</style ><p>Kept</p><style>never closed"), "Kept\nnever closed");
  assertEquals(htmlToPlainText(`${"<b></b>".repeat(20_000)}<p>After lots of markup</p>`), "After lots of markup");
});

Deno.test("keeps only text that Postgres can store", () => {
  assertEquals(storableText(`${"a".repeat(4)}😀`, 5), "aaaa");
  assertEquals(storableText("a😀b", 50), "a😀b");
  assertEquals(storableText("a\u0000b\ud83dc", 50), "ab\ufffdc");
  assertEquals(htmlToPlainText("a&#xD800;b&#128512;"), "ab😀");
});

Deno.test("blocks permanent bounces and complaints, not temporary ones", () => {
  const data = { email_id: "e1", to: ["a@example.test"], tags: { recipient_id: "dce73f33-c86a-46ab-8b96-07513cc542d0" } };
  assertEquals(parseDeliveryEvent("email.bounced", { ...data, bounce: { type: "Permanent", message: "gone" } })?.blockReason, "bounce");
  assertEquals(parseDeliveryEvent("email.bounced", { ...data, bounce: { type: "Transient" } })?.blockReason, null);
  assertEquals(parseDeliveryEvent("email.complained", data)?.blockReason, "complaint");
  assertEquals(parseDeliveryEvent("email.complained", data)?.recipientId, "dce73f33-c86a-46ab-8b96-07513cc542d0");
  assertEquals(parseDeliveryEvent("email.delivered", data), null);
});
