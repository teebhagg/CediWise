import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { createSubscriptionRemindersHandler, findCandidates } from "./index.ts";

const base = {
  id: "sub-1",
  user_id: "user-1",
  plan: "sme",
  status: "active",
  payment_preference: "momo",
  billing_cycle: "quarterly",
  next_billing_date: "2026-12-04T15:00:00.000Z",
  trial_ends_at: null,
};

Deno.test("creates MoMo reminders at T-3, T-1 and T0 with current cycle plan", () => {
  const forThree = findCandidates([base], "2026-12-01");
  const forOne = findCandidates([base], "2026-12-03");
  const dueToday = findCandidates([base], "2026-12-04");
  assertEquals(forThree.map((item) => [item.reminderType, item.planKey]), [["momo_renewal_t3", "sme_quarterly"]]);
  assertEquals(forOne.map((item) => item.reminderType), ["momo_renewal_t1"]);
  assertEquals(dueToday.map((item) => item.reminderType), ["momo_renewal_t0"]);
});

Deno.test("MoMo renewal reminders target a valid scheduled cadence", () => {
  const monthlyToQuarterly = { ...base, billing_cycle: "monthly", pending_billing_cycle: "quarterly" };
  const quarterlyToYearly = { ...base, billing_cycle: "quarterly", pending_billing_cycle: "yearly" };
  const invalidPending = { ...base, billing_cycle: "monthly", pending_billing_cycle: "unknown" };
  const cardSchedule = { ...monthlyToQuarterly, payment_preference: "card" };
  assertEquals(findCandidates([monthlyToQuarterly], "2026-12-01").map((item) => item.planKey), ["sme_quarterly"]);
  assertEquals(findCandidates([quarterlyToYearly], "2026-12-01").map((item) => item.planKey), ["sme_yearly"]);
  assertEquals(findCandidates([invalidPending, cardSchedule], "2026-12-01").map((item) => item.planKey), ["sme_monthly"]);
});

Deno.test("creates trial-end reminders at T-3 and T-1", () => {
  const trial = { ...base, status: "trial", payment_preference: null, trial_ends_at: "2026-12-04T00:00:00.000Z" };
  assertEquals(findCandidates([trial], "2026-12-01").map((item) => item.reminderType), ["trial_end_t3"]);
  assertEquals(findCandidates([trial], "2026-12-03").map((item) => item.reminderType), ["trial_end_t1"]);
});

Deno.test("excludes card renewals, cancelled plans, and non-reminder days", () => {
  const card = { ...base, payment_preference: "card" };
  const cancelled = { ...base, status: "cancelled" };
  const free = { ...base, plan: "free" };
  assertEquals(findCandidates([card, cancelled, free], "2026-12-01"), []);
  assertEquals(findCandidates([base], "2026-12-02"), []);
});

Deno.test("scheduled endpoint rejects missing and wrong tokens without constructing admin client", async () => {
  let created = 0;
  const handler = createSubscriptionRemindersHandler({
    env: (name) => ({ CRON_SECRET: "cron-test", SUPABASE_SERVICE_ROLE_KEY: "service-test", SUPABASE_URL: "https://unit.test", EXPO_ACCESS_TOKEN: "expo-test" } as Record<string, string>)[name],
    createAdmin: () => { created++; throw new Error("must not be called"); },
    fetch: async () => { throw new Error("must not send"); },
  });
  const missing = await handler(new Request("https://unit.test", { method: "POST" }));
  const wrong = await handler(new Request("https://unit.test", { method: "POST", headers: { "x-internal-service-token": "wrong" } }));
  assertEquals(missing.status, 401);
  assertEquals(wrong.status, 401);
  assertEquals(created, 0);
});
