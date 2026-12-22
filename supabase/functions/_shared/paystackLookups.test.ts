import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { fetchBoundSubscriptionAmount, chargePlanCode, findChargeSubscriptions, isCheckoutAbandoned, cancelSubscriptions, liveSubscriptionCodes, blockedByLiveCard } from "./paystackLookups.ts";

const reply = (status: number, body: unknown) => () => Promise.resolve(new Response(JSON.stringify(body), { status }));
const charge = { plan: { plan_code: "PLN_a" }, customer: { id: 7 }, authorization: { authorization_code: "AUTH_1" } };
const sub = (code: string, extra: Record<string, unknown> = {}) => ({
  subscription_code: code, status: "active", plan: { plan_code: "PLN_a" }, customer: { id: 7 },
  authorization: { authorization_code: "AUTH_1" }, createdAt: "2026-12-18T00:00:00Z", ...extra,
});

Deno.test("plan code is read from webhook and verify shapes", () => {
  assertEquals(chargePlanCode({ plan: { plan_code: "PLN_a" } }), "PLN_a");
  assertEquals(chargePlanCode({ plan: "PLN_a", plan_object: {} }), "PLN_a");
  assertEquals(chargePlanCode({ plan: {} }), undefined);
});

Deno.test("only this customer's live subscription on this plan and card matches, newest first", async () => {
  const rows = [
    sub("SUB_old", { createdAt: "2026-11-01T00:00:00Z" }),
    sub("SUB_new"),
    sub("SUB_otherplan", { plan: { plan_code: "PLN_b" } }),
    sub("SUB_otherperson", { customer: { id: 8 } }),
    sub("SUB_dead", { status: "cancelled" }),
    sub("SUB_othercard", { authorization: { authorization_code: "AUTH_2" } }),
  ];
  const found = await findChargeSubscriptions("k", charge, reply(200, { data: rows }));
  assertEquals(found.map((s) => s.code), ["SUB_new", "SUB_old"]);
});

Deno.test("a failed lookup throws so the webhook is retried", async () => {
  await assertRejects(() => findChargeSubscriptions("k", charge, reply(500, {})));
});

Deno.test("a checkout is released only when no money can arrive", async () => {
  const check = (status: number, body: unknown) => isCheckoutAbandoned("k", "r", reply(status, body));
  assertEquals(await check(200, { data: { status: "abandoned" } }), true);
  assertEquals(await check(200, { data: { status: "failed" } }), true);
  assertEquals(await check(400, { code: "transaction_not_found" }), false);
  for (const status of ["success", "pending", "ongoing", "processing", "queued"]) {
    assertEquals(await check(200, { data: { status } }), false);
  }
  assertEquals(await check(401, { message: "Invalid key" }), false);
});

Deno.test("live codes are the chargeable ones, and unknown when any lookup fails", async () => {
  const byCode: typeof fetch = (url) => {
    const code = String(url).split("/").pop()!;
    const status = code === "SUB_on" ? "active" : "non-renewing";
    return Promise.resolve(new Response(JSON.stringify({ data: { subscription_code: code, status } })));
  };
  assertEquals(await liveSubscriptionCodes("k", ["SUB_on", "SUB_off"], byCode), ["SUB_on"]);
  assertEquals(await liveSubscriptionCodes("k", ["SUB_on"], reply(500, {})), null);
});

Deno.test("Mobile Money is refused while a card subscription can charge, or cannot be checked", async () => {
  const admin = (code: string | null) => ({
    from: () => {
      const query: any = {
        select: () => query,
        eq: () => query,
        maybeSingle: () => Promise.resolve({ data: { paystack_subscription_code: code } }),
        limit: () => Promise.resolve({ data: [] }),
      };
      return query;
    },
  });
  const sub = (status: string) => reply(200, { data: { subscription_code: "SUB_a", status } });
  assertEquals(await blockedByLiveCard(admin(null), "k", "u"), null);
  assertEquals(await blockedByLiveCard(admin("SUB_a"), "k", "u", sub("active")), "card_subscription_active");
  assertEquals(await blockedByLiveCard(admin("SUB_a"), "k", "u", sub("non-renewing")), null);
  assertEquals(await blockedByLiveCard(admin("SUB_a"), "k", "u", reply(500, {})), "card_subscription_unverified");
});

Deno.test("cancelling disables only chargeable subscriptions and reports any failure", async () => {
  const run = async (status: string, disableOk = true) => {
    const posts: unknown[] = [];
    const fake: typeof fetch = (_url, init) => {
      if (init?.method === "POST") {
        posts.push(JSON.parse(String(init.body)));
        return Promise.resolve(new Response(JSON.stringify({ status: disableOk }), { status: disableOk ? 200 : 400 }));
      }
      return Promise.resolve(new Response(JSON.stringify({ data: { subscription_code: "SUB_a", status, email_token: "t" } })));
    };
    return [await cancelSubscriptions("k", ["SUB_a"], fake), posts] as const;
  };
  assertEquals(await run("active"), [true, [{ code: "SUB_a", token: "t" }]]);
  assertEquals(await run("non-renewing"), [true, []]);
  assertEquals((await run("active", false))[0], false);
  assertEquals(await cancelSubscriptions("k", ["SUB_a"], reply(500, {})), false);
});

Deno.test("bound subscription amount requires matching code, currency and purchased cadence", async () => {
  const response = (interval: string, code = "PLN_a", amount = 1500) => reply(200, {
    status: true, data: { subscription_code: "SUB_a", amount, plan: { plan_code: code, currency: "GHS", interval } },
  });
  assertEquals(await fetchBoundSubscriptionAmount("key", "SUB_a", "PLN_a", "monthly", response("monthly")), 1500);
  assertEquals(await fetchBoundSubscriptionAmount("key", "SUB_a", "PLN_a", "yearly", response("monthly")), null);
  assertEquals(await fetchBoundSubscriptionAmount("key", "SUB_a", "PLN_a", "yearly", response("annually", "PLN_a", 19000)), 19000);
  assertEquals(await fetchBoundSubscriptionAmount("key", "SUB_a", "PLN_a", "monthly", response("monthly", "PLN_other")), null);
  await assertRejects(() => fetchBoundSubscriptionAmount("key", "SUB_a", "PLN_a", "monthly", reply(500, {})));
});
