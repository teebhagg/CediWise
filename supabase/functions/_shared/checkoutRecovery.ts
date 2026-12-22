import { isCheckoutIntentEvidenceValid } from "./subscriptionTransitions.ts";
import { signPaystackSigningSecretHeader } from "./paystackWebhookSignature.ts";

export function checkoutIntentBelongsToUser(
  intent: { user_id?: unknown } | null,
  userId: string,
): boolean {
  return !!intent && typeof intent.user_id === "string" && intent.user_id === userId;
}

export function verifiedPaymentOutcome(status: unknown): "pending" | "failed" | "success" {
  if (status === "success") return "success";
  if (status === "failed" || status === "abandoned") return "failed";
  return "pending";
}

export function appliedChargeBelongsToUser(
  applied: { reference?: unknown; user_id?: unknown } | null,
  reference: string,
  userId: string,
): boolean {
  return !!applied && applied.reference === reference && applied.user_id === userId;
}

export function verifiedCheckoutMatchesIntent(input: {
  intentReference: string;
  verifiedReference: string;
  expectedAmountPesewas: number;
  verifiedAmountPesewas: number;
  intentCurrency: string;
  verifiedCurrency: string;
  intentCreatedAt: string;
  intentExpiresAt: string;
  transactionCreatedAt: string;
  consumedAt: string | null;
  releasedAt: string | null;
}): boolean {
  return isCheckoutIntentEvidenceValid({
    intentReference: input.intentReference,
    eventReference: input.verifiedReference,
    expectedAmountPesewas: input.expectedAmountPesewas,
    eventAmountPesewas: input.verifiedAmountPesewas,
    intentCurrency: input.intentCurrency,
    eventCurrency: input.verifiedCurrency,
    intentCreatedAt: input.intentCreatedAt,
    intentExpiresAt: input.intentExpiresAt,
    transactionCreatedAt: input.transactionCreatedAt,
    consumedAt: input.consumedAt,
    releasedAt: input.releasedAt,
  });
}

export async function signWebhookPayload(body: string, secret: string): Promise<string> {
  return signPaystackSigningSecretHeader(body, secret);
}
