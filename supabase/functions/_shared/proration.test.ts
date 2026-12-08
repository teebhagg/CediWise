import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  computeProratedTierUpgrade,
  pesewasToCheckoutGhs,
  pesewasToGhsMajor,
  planKeyToCadence,
  priceInPeriodForTierCadence,
} from "./proration.ts";

const periodStartIso = "2026-12-01T00:00:00.000Z";
const periodEndIso = "2027-01-01T00:00:00.000Z";

Deno.test("proration rejects non-upgrades and invalid or exhausted periods", () => {
  const common = {
    fromTier: "budget" as const,
    toTier: "sme" as const,
    periodCadence: "monthly" as const,
    toCadence: "monthly" as const,
    periodStartIso,
    periodEndIso,
    now: new Date("2026-12-16T12:00:00.000Z"),
  };
  assertEquals(computeProratedTierUpgrade({ ...common, fromTier: "sme" }), null);
  assertEquals(computeProratedTierUpgrade({
    ...common,
    fromTier: "sme",
    toTier: "budget",
  }), null);
  assertEquals(computeProratedTierUpgrade({ ...common, periodStartIso: "bad" }), null);
  assertEquals(computeProratedTierUpgrade({ ...common, periodEndIso: periodStartIso }), null);
  assertEquals(computeProratedTierUpgrade({ ...common, now: new Date(periodEndIso) }), null);
  assertEquals(computeProratedTierUpgrade({
    ...common,
    now: new Date("2027-01-02T00:00:00.000Z"),
  }), null);
});

Deno.test("proration computes monthly midpoint and rounds upward to whole GHS", () => {
  const result = computeProratedTierUpgrade({
    fromTier: "budget",
    toTier: "sme",
    periodCadence: "monthly",
    toCadence: "monthly",
    periodStartIso,
    periodEndIso,
    now: new Date("2026-12-17T00:00:00.000Z"),
  });
  assertEquals(result?.deltaFullPeriodPesewas, 1000);
  assertEquals(result?.amountPesewas, 500);
  assertEquals(result?.ratio, 15 / 31);
});

Deno.test("cross-cadence proration and near-full-period snap retain current pricing", () => {
  assertEquals(priceInPeriodForTierCadence("sme", "quarterly", "monthly"), 2167);
  assertEquals(priceInPeriodForTierCadence("sme", "monthly", "quarterly"), 7500);
  const crossCadence = computeProratedTierUpgrade({
    fromTier: "budget",
    toTier: "sme",
    periodCadence: "monthly",
    toCadence: "quarterly",
    periodStartIso,
    periodEndIso,
    now: new Date("2026-12-01T06:12:00.000Z"),
  });
  assertEquals(crossCadence?.deltaFullPeriodPesewas, 5000);
  assertEquals(crossCadence?.amountPesewas, 5000);
});

Deno.test("positive sub-cedi proration rounds up to the minimum whole GHS", () => {
  const result = computeProratedTierUpgrade({
    fromTier: "budget",
    toTier: "sme",
    periodCadence: "monthly",
    toCadence: "monthly",
    periodStartIso,
    periodEndIso,
    now: new Date("2026-12-30T00:00:00.000Z"),
  });
  assertEquals(result?.ratio, 2 / 31);
  assertEquals(result?.amountPesewas, 100);
});

Deno.test("98 percent boundary snaps the full delta while below it rounds normally", () => {
  const input = {
    fromTier: "budget" as const,
    toTier: "sme" as const,
    periodCadence: "monthly" as const,
    toCadence: "quarterly" as const,
    periodStartIso,
    periodEndIso,
  };
  const atBoundary = computeProratedTierUpgrade({
    ...input,
    now: new Date("2026-12-01T14:52:48.000Z"),
  });
  const justBelow = computeProratedTierUpgrade({
    ...input,
    now: new Date("2026-12-01T14:52:48.001Z"),
  });
  assertEquals(atBoundary?.ratio, 0.98);
  assertEquals(atBoundary?.amountPesewas, 5000);
  assertEquals(justBelow?.amountPesewas, 4900);
});

Deno.test("plan cadence and checkout conversion retain existing whole-GHS behavior", () => {
  assertEquals(planKeyToCadence("sme_quarterly"), "quarterly");
  assertEquals(planKeyToCadence("unknown"), "monthly");
  assertEquals(pesewasToGhsMajor(155), 1.55);
  assertEquals(pesewasToCheckoutGhs(155), 2);
});
