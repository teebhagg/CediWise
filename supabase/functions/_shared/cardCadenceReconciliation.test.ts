import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { shouldClearUnconfirmedCardCadence } from "./cardCadenceReconciliation.ts";

const currentCardPlan = {
  paymentPreference: "card",
  pendingBillingCycle: "quarterly",
  recordedProviderPlanCode: "PLN_monthly",
  currentProviderPlanCode: "PLN_monthly",
};

Deno.test("clears a stale local card cadence only when Paystack confirms the recorded plan", () => {
  assertEquals(shouldClearUnconfirmedCardCadence(currentCardPlan), true);
  assertEquals(shouldClearUnconfirmedCardCadence({ ...currentCardPlan, currentProviderPlanCode: "PLN_quarterly" }), false);
  assertEquals(shouldClearUnconfirmedCardCadence({ ...currentCardPlan, currentProviderPlanCode: null }), false);
  assertEquals(shouldClearUnconfirmedCardCadence({ ...currentCardPlan, recordedProviderPlanCode: null }), false);
  assertEquals(shouldClearUnconfirmedCardCadence({ ...currentCardPlan, paymentPreference: "momo" }), false);
  assertEquals(shouldClearUnconfirmedCardCadence({ ...currentCardPlan, pendingBillingCycle: null }), false);
});
