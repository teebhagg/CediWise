import { createSubscriptionJanitorHandler } from "./index.ts";

const TOKEN = "test-internal-token";
const FIXED_NOW = new Date("2026-12-01T00:00:00.000Z");

function makeEnv(values: Record<string, string | undefined>) {
  return (name: string) => values[name];
}

function makeRequest(path = "/", token = TOKEN, method = "POST") {
  const headers = new Headers();
  if (token) headers.set("x-internal-service-token", token);
  return new Request(`https://example.test${path}`, { method, headers });
}

function createFakeAdmin(options: {
  queryError?: string;
  updateError?: "cadence" | "momo_grace" | "grace_expiry" | "trial_expiry";
  writesMatch?: boolean;
  extraCadenceCandidate?: boolean;
  atCandidateLimit?: boolean;
  paidTrialCandidate?: boolean;
  unpaidStackedTrialCandidate?: boolean;
  reviewWriteError?: boolean;
  scheduledCancellationCandidate?: boolean;
  unpricedCadenceCandidate?: boolean;
} = {}) {
  const rowsBySelection: Record<string, unknown[]> = {
    "user_id, plan, grace_period_days, next_billing_date": [{ user_id: "momo-user", plan: "sme", grace_period_days: 5, next_billing_date: "2026-11-30T00:00:00.000Z" }],
    "user_id, pending_billing_cycle, current_period_end": [{ user_id: "cadence-user", pending_billing_cycle: "quarterly", current_period_end: "2026-11-30T00:00:00.000Z" }],
    "user_id, plan, grace_period_end": [{ user_id: "expired-user", plan: "sme", grace_period_end: "2026-11-30T00:00:00.000Z" }],
    "user_id, plan, trial_ends_at, pending_tier, current_period_start, current_period_end, billing_cycle, payment_preference": [
      { user_id: "trial-user", plan: "sme", trial_ends_at: "2026-11-30T00:00:00.000Z", pending_tier: null, current_period_start: null, current_period_end: null, billing_cycle: null, payment_preference: null },
    ],
  };
  if (options.paidTrialCandidate) {
    rowsBySelection["user_id, plan, trial_ends_at, pending_tier, current_period_start, current_period_end, billing_cycle, payment_preference"] = [
      { user_id: "trial-user", plan: "sme", trial_ends_at: "2026-11-30T00:00:00.000Z", pending_tier: "budget", current_period_start: null, current_period_end: null, billing_cycle: "monthly", payment_preference: "momo" },
    ];
    rowsBySelection["user_id,plan_key,billing_cycle,period_start,period_end"] = [{
      user_id: "trial-user",
      plan_key: "budget_monthly",
      billing_cycle: "monthly",
      period_start: "2026-11-30T00:00:00.000Z",
      period_end: "2026-12-30T00:00:00.000Z",
    }];
  }
  if (options.unpaidStackedTrialCandidate) {
    rowsBySelection["user_id, plan, trial_ends_at, pending_tier, current_period_start, current_period_end, billing_cycle, payment_preference"] = [
      { user_id: "trial-user", plan: "sme", trial_ends_at: "2026-11-30T00:00:00.000Z", pending_tier: "budget", current_period_start: null, current_period_end: null, billing_cycle: "monthly", payment_preference: "momo" },
    ];
    rowsBySelection["user_id,plan_key,billing_cycle,period_start,period_end"] = [];
  }
  if (options.scheduledCancellationCandidate) {
    rowsBySelection["user_id, plan, pending_tier, pending_tier_start_date, current_period_end, updated_at"] = [{
      user_id: "cancelled-momo-user",
      plan: "sme",
      pending_tier: "free",
      pending_tier_start_date: "2026-11-30T00:00:00.000Z",
      current_period_end: "2026-11-30T00:00:00.000Z",
      updated_at: "2026-11-29T00:00:00.000Z",
    }];
  }
  if (options.extraCadenceCandidate) {
    rowsBySelection["user_id, pending_billing_cycle, current_period_end"].push({
      user_id: "cadence-user-2",
      pending_billing_cycle: "quarterly",
      current_period_end: "2026-11-29T00:00:00.000Z",
    });
  }
  if (options.atCandidateLimit) {
    for (const [selection, rows] of Object.entries(rowsBySelection)) {
      rowsBySelection[selection] = Array.from({ length: 1000 }, () => rows[0]);
    }
  }
  const writes: unknown[] = [];
  const updatePredicates: unknown[][] = [];
  const heartbeatInserts: unknown[] = [];
  const heartbeatUpdates: unknown[] = [];
  const paymentReviewWrites: unknown[] = [];
  const admin = {
    from(table: string) {
      if (table === "subscription_janitor_runs") {
        const query: Record<string, unknown> = {};
        query.select = () => query;
        query.eq = () => query;
        query.insert = (value: unknown) => {
          heartbeatInserts.push(value);
          return query;
        };
        query.update = (value: unknown) => {
          heartbeatUpdates.push(value);
          return query;
        };
        query.single = () => Promise.resolve({ data: { id: "janitor-run-1" }, error: null });
        query.then = (resolve: (value: unknown) => unknown) =>
          Promise.resolve(resolve({ data: null, error: null }));
        return query;
      }
      if (table === "subscription_trial_payment_reviews") {
        const query: Record<string, unknown> = {};
        query.upsert = (value: unknown) => {
          paymentReviewWrites.push(value);
          return query;
        };
        query.then = (resolve: (value: unknown) => unknown) =>
          Promise.resolve(resolve({ data: null, error: options.reviewWriteError ? { message: "raw database detail" } : null }));
        return query;
      }

      let selection = "";
      let update: unknown;
      let updateStage: string | undefined;
      const filters: unknown[][] = [];
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq", "neq", "not", "is", "lt", "lte", "gte", "limit", "in", "order"]) {
        query[method] = (...args: unknown[]) => {
          if (method === "select") selection = String(args[0]);
          if (method !== "select") filters.push([method, ...args]);
          return query;
        };
      }
      query.update = (value: unknown) => {
        update = value;
        const values = value as Record<string, unknown>;
        updateStage = values.status === "grace_period"
          ? "momo_grace"
          : values.cancel_at_period_end === false && values.pending_tier === null && "pending_tier_start_date" in values && values.status === undefined
            ? "cancellation"
          : values.trial_ends_at === null || values.status === "pending_payment" || (values.status === "expired" && "pending_tier" in values && filters.some(([method, column, value]) => method === "eq" && column === "status" && value === "trial"))
            ? "trial_expiry"
            : values.plan === "free"
              ? "grace_expiry"
              : "cadence";
        writes.push(value);
        updatePredicates.push(filters);
        return query;
      };
      query.then = (resolve: (value: unknown) => unknown) => {
        const isQueryError = !update && options.queryError && selection.includes(options.queryError);
        const matchingRow = filters.find(([method]) => method === "eq")?.[2];
        const isCadenceUser = table === "subscriptions" && typeof matchingRow === "string" && matchingRow.startsWith("cadence-user");
        const contractRow = !options.unpricedCadenceCandidate && table === "subscription_contract_prices" && matchingRow === "cadence-user"
          ? [{
            plan_key: "sme_monthly", amount_pesewas: 2900, last_reference: "cadence-paid-ref", last_reference_amount_pesewas: 2900,
            pending_plan_key: "sme_quarterly", pending_amount_pesewas: 7500, pending_reference: "cadence-paid-ref",
            pending_reference_amount_pesewas: 2900, pending_effective_at: "2026-11-30T00:00:00.000Z",
          }]
          : [];
        const data = update
          ? options.writesMatch === false ? [] : [{ user_id: matchingRow }]
          : isCadenceUser && selection === "plan,updated_at" ? [{ plan: "sme", updated_at: "2026-11-29T00:00:00.000Z" }]
          : isCadenceUser && selection === "plan" ? [{ plan: "sme" }]
          : table === "subscription_contract_prices" ? contractRow
          : table === "paystack_applied_charges" && matchingRow === "cadence-paid-ref" ? [{ reference: "cadence-paid-ref", user_id: "cadence-user" }]
          : rowsBySelection[selection] ?? [];
        const error = isQueryError || (update && options.updateError === updateStage)
          ? { message: "raw database detail" }
          : null;
        return Promise.resolve(resolve({ data, error }));
      };
      query.maybeSingle = () => new Promise((resolve: (value: unknown) => void) => {
        query.then((result: unknown) => {
          const rows = result as { data: unknown[]; error: unknown };
          resolve({
            data: (() => {
          const isCadenceUser = filters.some(([method, column, value]) => method === "eq" && column === "user_id" && typeof value === "string" && value.startsWith("cadence-user"));
          if (table === "subscription_contract_prices" && isCadenceUser && !options.unpricedCadenceCandidate) return {
            plan_key: "sme_monthly", amount_pesewas: 2900, last_reference: "cadence-paid-ref", last_reference_amount_pesewas: 2900,
            pending_plan_key: "sme_quarterly", pending_amount_pesewas: 7500, pending_reference: "cadence-paid-ref",
            pending_reference_amount_pesewas: 2900, pending_effective_at: "2026-11-30T00:00:00.000Z",
          };
          if (table === "paystack_applied_charges" && isCadenceUser) return { reference: "cadence-paid-ref", user_id: "cadence-user" };
          if (table === "subscriptions" && isCadenceUser && selection === "plan,updated_at") return { plan: "sme", updated_at: "2026-11-29T00:00:00.000Z" };
          if (table === "subscriptions" && isCadenceUser && selection === "plan") return { plan: "sme" };
          return rows.data[0] ?? null;
            })(), error: rows.error,
          });
        });
      });
      return query;
    },
  };
  return { admin: admin as never, writes, updatePredicates, heartbeatInserts, heartbeatUpdates, paymentReviewWrites };
}

function makeHandler(options: {
  enabled?: boolean;
  cronSecret?: string;
  serviceRoleKey?: string;
  url?: string;
  fake?: ReturnType<typeof createFakeAdmin>;
} = {}) {
  const serviceRoleKey = options.serviceRoleKey ?? "test-service-role-key";
  const fake = options.fake ?? createFakeAdmin();
  let clientCreations = 0;
  const handler = createSubscriptionJanitorHandler({
    env: makeEnv({
      CRON_SECRET: options.cronSecret ?? TOKEN,
      ENABLE_AUTO_DOWNGRADE: options.enabled === false ? "false" : "true",
      SUPABASE_URL: options.url ?? "https://project.test",
      SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
    }),
    createAdmin: () => {
      clientCreations++;
      return fake.admin;
    },
    now: () => FIXED_NOW,
  });
  return { handler, fake, getClientCreations: () => clientCreations };
}

Deno.test("OPTIONS requests remain unauthenticated preflight requests", async () => {
  const { handler, getClientCreations } = makeHandler();
  const response = await handler(makeRequest("/", "", "OPTIONS"));
  assertEquals(response.status, 200);
  assertEquals(getClientCreations(), 0);
});

Deno.test("every non-OPTIONS request requires the internal service token", async () => {
  const { handler, getClientCreations } = makeHandler();
  const missing = await handler(makeRequest("/", ""));
  const wrong = await handler(makeRequest("/", "wrong-token"));
  assertEquals(missing.status, 401);
  assertEquals(wrong.status, 401);
  assertEquals(getClientCreations(), 0);
});

Deno.test("dedicated cron secret takes precedence over the service role fallback", async () => {
  const { handler, getClientCreations } = makeHandler({ cronSecret: "dedicated-token" });
  const serviceRoleToken = await handler(makeRequest("/", "test-service-role-key"));
  const dedicatedToken = await handler(makeRequest("/", "dedicated-token"));
  assertEquals(serviceRoleToken.status, 401);
  assertEquals(dedicatedToken.status, 200);
  assertEquals(getClientCreations(), 1);
});

Deno.test("service role token is the fallback when CRON_SECRET is unset", async () => {
  const { handler } = makeHandler({ cronSecret: "" });
  const response = await handler(makeRequest("/", "test-service-role-key"));
  assertEquals(response.status, 200);
});

Deno.test("disabled auto-downgrade preserves the authenticated apply skip response", async () => {
  const { handler, fake, getClientCreations } = makeHandler({ enabled: false });
  const response = await handler(makeRequest("/?mode=apply"));
  const body = await response.json();
  assertEquals(response.status, 200);
  assertEquals(body.skipped, true);
  assertEquals(body.reason, "ENABLE_AUTO_DOWNGRADE is not true");
  assertEquals(fake.writes.length, 0);
  assertEquals(getClientCreations(), 1);
  assertEquals((fake.heartbeatInserts[0] as Record<string, unknown>).mode, "apply");
  assertEquals((fake.heartbeatUpdates[0] as Record<string, unknown>).status, "skipped");
});

Deno.test("report-only returns all candidate groups without writing", async () => {
  const { handler, fake } = makeHandler();
  const response = await handler(makeRequest("/?mode=report_only"));
  const body = await response.json();
  assertEquals(response.status, 200);
  assertEquals(body.report_only, true);
  assertEquals(body.results_truncated, false);
  assertEquals(body.cadence_period_end_candidates, 1);
  assertEquals(body.cancellation_candidates.length, 0);
  assertEquals(body.momo_grace_candidates, 1);
  assertEquals(body.grace_expire_candidates, 1);
  assertEquals(body.trial_expiry_candidates, 1);
  assertEquals(body.cadence_candidates[0].user_id, "cadence-user");
  assertEquals(body.momo_grace[0].user_id, "momo-user");
  assertEquals(body.grace_expire[0].user_id, "expired-user");
  assertEquals(body.trials_to_expire[0].user_id, "trial-user");
  assertEquals(fake.writes.length, 0);
  assertEquals(fake.heartbeatInserts.length, 1);
  assertEquals((fake.heartbeatInserts[0] as Record<string, unknown>).mode, "report_only");
  assertEquals((fake.heartbeatUpdates[0] as Record<string, unknown>).status, "succeeded");
  assertEquals((fake.heartbeatUpdates[0] as Record<string, unknown>).momo_grace_candidate_count, 1);
});

Deno.test("report-only includes scheduled cancellation candidates and writes nothing", async () => {
  const fake = createFakeAdmin({ scheduledCancellationCandidate: true });
  const { handler } = makeHandler({ fake });
  const response = await handler(makeRequest("/?mode=report_only"));
  const body = await response.json();

  assertEquals(response.status, 200);
  assertEquals(body.cancellation_candidates.length, 1);
  assertEquals(body.cancellation_candidates[0].user_id, "cancelled-momo-user");
  assertEquals(fake.writes.length, 0);
});

Deno.test("apply expires scheduled cancellations only after period end with stale-state guards", async () => {
  const fake = createFakeAdmin({ scheduledCancellationCandidate: true });
  const { handler } = makeHandler({ fake });
  const response = await handler(makeRequest("/?mode=apply"));
  const body = await response.json();
  const cancellationPatch = fake.writes.find((value) =>
    (value as Record<string, unknown>).pending_tier_start_date === null
  ) as Record<string, unknown> | undefined;
  const cancellationPredicates = fake.updatePredicates.find((predicates) =>
    predicates.some(([method, column]) => method === "eq" && column === "pending_tier_start_date")
  );

  assertEquals(response.status, 200);
  assertEquals(body.cancellation_candidates, 1);
  assertEquals(body.cancellation_applied, 1);
  assertEquals(cancellationPatch?.plan, "free");
  assertEquals(cancellationPatch?.status, "expired");
  assertEquals(hasPredicate(cancellationPredicates ?? [], "pending_tier_start_date"), true);
  assertEquals(
    cancellationPredicates?.some(([method, column]) => method === "lt" && column === "current_period_end") ?? false,
    true,
  );
  assertEquals(hasPredicate(cancellationPredicates ?? [], "updated_at"), true);
});

Deno.test("report-only signals when candidate groups reach the query cap", async () => {
  const fake = createFakeAdmin({ atCandidateLimit: true });
  const { handler } = makeHandler({ fake });
  const response = await handler(makeRequest("/?mode=report_only"));
  const body = await response.json();
  assertEquals(response.status, 200);
  assertEquals(body.candidate_limit, 1000);
  assertEquals(body.results_truncated, true);
  assertEquals(body.truncated.cadence, true);
  assertEquals(body.truncated.momo_grace, true);
  assertEquals(body.truncated.grace_expiry, true);
});

Deno.test("report-only remains available while auto-downgrade is disabled", async () => {
  const { handler, fake } = makeHandler({ enabled: false });
  const response = await handler(makeRequest("/?mode=report_only"));
  const body = await response.json();
  assertEquals(response.status, 200);
  assertEquals(body.report_only, true);
  assertEquals(body.momo_grace_candidates, 1);
  assertEquals(fake.writes.length, 0);
});

Deno.test("only explicit apply mode can write and invalid modes fail closed", async () => {
  const { handler, fake } = makeHandler();
  const implicit = await handler(makeRequest());
  const invalidMode = await handler(makeRequest("/?mode=aply"));
  const invalidReportOnly = await handler(makeRequest("/?report_only=treu"));
  assertEquals(implicit.status, 200);
  assertEquals((await implicit.json()).report_only, true);
  assertEquals(invalidMode.status, 400);
  assertEquals(invalidReportOnly.status, 400);
  assertEquals(fake.writes.length, 0);
});

Deno.test("non-POST requests are rejected and responses disable caching", async () => {
  const { handler } = makeHandler();
  const response = await handler(makeRequest("/", TOKEN, "GET"));
  assertEquals(response.status, 405);
  assertEquals(response.headers.get("Cache-Control"), "no-store");
});

Deno.test("cadence query failure fails a preview without exposing database errors", async () => {
  const fake = createFakeAdmin({ queryError: "pending_billing_cycle" });
  const { handler } = makeHandler({ fake });
  const response = await handler(makeRequest("/?mode=report_only"));
  const body = await response.json();
  assertEquals(response.status, 500);
  assertEquals(body.error, "Janitor run failed");
  assertEquals(JSON.stringify(body).includes("raw database detail"), false);
  assertEquals((fake.heartbeatUpdates[0] as Record<string, unknown>).status, "failed");
  assertEquals((fake.heartbeatUpdates[0] as Record<string, unknown>).cadence_failure_count, 1);
});

Deno.test("unpriced legacy cadence remains pending for explicit renewal reconfirmation", async () => {
  const fake = createFakeAdmin({ unpricedCadenceCandidate: true });
  const { handler } = makeHandler({ fake });
  const response = await handler(makeRequest("/?mode=apply"));
  const body = await response.json();
  assertEquals(response.status, 200);
  assertEquals(body.cadence_applied, 0);
  assertEquals(fake.writes.some((value) => (value as Record<string, unknown>).pending_billing_cycle === null), false);
});

Deno.test("apply counts only rows updated and guards selected due values", async () => {
  const fake = createFakeAdmin({ writesMatch: false });
  const { handler } = makeHandler({ fake });
  const response = await handler(makeRequest("/?mode=apply"));
  const body = await response.json();
  assertEquals(response.status, 200);
  assertEquals(body.cadence_applied, 0);
  assertEquals(body.momo_grace_started, 0);
  assertEquals(body.downgraded, 0);
  assertEquals(body.trials_expired, 0);
  assertEquals(hasPredicate(fake.updatePredicates[0], "current_period_end"), true);
  assertEquals(hasPredicate(fake.updatePredicates[1], "payment_preference"), true);
  assertEquals(hasPredicate(fake.updatePredicates[1], "plan"), true);
  assertEquals(hasPredicate(fake.updatePredicates[1], "next_billing_date"), true);
  assertEquals(hasPredicate(fake.updatePredicates[2], "grace_period_end"), true);
  assertEquals(hasPredicate(fake.updatePredicates[3], "trial_ends_at"), true);
});

Deno.test("trial expiry promotes only a paid stacked plan and protects a full paid cycle", async () => {
  const fake = createFakeAdmin({ paidTrialCandidate: true });
  const { handler } = makeHandler({ fake });
  const response = await handler(makeRequest("/?mode=apply"));
  const body = await response.json();
  const trialPatch = fake.writes.find((value) =>
    (value as Record<string, unknown>).trial_ends_at === null
  ) as Record<string, unknown> | undefined;
  assertEquals(response.status, 200);
  assertEquals(body.trials_expired, 0);
  assertEquals(body.stacked_trials_activated, 1);
  assertEquals(trialPatch?.plan, "budget");
  assertEquals(trialPatch?.status, "active");
  assertEquals(trialPatch?.current_period_start, "2026-11-30T00:00:00.000Z");
  assertEquals(trialPatch?.current_period_end, "2026-12-30T00:00:00.000Z");
});

Deno.test("stacked trial without server payment proof moves to review without paid access", async () => {
  const fake = createFakeAdmin({ unpaidStackedTrialCandidate: true });
  const { handler } = makeHandler({ fake });
  const response = await handler(makeRequest("/?mode=apply"));
  const body = await response.json();
  const reviewPatch = fake.writes.find((value) =>
    (value as Record<string, unknown>).status === "pending_payment"
  ) as Record<string, unknown> | undefined;
  assertEquals(response.status, 200);
  assertEquals(body.trials_expired, 0);
  assertEquals(body.trial_payment_reviews, 1);
  assertEquals(reviewPatch?.plan, undefined);
  assertEquals(reviewPatch?.pending_tier, undefined);
  assertEquals(fake.paymentReviewWrites.length, 1);
  assertEquals((fake.paymentReviewWrites[0] as Record<string, unknown>).status, "open");
});

Deno.test("trial payment review write failure keeps the expired trial retryable", async () => {
  const fake = createFakeAdmin({ unpaidStackedTrialCandidate: true, reviewWriteError: true });
  const { handler } = makeHandler({ fake });
  const response = await handler(makeRequest("/?mode=apply"));
  const body = await response.json();
  assertEquals(response.status, 500);
  assertEquals(body.failure_counts.trial_expiry, 1);
  assertEquals(fake.writes.some((value) => (value as Record<string, unknown>).status === "pending_payment"), false);
});

Deno.test("any apply update error returns a generic failure", async () => {
  for (const stage of ["cadence", "momo_grace", "grace_expiry", "trial_expiry"] as const) {
    // The trial stage only writes when an expired unpaid trial exists, so give it one.
    const fake = createFakeAdmin({ updateError: stage as "cadence", unpaidStackedTrialCandidate: stage === "trial_expiry" });
    const { handler } = makeHandler({ fake });
    const response = await handler(makeRequest("/?mode=apply"));
    const body = await response.json();
    assertEquals(response.status, 500);
    assertEquals(body.error, "Janitor run incomplete");
    assertEquals(body.failure_counts[stage], 1);
    assertEquals(JSON.stringify(body).includes("raw database detail"), false);
  }
});

Deno.test("apply continues later rows and groups after row update failures", async () => {
  const fake = createFakeAdmin({ updateError: "cadence", extraCadenceCandidate: true });
  const { handler } = makeHandler({ fake });
  const response = await handler(makeRequest("/?mode=apply"));
  const body = await response.json();
  assertEquals(response.status, 500);
  assertEquals(body.ok, false);
  assertEquals(body.error, "Janitor run incomplete");
  assertEquals(body.failure_counts.cadence, 1);
  assertEquals(body.failure_counts.momo_grace, 0);
  assertEquals(body.failure_counts.grace_expiry, 0);
  assertEquals(body.momo_grace_started, 1);
  assertEquals(body.downgraded, 1);
  assertEquals(fake.writes.length, 4);
  assertEquals((fake.heartbeatUpdates[0] as Record<string, unknown>).status, "incomplete");
  assertEquals((fake.heartbeatUpdates[0] as Record<string, unknown>).cadence_failure_count, 1);
});

function hasPredicate(filters: unknown[][] | undefined, column: string): boolean {
  return filters?.some(([method, name]) => method === "eq" || method === "neq" || method === "is" ? name === column : false) ?? false;
}

function assertEquals(actual: unknown, expected: unknown) {
  if (actual !== expected) {
    throw new Error(`Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`);
  }
}
