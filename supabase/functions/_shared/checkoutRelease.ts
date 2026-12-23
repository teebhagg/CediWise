export type CheckoutReleaseIntent = {
  consumedAt: string | null;
  releasedAt: string | null;
};

export type CheckoutReleaseRepository = {
  readIntent(userId: string, reference: string): Promise<{ intent: CheckoutReleaseIntent | null; failed: boolean }>;
  isProviderCheckoutAbandoned(reference: string): Promise<boolean>;
  markIntentReleased(userId: string, reference: string): Promise<{ updated: boolean; failed: boolean }>;
  readIntentState(userId: string, reference: string): Promise<{ intent: CheckoutReleaseIntent | null; failed: boolean }>;
  releaseReservation(userId: string, reference: string): Promise<{ failed: boolean }>;
  readReservationStatus(userId: string, reference: string): Promise<{ status: string | null; failed: boolean }>;
};

export type CheckoutReleaseResult = {
  status: number;
  body: { ok?: boolean; result?: string; error?: string };
};

export async function releaseOwnedCheckout(
  userId: string,
  reference: string,
  repository: CheckoutReleaseRepository,
): Promise<CheckoutReleaseResult> {
  const loaded = await repository.readIntent(userId, reference);
  if (loaded.failed) return { status: 500, body: { error: "Could not verify checkout" } };
  if (!loaded.intent) return { status: 200, body: { ok: true, result: "already_released" } };
  if (loaded.intent.consumedAt) return { status: 409, body: { error: "checkout_already_consumed" } };

  if (!loaded.intent.releasedAt) {
    if (!await repository.isProviderCheckoutAbandoned(reference)) {
      return { status: 409, body: { error: "checkout_status_unverified" } };
    }
    const marked = await repository.markIntentReleased(userId, reference);
    if (marked.failed) return { status: 500, body: { error: "Could not release checkout" } };
    if (!marked.updated) {
      const current = await repository.readIntentState(userId, reference);
      if (current.failed) return { status: 500, body: { error: "Could not verify checkout state" } };
      if (current.intent?.consumedAt) return { status: 409, body: { error: "checkout_already_consumed" } };
      if (!current.intent?.releasedAt) return { status: 409, body: { error: "checkout_state_changed" } };
    }
  }

  const released = await repository.releaseReservation(userId, reference);
  if (released.failed) return { status: 500, body: { error: "Could not release checkout reservation" } };
  const reservation = await repository.readReservationStatus(userId, reference);
  if (reservation.failed || (reservation.status !== null && reservation.status !== "released")) {
    return { status: 500, body: { error: "Checkout reservation is not released" } };
  }
  return { status: 200, body: { ok: true, result: "released" } };
}
