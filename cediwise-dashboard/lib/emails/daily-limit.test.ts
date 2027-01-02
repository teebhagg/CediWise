import { describe, expect, it } from "vitest";
import { dailyLimit, limitReached, nextMidnight, startOfDay } from "@/supabase-functions/send-email-campaign/daily-limit";
import { deliveryProblem, deliveryStatusLabel, formatResumeTime } from "./labels";

describe("daily email limit", () => {
  it("defaults to 100, and ignores a setting it cannot read", () => {
    expect([undefined, "", "lots", "-5", "250", "0"].map(dailyLimit)).toEqual([100, 100, 100, 100, 250, Infinity]);
  });

  it("resumes at the next midnight, across a year end", () => {
    const now = new Date("2026-12-31T23:59:59Z");
    expect(nextMidnight(now).toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(startOfDay(now).toISOString()).toBe("2026-12-31T00:00:00.000Z");
    expect(formatResumeTime(nextMidnight(now).toISOString())).toBe("1 Jan 2027 at 12:00 am");
  });

  it("tells a used-up quota from sending too fast", () => {
    expect(limitReached(429, '{"name":"daily_quota_exceeded"}')).toBe("quota");
    expect(limitReached(429, '{"name":"rate_limit_exceeded"}')).toBe("speed");
    expect(limitReached(422, '{"name":"validation_error"}')).toBeNull();
  });
});

it("shows every email as Pending, Sent or Failed, with a reason for each failure", () => {
  const statuses = ["queued", "sent", "failed", "bounced", "complained", "suppressed"];
  expect(statuses.map(deliveryStatusLabel)).toEqual(["Pending", "Sent", "Failed", "Failed", "Failed", "Failed"]);
  expect(statuses.map((delivery_status) => deliveryProblem({ delivery_status, error_message: null }) !== null))
    .toEqual([false, false, true, true, true, true]);
});
