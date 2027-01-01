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
  checkPushReceipts,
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
    ["receipt check", () => checkPushReceipts()],
    ["delivery report", () => getAnnouncementDeliveryReport("33333333-3333-4333-8333-333333333333")],
    ["preview audience details", () => getAnnouncementPreviewAudience("33333333-3333-4333-8333-333333333333")],
  ])("checks admin identity before service-role access for %s", async (_label, action) => {
    await expect(action()).rejects.toThrow("Unauthorized");
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("loads delivery reports for canonical database UUIDs outside RFC variant bits", async () => {
    isAdmin.mockResolvedValue(true);
    const campaignId = "8256ffce-74ee-495f-c093-c462113c5f84";
    const campaign = {
      id: campaignId,
      title: "Local QA failure fixture",
      audience_type: "all",
      status: "failed",
      recipient_user_count: 1,
      eligible_device_count: 1,
      excluded_user_count: 0,
      excluded_device_count: 0,
      attempted_count: 1,
      success_count: 0,
      failure_count: 1,
      skipped_count: 0,
      unknown_count: 0,
      sent_at: null,
    };
    const campaignQuery = {
      select: vi.fn(() => campaignQuery),
      eq: vi.fn(() => campaignQuery),
      maybeSingle: vi.fn().mockResolvedValue({ data: campaign, error: null }),
    };
    const deliveryQuery = {
      select: vi.fn(() => deliveryQuery),
      eq: vi.fn(() => deliveryQuery),
      order: vi.fn(() => deliveryQuery),
      is: vi.fn(() => deliveryQuery),
      not: vi.fn(() => deliveryQuery),
      gte: vi.fn(() => deliveryQuery),
      lte: vi.fn(() => deliveryQuery),
      range: vi.fn(() => deliveryQuery),
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null, count: 0 }).then(resolve),
    };
    const pendingQuery = {
      select: vi.fn(() => pendingQuery),
      eq: vi.fn(() => pendingQuery),
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ count: 0, error: null }).then(resolve),
    };
    createAdminClient.mockReturnValue({
      from: vi.fn((table: string) => ({
        select: vi.fn(() => table === "announcement_campaigns" ? campaignQuery :
          table === "announcement_deliveries" ? deliveryQuery : pendingQuery),
      })),
    });

    const report = await getAnnouncementDeliveryReport(campaignId);

    expect(report.campaign).toEqual(campaign);
    expect(report.total).toBe(0);
    expect(campaignQuery.eq).toHaveBeenCalledWith("id", campaignId);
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

  it("creates direct single-user campaigns through the durable snapshot RPC", async () => {
    isAdmin.mockResolvedValue(true);
    const rpc = vi.fn().mockResolvedValue({
      data: [{ campaign_id: "55555555-5555-4555-8555-555555555555" }],
      error: null,
    });
    const keyBuilder = {
      eq: vi.fn(() => keyBuilder),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    };
    const queueBuilder = {
      eq: vi.fn(() => queueBuilder),
      gt: vi.fn(() => queueBuilder),
      select: vi.fn(() => queueBuilder),
      maybeSingle: vi.fn().mockResolvedValue({ data: { id: "55555555-5555-4555-8555-555555555555" }, error: null }),
    };
    const campaignRead = {
      eq: vi.fn(() => campaignRead),
      maybeSingle: vi.fn().mockResolvedValue({ data: { status: "draft", preview_expires_at: new Date(Date.now() + 60_000).toISOString() }, error: null }),
    };
    const admin = {
      rpc,
      from: vi.fn((table: string) => table === "announcement_campaign_idempotency"
        ? { select: vi.fn(() => keyBuilder) }
        : { select: vi.fn(() => campaignRead), update: vi.fn(() => queueBuilder) }),
    };
    createAdminClient.mockReturnValue(admin);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "partial", accepted: 0 }), { status: 207 })));

    const result = await sendAnnouncementToUser({
      targetUserId: "33333333-3333-4333-8333-333333333333",
      title: "Update",
      body: "Hello",
      idempotencyKey: "44444444-4444-4444-8444-444444444444",
    });

    expect(result.campaignId).toBe("55555555-5555-4555-8555-555555555555");
    expect(rpc).toHaveBeenCalledWith("create_announcement_campaign_snapshot", expect.objectContaining({
      p_audience_type: "single_user",
      p_target_user_id: "33333333-3333-4333-8333-333333333333",
      p_candidate_user_count: 1,
      p_candidate_user_ids: null,
      p_push_device_ids: null,
    }));
    vi.unstubAllGlobals();
  });

  it("recovers an RPC-created draft after its first queue CAS fails", async () => {
    isAdmin.mockResolvedValue(true);
    const campaignId = "55555555-5555-4555-8555-555555555555";
    const targetUserId = "33333333-3333-4333-8333-333333333333";
    const idempotencyKey = "44444444-4444-4444-8444-444444444444";
    const requestHash = createHash("sha256").update(JSON.stringify({
      kind: "single_user_send", title: "Update", body: "Hello", deepLink: null, targetUserId,
    })).digest("hex");
    const previousSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const previousServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.test";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
    let campaignStatus = "draft";
    let keyExists = false;
    let queueAttempts = 0;
    const keyBuilder = {
      eq: vi.fn(() => keyBuilder),
      maybeSingle: vi.fn().mockImplementation(async () => ({
        data: keyExists ? { campaign_id: campaignId, request_hash: requestHash } : null,
        error: null,
      })),
    };
    const campaignRead = {
      eq: vi.fn(() => campaignRead),
      maybeSingle: vi.fn().mockImplementation(async () => ({
        data: { id: campaignId, request_hash: requestHash, status: campaignStatus,
          preview_expires_at: new Date(Date.now() + 60_000).toISOString(), attempted_count: 0,
          success_count: 0, failure_count: 0, skipped_count: 0, unknown_count: 0, error_message: null },
        error: null,
      })),
    };
    const queueBuilder = {
      eq: vi.fn(() => queueBuilder),
      gt: vi.fn(() => queueBuilder),
      select: vi.fn(() => queueBuilder),
      maybeSingle: vi.fn().mockImplementation(async () => {
        queueAttempts += 1;
        if (queueAttempts === 1) return { data: null, error: { message: "temporary queue failure" } };
        campaignStatus = "queued";
        return { data: { id: campaignId }, error: null };
      }),
    };
    const rpc = vi.fn().mockImplementation(async () => {
      keyExists = true;
      return { data: [{ campaign_id: campaignId }], error: null };
    });
    createAdminClient.mockReturnValue({
      rpc,
      from: vi.fn((table: string) => table === "announcement_campaign_idempotency"
        ? { select: vi.fn(() => keyBuilder) }
        : { select: vi.fn(() => campaignRead), update: vi.fn(() => queueBuilder) }),
    });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "sent", accepted: 1 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const input = { targetUserId, title: "Update", body: "Hello", idempotencyKey };
    const first = await sendAnnouncementToUser(input);
    const retry = await sendAnnouncementToUser(input);

    expect(first.status).toBe("failed");
    expect(retry).toMatchObject({ campaignId, status: "sent", accepted: 1 });
    expect(campaignStatus).toBe("queued");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(queueAttempts).toBe(2);
    expect(fetchMock).toHaveBeenCalledWith("http://supabase.test/functions/v1/send-announcement", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ campaign_id: campaignId }),
    }));
    if (previousSupabaseUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previousSupabaseUrl;
    if (previousServiceRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousServiceRoleKey;
    vi.unstubAllGlobals();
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
