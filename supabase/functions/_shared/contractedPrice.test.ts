import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  canReconfirmLegacyMomoCadencePrice,
  hasRetainedPlanIdentity,
  resolveContractedPrice,
  type ContractedPriceAdmin,
} from "./contractedPrice.ts";

type Row = Record<string, unknown>;
class QueryFake {
  private filters: Array<(row: Row) => boolean> = [];
  private count = Number.POSITIVE_INFINITY;
  constructor(private readonly rows: Row[]) {}
  select(_columns: string) { return this; }
  eq(key: string, value: unknown) { this.filters.push((row) => row[key] === value); return this; }
  gte(key: string, value: string) { this.filters.push((row) => String(row[key]) >= value); return this; }
  lte(key: string, value: string) { this.filters.push((row) => String(row[key]) <= value); return this; }
  in(key: string, values: unknown[]) { this.filters.push((row) => values.includes(row[key])); return this; }
  order(_key: string, _options: { ascending: boolean }) { return this; }
  limit(count: number) { this.count = count; return this; }
  private result() { return this.rows.filter((row) => this.filters.every((filter) => filter(row))).slice(0, this.count); }
  async maybeSingle() { return { data: this.result()[0] ?? null, error: null }; }
  then(resolve: (value: { data: Row[]; error: null }) => unknown) {
    return Promise.resolve({ data: this.result(), error: null }).then(resolve);
  }
}

function admin(tables: Record<string, Row[]>): ContractedPriceAdmin {
  return { from: (table: string) => new QueryFake(tables[table] ?? []) };
}

const currentPeriod = {
  userId: "u1", planKey: "budget_monthly", periodStart: "2026-12-01T00:00:00Z",
  periodEnd: "2027-01-01T00:00:00Z", allowContract: false,
};

Deno.test("legacy period uses only its matching applied success event", async () => {
  const result = await resolveContractedPrice(admin({
    subscription_paid_periods: [{ reference: "r1", user_id: "u1", plan_key: "budget_monthly", source: "recurring_charge", amount_pesewas: null, currency: "GHS", period_start: currentPeriod.periodStart, period_end: currentPeriod.periodEnd }],
    paystack_applied_charges: [{ reference: "r1", user_id: "u1" }],
    subscription_payment_events: [{ reference: "r1", user_id: "u1", event_type: "charge.success", provider_status: "success", currency: "GHS", amount_pesewas: 2500 }],
  }), currentPeriod);
  assertEquals(result?.amount_pesewas, 2500);
  assertEquals(result?.reference, "r1");
});

Deno.test("missing owner proof, duplicate periods, and reversed evidence fail closed", async () => {
  const period = { reference: "r1", user_id: "u1", plan_key: "budget_monthly", source: "momo_attempt", amount_pesewas: 2500, currency: "GHS", period_start: currentPeriod.periodStart, period_end: currentPeriod.periodEnd };
  assertEquals(await resolveContractedPrice(admin({
    subscription_paid_periods: [period], paystack_applied_charges: [{ reference: "r1", user_id: "u2" }], subscription_payment_events: [],
  }), currentPeriod), null);
  assertEquals(await resolveContractedPrice(admin({
    subscription_paid_periods: [period, { ...period, reference: "r2" }], paystack_applied_charges: [{ reference: "r1", user_id: "u1" }], subscription_payment_events: [],
  }), currentPeriod), null);
  assertEquals(await resolveContractedPrice(admin({
    subscription_paid_periods: [period], paystack_applied_charges: [{ reference: "r1", user_id: "u1" }],
    subscription_payment_events: [{ reference: "r1", user_id: "u1", event_type: "refund.pending" }],
  }), currentPeriod), null);
});

Deno.test("scheduled cadence uses the saved future price and requires live applied ownership", async () => {
  const result = await resolveContractedPrice(admin({
    subscription_contract_prices: [{ user_id: "u1", plan_key: "sme_monthly", amount_pesewas: 2900, last_reference: "r1", last_reference_amount_pesewas: 3000, pending_plan_key: "sme_yearly", pending_amount_pesewas: 29000, pending_reference: "r1", pending_reference_amount_pesewas: 3000 }],
    paystack_applied_charges: [{ reference: "r1", user_id: "u1" }], subscription_payment_events: [],
  }), { userId: "u1", planKey: "sme_yearly" });
  assertEquals(result?.amount_pesewas, 29000);
  assertEquals(result?.source, "scheduled_contract");
});

Deno.test("retained no-contract identity must match the scheduled tier and cadence exactly", async () => {
  const source = admin({
    subscriptions: [{ user_id: "u1", plan: "sme", billing_cycle: "monthly", pending_billing_cycle: "yearly" }],
  });
  assertEquals(await hasRetainedPlanIdentity(source, "u1", "sme_yearly", "yearly"), true);
  assertEquals(await hasRetainedPlanIdentity(source, "u1", "sme_monthly", "yearly"), false);
  assertEquals(await hasRetainedPlanIdentity(source, "u1", "budget_yearly", "yearly"), false);
});

Deno.test("legacy cadence identity can be reconstructed from a verified current contract", async () => {
  const source = admin({
    subscription_contract_prices: [{ user_id: "u1", plan_key: "sme_monthly", pending_plan_key: null }],
  });
  assertEquals(await hasRetainedPlanIdentity(source, "u1", "sme_quarterly", "quarterly"), true);
  assertEquals(await hasRetainedPlanIdentity(source, "u1", "budget_quarterly", "quarterly"), false);
});

Deno.test("expired legacy MoMo cadence can be reconfirmed only with matching verified history", () => {
  const base = {
    status: "expired",
    paymentPreference: "momo",
    targetTierMatchesRetainedPlan: true,
    targetCadence: "quarterly",
    pendingCadence: "quarterly",
    hasTargetPriceEvidence: false,
    hasStoredContract: true,
    currentContractIsVerified: true,
  };
  assertEquals(canReconfirmLegacyMomoCadencePrice(base), true);
  assertEquals(canReconfirmLegacyMomoCadencePrice({ ...base, status: "grace_period" }), true);
  assertEquals(canReconfirmLegacyMomoCadencePrice({ ...base, status: "active" }), false);
  assertEquals(canReconfirmLegacyMomoCadencePrice({ ...base, paymentPreference: "card" }), false);
  assertEquals(canReconfirmLegacyMomoCadencePrice({ ...base, targetCadence: "yearly" }), false);
  assertEquals(canReconfirmLegacyMomoCadencePrice({ ...base, hasTargetPriceEvidence: true }), false);
  assertEquals(canReconfirmLegacyMomoCadencePrice({ ...base, currentContractIsVerified: false }), false);
  assertEquals(canReconfirmLegacyMomoCadencePrice({ ...base, hasStoredContract: false }), true);
});

Deno.test("contradictory success events invalidate an immutable paid period", async () => {
  const period = { reference: "r1", user_id: "u1", plan_key: "budget_monthly", source: "momo_attempt", amount_pesewas: 2500, currency: "GHS", period_start: currentPeriod.periodStart, period_end: currentPeriod.periodEnd };
  assertEquals(await resolveContractedPrice(admin({
    subscription_paid_periods: [period],
    paystack_applied_charges: [{ reference: "r1", user_id: "u1" }],
    subscription_payment_events: [{ reference: "r1", user_id: "u1", event_type: "charge.success", provider_status: "failed", currency: "USD", amount_pesewas: 2500 }],
  }), currentPeriod), null);
  assertEquals(await resolveContractedPrice(admin({
    subscription_paid_periods: [period],
    paystack_applied_charges: [{ reference: "r1", user_id: "u1" }],
    subscription_payment_events: [{ reference: "r1", user_id: "u1", event_type: "charge.success", provider_status: "success", currency: "GHS", amount_pesewas: 1900 }],
  }), currentPeriod), null);
});

Deno.test("lapsed-plan identity only matches the exact current or confirmed pending plan", async () => {
  const tables = {
    subscription_contract_prices: [{ user_id: "u1", plan_key: "budget_monthly", pending_plan_key: "budget_yearly" }],
  };
  assertEquals(await hasRetainedPlanIdentity(admin(tables), "u1", "budget_monthly"), true);
  assertEquals(await hasRetainedPlanIdentity(admin(tables), "u1", "budget_yearly"), false);
  assertEquals(await hasRetainedPlanIdentity(admin(tables), "u1", "budget_yearly", "yearly"), true);
  assertEquals(await hasRetainedPlanIdentity(admin(tables), "u1", "budget_monthly", "yearly"), false);
  assertEquals(await hasRetainedPlanIdentity(admin(tables), "u1", "sme_yearly", "yearly"), false);
});

Deno.test("legacy successful MoMo attempts without amount snapshots use matching success events", async () => {
  const result = await resolveContractedPrice(admin({
    subscription_paid_periods: [{ reference: "legacy-momo", user_id: "u1", plan_key: "budget_monthly", source: "momo_attempt", amount_pesewas: null, currency: "GHS", period_start: currentPeriod.periodStart, period_end: currentPeriod.periodEnd }],
    momo_charge_attempts: [{ user_id: "u1", paystack_reference: "legacy-momo", plan_key: "budget_monthly", status: "success", amount_pesewas: null }],
    paystack_applied_charges: [{ reference: "legacy-momo", user_id: "u1" }],
    subscription_payment_events: [{ reference: "legacy-momo", user_id: "u1", event_type: "charge.success", provider_status: "success", currency: "GHS", amount_pesewas: 2500 }],
  }), currentPeriod);
  assertEquals(result?.amount_pesewas, 2500);
});
