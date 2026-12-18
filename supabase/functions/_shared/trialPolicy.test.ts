import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { trialDaysAt, trialEndsAtIso } from "./trialPolicy.ts";

const lastMs = Date.UTC(2026, 11, 19, 23, 59, 59, 999);
const firstMs = Date.UTC(2026, 11, 20, 0, 0, 0, 0);

Deno.test("trial is 30 days through 19 December 2026", () => {
  assertEquals(trialDaysAt(lastMs), 30);
  assertEquals(trialDaysAt(Date.UTC(2026, 11, 2)), 30);
  assertEquals(trialEndsAtIso(Date.UTC(2026, 11, 2)), "2027-01-01T00:00:00.000Z");
});

Deno.test("trial is 15 days from 20 December 2026", () => {
  assertEquals(trialDaysAt(firstMs), 15);
  assertEquals(trialEndsAtIso(firstMs), "2027-01-04T00:00:00.000Z");
});
