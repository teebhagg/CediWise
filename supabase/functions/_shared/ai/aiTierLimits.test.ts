import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { effectiveTierFromSubscription } from "./aiTierLimits.ts";

Deno.test("trial access ends at its server-issued timestamp", () => {
  const now = new Date();
  const trialEnd = new Date(now.getTime() + 60_000).toISOString();
  assertEquals(effectiveTierFromSubscription("sme", trialEnd, "trial"), "sme");
  assertEquals(effectiveTierFromSubscription("sme", new Date(now.getTime() - 60_000).toISOString(), "trial"), "free");
});

Deno.test("active paid access requires a current paid period", () => {
  const future = new Date(Date.now() + 60_000).toISOString();
  const past = new Date(Date.now() - 60_000).toISOString();
  assertEquals(effectiveTierFromSubscription("budget", null, "active", future), "budget");
  assertEquals(effectiveTierFromSubscription("sme", null, "active", past), "free");
  assertEquals(effectiveTierFromSubscription("sme", null, "pending_payment", future), "free");
});

Deno.test("grace access ends at its server-issued deadline", () => {
  const future = new Date(Date.now() + 60_000).toISOString();
  const past = new Date(Date.now() - 60_000).toISOString();
  assertEquals(effectiveTierFromSubscription("budget", null, "grace_period", past, future), "budget");
  assertEquals(effectiveTierFromSubscription("budget", null, "grace_period", past, past), "free");
});

Deno.test("trial stack grants paid access only with verified payment evidence", () => {
  const trialEnd = new Date(Date.now() - 60_000).toISOString();
  const paidEnd = new Date(Date.now() + 30 * 86400000).toISOString();
  const paidStart = new Date(Date.now() - 60_000).toISOString();
  assertEquals(effectiveTierFromSubscription("sme", trialEnd, "trial", paidEnd, null, "budget", "momo", "monthly", paidStart), "free");
  assertEquals(effectiveTierFromSubscription("sme", trialEnd, "trial", paidEnd, null, "budget", null, "monthly", paidStart), "free");
  assertEquals(effectiveTierFromSubscription("sme", trialEnd, "trial", paidEnd, null, "budget", "momo", "monthly", paidStart, paidEnd), "budget");
  assertEquals(effectiveTierFromSubscription("sme", trialEnd, "trial", paidEnd, null, "budget", "momo", "yearly", paidStart, paidEnd), "budget");
});

Deno.test("legacy writable trial payment markers do not grant paid access even with a future period", () => {
  const trialEnd = new Date(Date.now() - 60_000).toISOString();
  const paidStart = new Date(Date.now() - 40 * 86400000).toISOString();
  const oldPeriodEnd = new Date(Date.now() + 30 * 86400000).toISOString();
  assertEquals(effectiveTierFromSubscription(
    "sme", trialEnd, "trial", oldPeriodEnd, null, "budget", "card", "monthly", paidStart,
  ), "free");
});

