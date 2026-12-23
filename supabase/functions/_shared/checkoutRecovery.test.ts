import {
  checkoutIntentBelongsToUser,
  appliedChargeBelongsToUser,
  signWebhookPayload,
  verifiedCheckoutMatchesIntent,
  verifiedPaymentOutcome,
} from "./checkoutRecovery.ts";
import { verifyPaystackSigningSecret } from "./paystackWebhookSignature.ts";

Deno.test("checkout recovery requires caller-owned intent", () => {
  if (!checkoutIntentBelongsToUser({ user_id: "user-a" }, "user-a")) throw new Error("owner should match");
  if (checkoutIntentBelongsToUser({ user_id: "user-b" }, "user-a")) throw new Error("other owner must not match");
  if (checkoutIntentBelongsToUser(null, "user-a")) throw new Error("missing intent must not match");
});

Deno.test("checkout recovery stays pending until provider success", () => {
  if (verifiedPaymentOutcome("processing") !== "pending") throw new Error("processing must remain pending");
  if (verifiedPaymentOutcome("pending") !== "pending") throw new Error("pending provider status must remain pending");
  if (verifiedPaymentOutcome("failed") !== "failed") throw new Error("failed provider status should remain failed");
  if (verifiedPaymentOutcome("success") !== "success") throw new Error("successful provider status should continue to apply");
});

const evidence = {
  intentReference: "cedi_test_ref",
  verifiedReference: "cedi_test_ref",
  expectedAmountPesewas: 2500,
  verifiedAmountPesewas: 2500,
  intentCurrency: "GHS",
  verifiedCurrency: "GHS",
  intentCreatedAt: "2026-12-01T10:00:00.000Z",
  intentExpiresAt: "2026-12-01T10:15:00.000Z",
  transactionCreatedAt: "2026-12-01T10:05:00.000Z",
  consumedAt: null,
  releasedAt: null,
};

Deno.test("checkout recovery requires exact reference, amount, currency, and valid time window", () => {
  if (!verifiedCheckoutMatchesIntent(evidence)) throw new Error("matching evidence should pass");
  if (verifiedCheckoutMatchesIntent({ ...evidence, verifiedReference: "other" })) throw new Error("wrong ref should fail");
  if (verifiedCheckoutMatchesIntent({ ...evidence, verifiedAmountPesewas: 1500 })) throw new Error("wrong amount should fail");
  if (verifiedCheckoutMatchesIntent({ ...evidence, verifiedCurrency: "USD" })) throw new Error("wrong currency should fail");
  if (verifiedCheckoutMatchesIntent({ ...evidence, consumedAt: "2026-12-01T10:06:00.000Z" })) throw new Error("consumed intent should fail");
  if (verifiedCheckoutMatchesIntent({ ...evidence, releasedAt: "2026-12-01T10:06:00.000Z" })) throw new Error("released intent should fail");
});

Deno.test("checkout recovery HMAC signature can be checked by webhook implementation", async () => {
  const body = JSON.stringify({ event: "charge.success", data: { reference: "cedi_test_ref" } });
  const signature = await signWebhookPayload(body, "test-secret");
  if (!await verifyPaystackSigningSecret(body, signature, "test-secret")) throw new Error("signature did not verify");
});

Deno.test("checkout recovery reports success only for the caller's applied reference", () => {
  if (!appliedChargeBelongsToUser({ reference: "ref-a", user_id: "user-a" }, "ref-a", "user-a")) {
    throw new Error("matching applied charge should pass");
  }
  if (appliedChargeBelongsToUser({ reference: "ref-a", user_id: "user-b" }, "ref-a", "user-a")) {
    throw new Error("other user's applied charge must not pass");
  }
  if (appliedChargeBelongsToUser(null, "ref-a", "user-a")) throw new Error("missing application must not pass");
});
