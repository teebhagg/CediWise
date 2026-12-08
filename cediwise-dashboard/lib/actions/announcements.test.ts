import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

const { createAdminClient, createClient, isAdmin } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  createClient: vi.fn(),
  isAdmin: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ isAdmin }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import {
  confirmAnnouncementCampaign,
  resumeAnnouncementCampaign,
  listAnnouncementCampaigns,
  previewAnnouncementCampaign,
  searchAnnouncementUsers,
  getAnnouncementDeliveryReport,
  deleteAnnouncementCampaign,
  sendAnnouncementToUser,
  getAnnouncementPreviewAudience,
} from "./announcements";

describe("announcement campaign actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "user-1", email: "person@example.com" } },
        }),
      },
    });
    isAdmin.mockResolvedValue(false);
  });

  it("checks admin identity before the service-role campaign read", async () => {
    await expect(listAnnouncementCampaigns()).rejects.toThrow("Unauthorized");

    expect(isAdmin).toHaveBeenCalledWith("user-1", "person@example.com");
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it.each([
    ["user search", () => searchAnnouncementUsers("ama")],
    [
      "campaign preview",
      () =>
        previewAnnouncementCampaign({
          title: "Update",
          body: "Hello",
          deepLink: null,
          audience: { type: "all" },
          idempotencyKey: "33333333-3333-4333-8333-333333333333",
        }),
    ],
    ["campaign confirmation", () => confirmAnnouncementCampaign("33333333-3333-4333-8333-333333333333")],
    ["pending delivery resume", () => resumeAnnouncementCampaign("33333333-3333-4333-8333-333333333333")],
    ["delivery report", () => getAnnouncementDeliveryReport("33333333-3333-4333-8333-333333333333")],
    ["preview audience details", () => getAnnouncementPreviewAudience("33333333-3333-4333-8333-333333333333")],
  ])("checks admin identity before service-role access for %s", async (_label, action) => {
    await expect(action()).rejects.toThrow("Unauthorized");
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("denies campaign deletion before service-role access", async () => {
    await expect(deleteAnnouncementCampaign("33333333-3333-4333-8333-333333333333"))
      .resolves.toEqual({ ok: false, error: "Unauthorized" });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("uses an atomic status filter to prevent deleting queued or sending campaigns", async () => {
    isAdmin.mockResolvedValue(true);
    const query = {
      eq: vi.fn(() => query),
      in: vi.fn(() => query),
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ error: null, count: 0 }).then(resolve),
    };
    createAdminClient.mockReturnValue({
      from: vi.fn(() => ({ delete: vi.fn(() => query) })),
    });

    const result = await deleteAnnouncementCampaign("33333333-3333-4333-8333-333333333333");

    expect(query.in).toHaveBeenCalledWith("status", ["draft", "sent", "partial", "failed", "unknown"]);
    expect(result).toEqual({
      ok: false,
      error: "Campaign not found, already deleted, or currently queued/sending",
    });
  });

  it("denies single-user push before service-role access", async () => {
    await expect(sendAnnouncementToUser({
      targetUserId: "33333333-3333-4333-8333-333333333333",
      title: "Update",
      body: "Hello",
      idempotencyKey: "44444444-4444-4444-8444-444444444444",
    })).resolves.toMatchObject({ status: "failed", error: "Unauthorized" });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("recovers an identical single-user retry from its idempotency key without inserting or dispatching again", async () => {
    isAdmin.mockResolvedValue(true);
    const targetUserId = "33333333-3333-4333-8333-333333333333";
    const idempotencyKey = "44444444-4444-4444-8444-444444444444";
    const requestHash = createHash("sha256")
      .update(JSON.stringify({
        kind: "single_user_send",
        title: "Update",
        body: "Hello",
        deepLink: null,
        targetUserId,
      }))
      .digest("hex");
    const maybeSingle = vi.fn().mockResolvedValue({
      data: {
        id: "55555555-5555-4555-8555-555555555555",
        request_hash: requestHash,
        status: "sent",
        attempted_count: 1,
        success_count: 1,
        failure_count: 0,
        skipped_count: 0,
        unknown_count: 0,
        error_message: null,
      },
      error: null,
    });
    const campaignBuilder = { eq: vi.fn(() => campaignBuilder), maybeSingle };
    const keyBuilder = {
      eq: vi.fn(() => keyBuilder),
      maybeSingle: vi.fn().mockResolvedValue({
        data: {
          campaign_id: "55555555-5555-4555-8555-555555555555",
          request_hash: requestHash,
        },
        error: null,
      }),
    };
    const insert = vi.fn();
    createAdminClient.mockReturnValue({
      from: vi.fn((table: string) => table === "announcement_campaign_idempotency"
        ? { select: vi.fn(() => keyBuilder) }
        : { select: vi.fn(() => campaignBuilder), insert }),
    });
    const input = { targetUserId, title: "Update", body: "Hello", idempotencyKey };

    const first = await sendAnnouncementToUser(input);
    const retry = await sendAnnouncementToUser(input);

    expect(first).toMatchObject({ campaignId: "55555555-5555-4555-8555-555555555555", status: "sent", accepted: 1 });
    expect(retry).toEqual(first);
    expect(keyBuilder.maybeSingle).toHaveBeenCalledTimes(2);
    expect(maybeSingle).toHaveBeenCalledTimes(2);
    expect(insert).not.toHaveBeenCalled();
  });

  it("does not resend when a saved single-user request points to a deleted campaign", async () => {
    isAdmin.mockResolvedValue(true);
    const targetUserId = "33333333-3333-4333-8333-333333333333";
    const idempotencyKey = "44444444-4444-4444-8444-444444444444";
    const requestHash = createHash("sha256")
      .update(JSON.stringify({
        kind: "single_user_send",
        title: "Update",
        body: "Hello",
        deepLink: null,
        targetUserId,
      }))
      .digest("hex");
    const keyBuilder = {
      eq: vi.fn(() => keyBuilder),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { campaign_id: null, request_hash: requestHash },
        error: null,
      }),
    };
    const from = vi.fn((table: string) => {
      if (table === "announcement_campaign_idempotency") {
        return { select: vi.fn(() => keyBuilder) };
      }
      throw new Error(`Unexpected table ${table}`);
    });
    createAdminClient.mockReturnValue({ from });

    const result = await sendAnnouncementToUser({
      targetUserId,
      title: "Update",
      body: "Hello",
      idempotencyKey,
    });

    expect(result).toMatchObject({
      status: "failed",
      error: expect.stringMatching(/campaign was deleted.*retry was not sent/i),
    });
    expect(from).toHaveBeenCalledTimes(1);
    expect(keyBuilder.maybeSingle).toHaveBeenCalledTimes(1);
  });
});
