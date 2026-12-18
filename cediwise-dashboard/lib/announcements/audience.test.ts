import { describe, expect, it } from "vitest";
import {
  MAX_ANNOUNCEMENT_GROUP_USERS,
  filterAnnouncementCandidates,
  mergeAnnouncementUserSelection,
  normalizeAnnouncementAudience,
  normalizeAnnouncementMessage,
  resolveCompatibleAnnouncementSnapshot,
} from "./audience";
import { normalizeSubscriptionStatus, resolveSubscriptionStatus } from "@/lib/utils/user-filters";

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";

const candidate = (overrides: Record<string, unknown> = {}) => ({
  id: USER_A,
  name: "Ama Mensah",
  email: "ama@example.com",
  phone: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  lastActiveAt: "2026-10-01T00:00:00.000Z",
  profileStatus: "complete" as const,
  tier: "budget",
  subscriptionStatus: "active",
  versionStatus: "current" as const,
  devices: [
    { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", active: true, platform: "android" as const, appVersion: "1.2.0" },
  ],
  ...overrides,
});

describe("normalizeAnnouncementAudience", () => {
  it("keeps an empty manual selection invalid instead of widening it to all users", () => {
    expect(() =>
      normalizeAnnouncementAudience({ type: "selected", userIds: [] }),
    ).toThrow("Select at least one user");
  });

  it("deduplicates and sorts selected users for a stable campaign snapshot", () => {
    expect(
      normalizeAnnouncementAudience({
        type: "selected",
        userIds: [USER_B, USER_A, USER_B],
      }),
    ).toEqual({ type: "selected", userIds: [USER_A, USER_B] });
  });

  it("fails closed for unknown filters and malformed user IDs", () => {
    expect(() =>
      normalizeAnnouncementAudience({
        type: "filters",
        filters: { tier: "enterprise" },
      }),
    ).toThrow("Unsupported audience filter");

    expect(() =>
      normalizeAnnouncementAudience({ type: "selected", userIds: ["not-a-uuid"] }),
    ).toThrow("Invalid user ID");
  });

  it("enforces the reviewed group limit", () => {
    const ids = Array.from({ length: MAX_ANNOUNCEMENT_GROUP_USERS + 1 }, (_, index) =>
      `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    );

    expect(() =>
      normalizeAnnouncementAudience({ type: "selected", userIds: ids }),
    ).toThrow("Audience exceeds the 1,000 user limit");
  });
});

describe("mergeAnnouncementUserSelection", () => {
  it("preserves selections across pages until an admin explicitly removes them", () => {
    expect(mergeAnnouncementUserSelection([USER_A], [USER_B], true)).toEqual([
      USER_A,
      USER_B,
    ]);
    expect(mergeAnnouncementUserSelection([USER_A, USER_B], [USER_A], false)).toEqual([
      USER_B,
    ]);
  });
});

describe("normalizeAnnouncementMessage", () => {
  it("trims message fields and accepts only local deep links", () => {
    expect(
      normalizeAnnouncementMessage({
        title: "  Update  ",
        body: "  New feature available.  ",
        deepLink: " /notifications/inbox ",
      }),
    ).toEqual({
      title: "Update",
      body: "New feature available.",
      deepLink: "/notifications/inbox",
    });

    expect(() =>
      normalizeAnnouncementMessage({ title: "Update", body: "Hello", deepLink: "//evil.example" }),
    ).toThrow("Deep link must be a local app path");
  });
});

describe("announcement audience resolution", () => {
  it("applies existing user filters as a one-time snapshot using AND semantics", () => {
    const matches = filterAnnouncementCandidates(
      [
        candidate(),
        candidate({ id: USER_B, tier: "free" }),
        candidate({ id: "33333333-3333-4333-8333-333333333333", profileStatus: "missing" }),
      ],
      { tier: "budget", profileStatus: "complete" },
    );

    expect(matches.map((item) => item.id)).toEqual([USER_A]);
  });

  it("only snapshots active devices on or above the configured minimum client version", () => {
    const result = resolveCompatibleAnnouncementSnapshot(
      [
        candidate({
          devices: [
            { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", active: true, platform: "android", appVersion: "1.2.0" },
            { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", active: true, platform: "ios", appVersion: "1.1.9" },
            { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", active: false, platform: "android", appVersion: "1.2.1" },
          ],
        }),
        candidate({
          id: USER_B,
          devices: [{ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", active: true, platform: "ios", appVersion: null }],
        }),
      ],
      "1.2.0",
    );

    expect(result.recipientUserIds).toEqual([USER_A]);
    expect(result.deviceIds).toEqual(["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"]);
    expect(result.candidateUserCount).toBe(2);
    expect(result.recipientUserCount).toBe(1);
    expect(result.eligibleDeviceCount).toBe(1);
    expect(result.skippedDeviceCount).toBe(2);
  });

  it("rejects a filter snapshot that exceeds the reviewed group limit", () => {
    const candidates = Array.from({ length: MAX_ANNOUNCEMENT_GROUP_USERS + 1 }, (_, index) =>
      candidate({ id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}` }),
    );

    expect(() => filterAnnouncementCandidates(candidates, { tier: "budget" })).toThrow(
      "Audience exceeds the 1,000 user limit",
    );
  });
});

describe("subscription status filters", () => {
  it("maps the schema spelling cancelled to the dashboard value canceled", () => {
    expect(normalizeSubscriptionStatus("cancelled")).toBe("canceled");
    expect(filterAnnouncementCandidates(
      [candidate({ subscriptionStatus: normalizeSubscriptionStatus("cancelled") })],
      { subscriptionStatus: "canceled" },
    )).toHaveLength(1);
  });

  it("keeps accounts without a subscription row out of explicit status filters", () => {
    expect(resolveSubscriptionStatus(undefined)).toBeNull();
    expect(resolveSubscriptionStatus({ status: null })).toBe("active");
  });
});
