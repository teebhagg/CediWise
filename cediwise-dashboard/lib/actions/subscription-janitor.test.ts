import { beforeEach, describe, expect, it, vi } from "vitest";

const { createAdminClient, requireAdminActionUser } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  requireAdminActionUser: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("@/lib/admin-action-auth", () => ({ requireAdminActionUser }));

import {
  fetchSubscriptionJanitorStatus,
} from "./subscription-janitor";
import { isJanitorRunStale, JANITOR_STALE_AFTER_HOURS } from "../subscription-janitor-status";

function makeQuery(data: unknown, error: unknown = null) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    order: vi.fn(() => query),
    limit: vi.fn(() => query),
    maybeSingle: vi.fn().mockResolvedValue({ data, error }),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(resolve({ data, error })),
  };
  return query;
}

describe("subscription janitor dashboard status", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAdminActionUser.mockResolvedValue({ id: "admin-1" });
  });

  it("requires an admin before creating a service-role client", async () => {
    requireAdminActionUser.mockRejectedValue(new Error("Unauthorized"));

    await expect(fetchSubscriptionJanitorStatus()).rejects.toThrow("Unauthorized");
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("returns the latest run and most recent success for an admin", async () => {
    const latest = makeQuery({
      mode: "apply",
      status: "incomplete",
      started_at: "2026-12-01T00:00:00.000Z",
      finished_at: "2026-12-01T00:01:00.000Z",
      cadence_candidate_count: 5,
      cancellation_candidate_count: 1,
      cancellation_applied_count: 1,
      cancellation_failure_count: 0,
      momo_grace_candidate_count: 2,
      grace_expiry_candidate_count: 3,
      cadence_updated_count: 4,
      momo_grace_started_count: 2,
      grace_expired_count: 3,
      cadence_failure_count: 1,
      momo_grace_failure_count: 0,
      grace_expiry_failure_count: 0,
      trial_expiry_failure_count: 0,
      trial_payment_review_count: 1,
      results_truncated: false,
    });
    const success = makeQuery({ finished_at: "2026-12-01T00:00:00.000Z" });
    const reviews = makeQuery([{
      user_id: "subscriber-1",
      trial_ends_at: "2026-11-30T00:00:00.000Z",
      pending_tier: "budget",
      billing_cycle: "monthly",
      reason: "missing_or_non_contiguous_payment_evidence",
      created_at: "2026-12-01T00:01:00.000Z",
    }]);
    createAdminClient.mockReturnValue({
      from: vi.fn().mockReturnValueOnce(latest).mockReturnValueOnce(success).mockReturnValueOnce(reviews),
    });

    const result = await fetchSubscriptionJanitorStatus();

    expect(result.available).toBe(true);
    expect(result.latestRun?.status).toBe("incomplete");
    expect(result.lastSuccessAt).toBe("2026-12-01T00:00:00.000Z");
    expect(latest.order).toHaveBeenCalledWith("started_at", { ascending: false });
    expect(success.eq).toHaveBeenCalledWith("status", "succeeded");
    expect(success.eq).toHaveBeenCalledWith("mode", "apply");
    expect(result.trialPaymentReviews).toHaveLength(1);
    expect(reviews.eq).toHaveBeenCalledWith("status", "open");
  });

  it("marks missing or older than 24-hour successes stale", () => {
    const now = Date.parse("2026-12-01T00:00:00.000Z");
    expect(JANITOR_STALE_AFTER_HOURS).toBe(24);
    expect(isJanitorRunStale(null, now)).toBe(true);
    expect(isJanitorRunStale("2026-11-30T00:00:00.000Z", now)).toBe(false);
    expect(isJanitorRunStale("2026-11-29T23:59:59.999Z", now)).toBe(true);
    expect(isJanitorRunStale("invalid timestamp", now)).toBe(true);
  });

  it("reports monitoring unavailable when the heartbeat table cannot be read", async () => {
    const failed = makeQuery(null, { message: "not found" });
    const success = makeQuery(null);
    const reviews = makeQuery([]);
    createAdminClient.mockReturnValue({
      from: vi.fn().mockReturnValueOnce(failed).mockReturnValueOnce(success).mockReturnValueOnce(reviews),
    });

    await expect(fetchSubscriptionJanitorStatus()).resolves.toEqual({
      available: false,
      latestRun: null,
      lastSuccessAt: null,
      stale: true,
      trialPaymentReviews: [],
    });
  });
});
