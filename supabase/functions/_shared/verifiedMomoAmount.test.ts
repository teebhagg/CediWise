import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { verifiedMomoAttemptAmount } from "./verifiedMomoAmount.ts";

Deno.test("legacy MoMo attempt binds only the positive integer GHS provider amount", () => {
  assertEquals(verifiedMomoAttemptAmount(null, 2900, "GHS"), 2900);
  assertEquals(verifiedMomoAttemptAmount(undefined, 2900, "ghs"), 2900);
  assertEquals(verifiedMomoAttemptAmount(null, 0, "GHS"), null);
  assertEquals(verifiedMomoAttemptAmount(null, 29.01, "GHS"), null);
  assertEquals(verifiedMomoAttemptAmount(null, 2900, "USD"), null);
});

Deno.test("existing MoMo snapshot must agree with provider amount", () => {
  assertEquals(verifiedMomoAttemptAmount(2900, 2900, "GHS"), 2900);
  assertEquals(verifiedMomoAttemptAmount(2900, 1900, "GHS"), null);
});
