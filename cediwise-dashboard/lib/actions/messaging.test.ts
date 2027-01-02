import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeAdmin } from "@/lib/test-utils/fake-admin";

const { createAdminClient } = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("@/lib/auth", () => ({ isAdmin: async () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "admin-1" } } }) } }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { listCampaignContacts, queueEmailCampaign, resumeEmailCampaign, stopEmailCampaign } from "./emails";
import { queueSmsCampaign, resumeSmsCampaign } from "./sms";

const CAMPAIGN = "00000000-0000-4000-8000-0000000000c1";
const CASE = "00000000-0000-4000-8000-0000000000a1";
const REPORT = "00000000-0000-4000-8000-0000000000b1";
const USER = "00000000-0000-4000-8000-0000000000d1";
const message = {
  templateKey: "support_response" as const,
  subject: "Hello",
  messageBodyHtml: "<p>Hello there</p>",
  audienceType: "single" as const,
  recipients: [],
};
const fetchMock = vi.fn();

function reply(body: Record<string, unknown>) {
  return { ok: true, json: async () => body, text: async () => "" };
}

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue(reply({ failed: 0, remaining: 0 }));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://supabase.example.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic");
  vi.stubEnv("AGOO_SMS_API_KEY", "synthetic");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("email campaigns", () => {
  it("keeps the subscriber ID that newsletter unsubscribe links depend on", async () => {
    const admin = createFakeAdmin({ newsletter_subscribers: [{ id: "sub-1", email: "reader@example.test", status: "active" }] });
    createAdminClient.mockReturnValue(admin);
    await queueEmailCampaign({ ...message, audienceType: "newsletter", source: "emails_section" });
    expect(admin.tables.email_recipients).toMatchObject([{ email: "reader@example.test", newsletter_subscriber_id: "sub-1" }]);
  });

  it("never emails the placeholder address of a phone account", async () => {
    createAdminClient.mockReturnValue(createFakeAdmin());
    await expect(queueEmailCampaign({
      ...message, source: "users_tab", recipients: [{ email: "233200000000@cediwise.phone" }],
    })).rejects.toThrow("At least one valid recipient");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  function caseAdmin(status: string, email = "customer@example.test") {
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    const admin = createFakeAdmin(
      { support_cases: [{ id: CASE, user_id: USER, feedback_id: null, website_report_id: null, status, reason_code: "billing_question" }] },
      { rpc, auth: { admin: { getUserById: async () => ({ data: { user: { id: USER, email, user_metadata: { name: "Ama" } } }, error: null }) } } },
    );
    createAdminClient.mockReturnValue(admin);
    return { admin, rpc };
  }

  it("sends a case reply to the case's customer, not a browser-supplied address", async () => {
    const { admin, rpc } = caseAdmin("open");
    const result = await queueEmailCampaign({
      ...message, source: "support_case", supportCaseId: CASE, recipients: [{ email: "someone-else@example.test" }],
    });
    expect(admin.tables.email_recipients).toMatchObject([{ email: "customer@example.test", recipient_name: "Ama", user_id: USER }]);
    expect(admin.tables.email_campaigns).toMatchObject([{ source_support_case_id: CASE }]);
    expect(rpc).toHaveBeenCalledWith("admin_mark_support_case_waiting", {
      p_case_id: CASE, p_actor_user_id: "admin-1", p_request_key: result.campaignId,
    });
    expect(result.caseMovedToWaiting).toBe(true);
  });

  it("leaves the case status alone when the email failed", async () => {
    const { rpc } = caseAdmin("open");
    fetchMock.mockResolvedValue(reply({ failed: 1, remaining: 0 }));
    await queueEmailCampaign({ ...message, source: "support_case", supportCaseId: CASE });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does not claim a case moved when the database left it closed", async () => {
    const { rpc } = caseAdmin("closed");
    rpc.mockResolvedValue({ data: false, error: null });
    await expect(queueEmailCampaign({ ...message, source: "support_case", supportCaseId: CASE })).resolves.toMatchObject({ caseMovedToWaiting: false });
  });

  it("returns the campaign when the first dispatch fails after an email was accepted", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const admin = createFakeAdmin();
    createAdminClient.mockReturnValue(admin);
    fetchMock.mockImplementationOnce(async () => {
      admin.tables.email_recipients[0].delivery_status = "sent";
      return { ok: false, text: async () => "count failed" };
    });
    const result = await queueEmailCampaign({
      ...message, audienceType: "selected_users", source: "users_tab",
      recipients: [{ email: "a@example.test" }, { email: "b@example.test" }],
    });
    expect(result).toMatchObject({ campaignId: admin.tables.email_campaigns[0].id, queued: 2, stopped: true });
    expect(admin.tables.email_campaigns).toMatchObject([{ status: "queued", error_message: "count failed", resume_at: expect.any(String) }]);

    await resumeEmailCampaign(result.campaignId);
    expect(admin.tables.email_campaigns).toHaveLength(1);
    expect(admin.tables.email_recipients.map((row) => row.delivery_status)).toEqual(["sent", "queued"]);
  });

  it("schedules an automatic retry when the sender cannot be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const admin = createFakeAdmin();
    createAdminClient.mockReturnValue(admin);
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    const before = Date.now();
    const result = await queueEmailCampaign({
      ...message, audienceType: "selected_users", source: "users_tab", recipients: [{ email: "a@example.test" }],
    });
    expect(result).toMatchObject({ stopped: true });
    const [campaign] = admin.tables.email_campaigns;
    expect(campaign.status).toBe("queued");
    expect(Date.parse(String(campaign.resume_at))).toBeGreaterThanOrEqual(before + 10 * 60_000);
    expect(admin.tables.email_recipients).toMatchObject([{ delivery_status: "queued" }]);
  });

  it("refuses a case reply to a customer who only has a phone account", async () => {
    const { admin } = caseAdmin("open", "233200000000@cediwise.phone");
    await expect(queueEmailCampaign({ ...message, source: "support_case", supportCaseId: CASE })).rejects.toThrow("no email address");
    expect(admin.tables.email_campaigns ?? []).toEqual([]);
  });

  it("threads a case reply under the customer's last email", async () => {
    const { admin } = caseAdmin("open");
    admin.tables.support_inbound_emails = [{ case_id: CASE, is_automatic: false, message_id: "<question@example.test>" }];
    await queueEmailCampaign({ ...message, source: "support_case", supportCaseId: CASE });
    expect(admin.tables.email_campaigns).toMatchObject([{ in_reply_to_message_id: "<question@example.test>" }]);
  });

  it("answers someone without an account at the address they wrote from", async () => {
    const { admin } = caseAdmin("open");
    Object.assign(admin.tables.support_cases[0], { user_id: null, contact_email: "writer@example.test", contact_name: "Esi" });
    await queueEmailCampaign({ ...message, source: "support_case", supportCaseId: CASE });
    expect(admin.tables.email_recipients).toMatchObject([{ email: "writer@example.test", recipient_name: "Esi", user_id: null }]);
  });

  it("refuses a case reply to an address that bounced", async () => {
    const { admin } = caseAdmin("open");
    admin.tables.email_suppressions = [{ email: "customer@example.test", reason: "bounce" }];
    await expect(queueEmailCampaign({ ...message, source: "support_case", supportCaseId: CASE })).rejects.toThrow("bounce");
    expect(admin.tables.email_campaigns ?? []).toEqual([]);
  });

  it("adds a website report reply to the report's case", async () => {
    const admin = createFakeAdmin({
      website_reports: [{ id: REPORT, reporter_name: "Kofi", reporter_email: "kofi@example.test" }],
      support_cases: [{ id: CASE, website_report_id: REPORT, status: "waiting", reason_code: "other" }],
    }, { rpc: vi.fn().mockResolvedValue({ data: true, error: null }) });
    createAdminClient.mockReturnValue(admin);
    await queueEmailCampaign({ ...message, source: "website_report", websiteReportId: REPORT });
    expect(admin.tables.email_recipients).toMatchObject([{ email: "kofi@example.test" }]);
    expect(admin.tables.email_campaigns).toMatchObject([{ source_support_case_id: CASE }]);
  });

  it.each([
    ["moves the case to waiting once a retried reply is sent", 0, 1],
    ["leaves the case alone when the retry fails again", 1, 0],
  ])("%s", async (_label, failed, updates) => {
    const { admin, rpc } = caseAdmin("open");
    admin.tables.email_campaigns = [{ id: CAMPAIGN, status: "failed", source_support_case_id: CASE }];
    admin.tables.email_recipients = [{ id: "r1", campaign_id: CAMPAIGN, delivery_status: "failed", error_code: "http_500" }];
    fetchMock.mockResolvedValue(reply({ failed, remaining: 0 }));
    await resumeEmailCampaign(CAMPAIGN, true);
    expect(rpc).toHaveBeenCalledTimes(updates);
    if (updates) {
      expect(rpc).toHaveBeenCalledWith("admin_mark_support_case_waiting", {
        p_case_id: CASE, p_actor_user_id: "admin-1", p_request_key: CAMPAIGN,
      });
    }
  });

  it("retries failures only, and skips old sends whose outcome is unknown", async () => {
    const old = "2026-01-01T00:00:00.000Z";
    const recipient = (id: string, delivery_status: string, error_code: string | null) =>
      ({ id, campaign_id: CAMPAIGN, delivery_status, error_code, created_at: old });
    const admin = createFakeAdmin({
      email_campaigns: [{ id: CAMPAIGN, status: "partial_failed" }],
      email_recipients: [
        recipient("sent", "sent", null),
        recipient("rejected", "failed", "http_500"),
        recipient("unknown", "failed", "outcome_unknown"),
        recipient("accepted-then-failed", "failed", "provider_failed"),
        recipient("unsubscribed", "suppressed", "newsletter_unsubscribed"),
      ],
    });
    createAdminClient.mockReturnValue(admin);
    await expect(resumeEmailCampaign(CAMPAIGN, true)).resolves.toMatchObject({ attempted: 1 });
    expect(admin.tables.email_recipients.filter((row) => row.delivery_status === "queued").map((row) => row.id)).toEqual(["rejected"]);
  });

  it("keeps the unknown-result marker while a retry waits in the queue", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const admin = createFakeAdmin({
      email_campaigns: [{ id: CAMPAIGN, status: "failed" }],
      email_recipients: [{ id: "r1", campaign_id: CAMPAIGN, delivery_status: "failed", error_code: "outcome_unknown", created_at: new Date().toISOString() }],
    });
    createAdminClient.mockReturnValue(admin);
    fetchMock.mockResolvedValue({ ok: false, text: async () => "offline" });
    await expect(resumeEmailCampaign(CAMPAIGN, true)).rejects.toThrow("failed to start");
    expect(admin.tables.email_recipients).toMatchObject([{ delivery_status: "queued", error_code: "outcome_unknown" }]);
  });

  it("reports everyone not reached, including failures a retry leaves out", async () => {
    createAdminClient.mockReturnValue(createFakeAdmin({
      email_campaigns: [{ id: CAMPAIGN, status: "partial_failed" }],
      email_recipients: [{ id: "r1", campaign_id: CAMPAIGN, delivery_status: "failed", error_code: "http_500" }],
    }));
    fetchMock.mockResolvedValue(reply({ failed: 0, remaining: 0, total_failed: 1 }));
    await expect(resumeEmailCampaign(CAMPAIGN, true)).resolves.toMatchObject({ failed: 0, attempted: 1, undelivered: 1 });
  });

  it("can retry failures while the rest wait for tomorrow, but not while sending", async () => {
    const admin = createFakeAdmin({
      email_campaigns: [{ id: CAMPAIGN, status: "sending", paused_for_limit: false }],
      email_recipients: [{ id: "r1", campaign_id: CAMPAIGN, delivery_status: "failed", error_code: "http_500" }],
    });
    createAdminClient.mockReturnValue(admin);
    await expect(resumeEmailCampaign(CAMPAIGN, true)).rejects.toThrow("stops sending");
    admin.tables.email_campaigns[0].paused_for_limit = true;
    fetchMock.mockResolvedValue(reply({ failed: 0, remaining: 1, paused_until: "2027-01-03T00:00:00.000Z" }));
    await expect(resumeEmailCampaign(CAMPAIGN, true)).resolves.toMatchObject({ attempted: 1, pausedUntil: "2027-01-03T00:00:00.000Z" });
    expect(admin.tables.email_recipients).toMatchObject([{ delivery_status: "queued" }]);
  });

  it("does not move a case to waiting while its reply is still pending", async () => {
    const { rpc } = caseAdmin("open");
    fetchMock.mockResolvedValue(reply({ failed: 0, remaining: 1, paused_until: "2027-01-03T00:00:00.000Z" }));
    await queueEmailCampaign({ ...message, source: "support_case", supportCaseId: CASE });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("stops only the people still pending", async () => {
    const admin = createFakeAdmin({
      email_campaigns: [{ id: CAMPAIGN, status: "sending" }],
      email_recipients: ["sent", "queued", "failed"].map((status) => ({ id: status, campaign_id: CAMPAIGN, delivery_status: status })),
    });
    createAdminClient.mockReturnValue(admin);
    await expect(stopEmailCampaign(CAMPAIGN)).resolves.toEqual({ stopped: 1 });
    expect(admin.tables.email_recipients.map((row) => row.delivery_status)).toEqual(["sent", "suppressed", "failed"]);
  });

  it("does not turn an old newsletter into a mailing list", async () => {
    createAdminClient.mockReturnValue(createFakeAdmin({ email_campaigns: [{ id: CAMPAIGN, audience_type: "newsletter" }] }));
    await expect(listCampaignContacts(CAMPAIGN)).rejects.toThrow("newsletter");
  });

  it("leaves out bounced and unsubscribed people when emailing a list again", async () => {
    createAdminClient.mockReturnValue(createFakeAdmin({
      email_campaigns: [{ id: CAMPAIGN, audience_type: "selected_users" }],
      email_recipients: ["sent", "failed", "bounced", "complained", "suppressed"]
        .map((status) => ({ campaign_id: CAMPAIGN, delivery_status: status, email: `${status}@example.test` })),
    }));
    const contacts = await listCampaignContacts(CAMPAIGN);
    expect(contacts.map((contact) => contact.email)).toEqual(["sent@example.test", "failed@example.test"]);
  });
});

describe("SMS campaigns", () => {
  it("stops at the time limit and continues without texting anyone twice", async () => {
    vi.useFakeTimers();
    const admin = createFakeAdmin();
    createAdminClient.mockReturnValue(admin);
    fetchMock.mockResolvedValue(reply({ success: true, data: { messageId: "m" } }));
    const recipients = Array.from({ length: 60 }, (_, index) => ({ phone: `+2332000000${String(index).padStart(2, "0")}` }));

    const queued = queueSmsCampaign({
      templateKey: "general_update", message: "Hi {{name}}", audienceType: "selected_users", source: "users_tab", recipients,
    });
    await vi.runAllTimersAsync();
    const first = await queued;
    expect(first.remaining).toBeGreaterThan(0);
    expect(first.successCount + first.remaining).toBe(60);

    const resumed = resumeSmsCampaign(first.campaignId);
    await vi.runAllTimersAsync();
    await expect(resumed).resolves.toEqual({ successCount: 60, failureCount: 0, remaining: 0 });
    const phones = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).to);
    expect(new Set(phones).size).toBe(60);
    expect(phones).toHaveLength(60);
  });

  it("returns the campaign when the recount fails, so continuing texts nobody twice", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const admin = createFakeAdmin();
    vi.spyOn(admin, "rpc").mockResolvedValueOnce({ data: null, error: { message: "offline" } } as never);
    createAdminClient.mockReturnValue(admin);
    fetchMock.mockResolvedValue(reply({ success: true, data: { messageId: "m" } }));
    const result = await queueSmsCampaign({
      templateKey: "general_update", message: "Hi", audienceType: "single", source: "users_tab", recipients: [{ phone: "+233200000000" }],
    });
    expect(result).toMatchObject({ campaignId: admin.tables.sms_campaigns[0].id, stopped: true });
    await expect(resumeSmsCampaign(result.campaignId)).resolves.toEqual({ successCount: 1, failureCount: 0, remaining: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("records a lost request as failed instead of leaving it to be resent", async () => {
    const admin = createFakeAdmin();
    createAdminClient.mockReturnValue(admin);
    fetchMock.mockRejectedValue(new Error("network"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(queueSmsCampaign({
      templateKey: "general_update", message: "Hi", audienceType: "single", source: "users_tab", recipients: [{ phone: "+233200000000" }],
    })).resolves.toMatchObject({ successCount: 0, failureCount: 1, remaining: 0 });
  });
});
