import { releaseOwnedCheckout, type CheckoutReleaseRepository } from "./checkoutRelease.ts";

function fakeRepository(overrides: Partial<CheckoutReleaseRepository> = {}) {
  const calls: string[] = [];
  const repository: CheckoutReleaseRepository = {
    readIntent: async (userId) => { calls.push(`read:${userId}`); return { intent: { consumedAt: null, releasedAt: null }, failed: false }; },
    isProviderCheckoutAbandoned: async () => { calls.push("provider"); return true; },
    markIntentReleased: async () => { calls.push("mark"); return { updated: true, failed: false }; },
    readIntentState: async () => ({ intent: { consumedAt: null, releasedAt: new Date(0).toISOString() }, failed: false }),
    releaseReservation: async (userId) => { calls.push(`release:${userId}`); return { failed: false }; },
    readReservationStatus: async () => ({ status: "released", failed: false }),
    ...overrides,
  };
  return { repository, calls };
}

Deno.test("unknown and foreign-owned references are non-disclosing no-ops", async () => {
  for (const referenceCase of ["unknown", "owned-by-another-user"]) {
    const { repository, calls } = fakeRepository({
      readIntent: async (authenticatedOwner) => {
        calls.push(`read:${authenticatedOwner}:${referenceCase}`);
        // The endpoint repository query includes the authenticated owner filter;
        // references owned by another account therefore look absent here.
        return { intent: null, failed: false };
      },
    });
    const result = await releaseOwnedCheckout("owner-a", "cedi-reference", repository);
    if (result.status !== 200 || result.body.result !== "already_released" ||
      calls.join(",") !== `read:owner-a:${referenceCase}`) {
      throw new Error(`${referenceCase} reference was not an owner-scoped no-op`);
    }
  }
});

Deno.test("consumed checkout cannot be released", async () => {
  const { repository, calls } = fakeRepository({
    readIntent: async () => ({ intent: { consumedAt: new Date(0).toISOString(), releasedAt: null }, failed: false }),
  });
  const result = await releaseOwnedCheckout("owner-a", "cedi-reference", repository);
  if (result.status !== 409 || result.body.error !== "checkout_already_consumed" || calls.length !== 0) {
    throw new Error("consumed checkout was not protected from release");
  }
});

Deno.test("unverified provider checkout is left reserved", async () => {
  const { repository, calls } = fakeRepository({ isProviderCheckoutAbandoned: async () => { calls.push("provider"); return false; } });
  const result = await releaseOwnedCheckout("owner-a", "cedi-reference", repository);
  if (result.status !== 409 || calls.join(",") !== "read:owner-a,provider") {
    throw new Error("provider-uncertain checkout was mutated");
  }
});

Deno.test("verified abandoned checkout releases intent and reservation", async () => {
  const { repository, calls } = fakeRepository();
  const result = await releaseOwnedCheckout("owner-a", "cedi-reference", repository);
  if (result.status !== 200 || result.body.result !== "released" || calls.join(",") !== "read:owner-a,provider,mark,release:owner-a") {
    throw new Error("verified abandoned checkout was not fully released");
  }
});

Deno.test("previously released checkout retries reservation release without another provider lookup", async () => {
  const { repository, calls } = fakeRepository({
    readIntent: async (userId) => { calls.push(`read:${userId}`); return { intent: { consumedAt: null, releasedAt: new Date(0).toISOString() }, failed: false }; },
  });
  const result = await releaseOwnedCheckout("owner-a", "cedi-reference", repository);
  if (result.status !== 200 || calls.join(",") !== "read:owner-a,release:owner-a") {
    throw new Error("released checkout did not recover the reservation idempotently");
  }
});

Deno.test("CAS races accept an already released row but reject a consumed or unchanged row", async () => {
  const alreadyReleased = fakeRepository({
    markIntentReleased: async () => ({ updated: false, failed: false }),
    readIntentState: async () => ({ intent: { consumedAt: null, releasedAt: new Date(0).toISOString() }, failed: false }),
  });
  const releasedResult = await releaseOwnedCheckout("owner-a", "cedi-reference", alreadyReleased.repository);
  if (releasedResult.status !== 200) throw new Error("CAS retry did not accept release by another caller");

  const consumed = fakeRepository({
    markIntentReleased: async () => ({ updated: false, failed: false }),
    readIntentState: async () => ({ intent: { consumedAt: new Date(0).toISOString(), releasedAt: null }, failed: false }),
  });
  const consumedResult = await releaseOwnedCheckout("owner-a", "cedi-reference", consumed.repository);
  if (consumedResult.status !== 409 || consumedResult.body.error !== "checkout_already_consumed") {
    throw new Error("CAS race did not protect a consumed checkout");
  }

  const unchanged = fakeRepository({
    markIntentReleased: async () => ({ updated: false, failed: false }),
    readIntentState: async () => ({ intent: { consumedAt: null, releasedAt: null }, failed: false }),
  });
  const unchangedResult = await releaseOwnedCheckout("owner-a", "cedi-reference", unchanged.repository);
  if (unchangedResult.status !== 409 || unchangedResult.body.error !== "checkout_state_changed") {
    throw new Error("CAS race did not reject an unchanged checkout");
  }
});

Deno.test("database and reservation failures remain visible for safe retry", async () => {
  const failedMark = fakeRepository({ markIntentReleased: async () => ({ updated: false, failed: true }) });
  const markResult = await releaseOwnedCheckout("owner-a", "cedi-reference", failedMark.repository);
  if (markResult.status !== 500 || markResult.body.error !== "Could not release checkout") {
    throw new Error("intent update error was hidden");
  }
  const failedRpc = fakeRepository({ releaseReservation: async () => ({ failed: true }) });
  const rpcResult = await releaseOwnedCheckout("owner-a", "cedi-reference", failedRpc.repository);
  if (rpcResult.status !== 500 || rpcResult.body.error !== "Could not release checkout reservation") {
    throw new Error("reservation release error was hidden");
  }
  const failedVerify = fakeRepository({ readReservationStatus: async () => ({ status: "reserved", failed: false }) });
  const verifyResult = await releaseOwnedCheckout("owner-a", "cedi-reference", failedVerify.repository);
  if (verifyResult.status !== 500 || verifyResult.body.error !== "Checkout reservation is not released") {
    throw new Error("unreleased reservation was reported as successful");
  }
});
