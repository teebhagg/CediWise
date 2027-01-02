import { createFakeAdmin } from "@/lib/test-utils/fake-admin";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createAdminClient, createClient, isAdmin, requireAdminActionUser } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  createClient: vi.fn(),
  isAdmin: vi.fn(),
  requireAdminActionUser: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("@/lib/auth", () => ({ isAdmin }));
vi.mock("@/lib/admin-action-auth", () => ({ requireAdminActionUser }));
vi.mock("@/lib/data/auth-users", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/data/auth-users")>()),
  getCachedAuthUsers: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: (fn: unknown) => fn }));

import {
  fetchCompletionsByDay,
  fetchCompletionsByModule,
  fetchCompletionsWeekOverWeek,
  fetchDashboardKpis,
  fetchProfileBreakdown,
  fetchRecentUsers,
  fetchRegistrationsByDay,
  fetchUserMetrics,
} from "./dashboard";
import { fetchDashboardAlerts } from "./dashboard-alerts";
import { listFeedback } from "./feedback";
import {
  createLesson,
  deleteLesson,
  getLesson,
  listLessons,
  updateLesson,
  updateLessonContent,
} from "./lessons";
import { listFeedback as listLessonFeedback, resolveFeedback } from "./lesson-feedback";
import {
  fetchSubscriptionActivityByDay,
  fetchSubscriptionActivityLog,
  fetchSubscriptionMetrics,
  fetchTierDistribution,
} from "./subscriptions";
import { listProgress } from "./progress";
import { listMatchingUserContacts, listUsersWithProfiles, updateProfile } from "./users";
import { findCustomers } from "./customers";
import { listInboundEmails, setInboundEmailsRead } from "./inbox";
import {
  addSupportCaseNote,
  createSupportCase,
  getSupportCaseDetail,
  listSupportCaseAssignees,
  listSupportCaseEvents,
  listSupportCases,
  listSupportQueue,
  takeSupportCase,
  updateSupportCase,
} from "./support-cases";
import {
  buildNewsletterRecipients,
  buildRecipientFromFeedback,
  buildRecipientsFromUserIds as buildEmailRecipients,
  getEmailCampaignDetail,
  listCampaignContacts,
  listEmailCampaigns,
  listEmailRecipients,
  queueEmailCampaign,
  resumeEmailCampaign,
  stopEmailCampaign,
} from "./emails";
import {
  buildRecipientsFromUserIds as buildSmsRecipients,
  listSmsCampaigns,
  queueSmsCampaign,
  resumeSmsCampaign,
} from "./sms";

const deniedActions: Array<[string, () => Promise<unknown>]> = [
  ["dashboard KPIs", () => fetchDashboardKpis()],
  ["week over week completions", () => fetchCompletionsWeekOverWeek()],
  ["daily completions", () => fetchCompletionsByDay()],
  ["module completions", () => fetchCompletionsByModule()],
  ["user metrics", () => fetchUserMetrics()],
  ["registrations", () => fetchRegistrationsByDay()],
  ["profile breakdown", () => fetchProfileBreakdown()],
  ["recent users", () => fetchRecentUsers()],
  ["dashboard alerts", () => fetchDashboardAlerts()],
  ["users list", () => listUsersWithProfiles()],
  ["matching user contacts", () => listMatchingUserContacts({ tier: "free" })],
  ["support case detail", () => getSupportCaseDetail("00000000-0000-0000-0000-000000000333")],
  ["support case note", () => addSupportCaseNote({ noteId: "00000000-0000-0000-0000-000000000444", caseId: "00000000-0000-0000-0000-000000000333", body: "Note" })],
  ["profile update", () => updateProfile("user-1", {})],
  ["support queue", () => listSupportQueue()],
  ["take support case", () => takeSupportCase({ caseId: "00000000-0000-0000-0000-000000000333", requestKey: "00000000-0000-0000-0000-000000000444" })],
  ["customer search", () => findCustomers("ama")],
  ["support case list", () => listSupportCases()],
  ["customer inbox", () => listInboundEmails()],
  ["customer inbox mark read", () => setInboundEmailsRead(["00000000-0000-0000-0000-000000000555"])],
  ["support case assignees", () => listSupportCaseAssignees()],
  ["support case history", () => listSupportCaseEvents("00000000-0000-0000-0000-000000000333")],
  ["support case create", () => createSupportCase({ creationKey: "00000000-0000-0000-0000-000000000444", userId: "00000000-0000-0000-0000-000000000111", priority: "normal", reasonCode: "other" })],
  ["support case update", () => updateSupportCase({ caseId: "00000000-0000-0000-0000-000000000333", changes: { status: "closed" }, reasonCode: "other" })],
  ["subscription metrics", () => fetchSubscriptionMetrics()],
  ["tier distribution", () => fetchTierDistribution()],
  ["subscription activity", () => fetchSubscriptionActivityLog()],
  ["subscription activity chart", () => fetchSubscriptionActivityByDay()],
  ["app feedback", () => listFeedback({})],
  ["lesson feedback list", () => listLessonFeedback()],
  ["lesson feedback resolution", () => resolveFeedback("feedback-1")],
  ["lesson list", () => listLessons()],
  ["lesson read", () => getLesson("lesson-1")],
  ["lesson create", () => createLesson({} as Parameters<typeof createLesson>[0])],
  ["lesson update", () => updateLesson("lesson-1", {})],
  ["lesson content update", () => updateLessonContent("lesson-1", null)],
  ["lesson delete", () => deleteLesson("lesson-1")],
  ["learning progress", () => listProgress()],
];

const EXISTING_ID = "00000000-0000-4000-8000-0000000000c1";
const MISSING_ID = "00000000-0000-4000-8000-0000000000ff";

const communicationActions: Array<[string, () => Promise<unknown>]> = [
  ["email recipients by user", () => buildEmailRecipients(["user-1"])],
  ["email recipient from feedback", () => buildRecipientFromFeedback("feedback-1")],
  ["newsletter recipients", () => buildNewsletterRecipients()],
  ["email campaign queue", () => queueEmailCampaign({
    templateKey: "general_update",
    subject: "Synthetic test",
    messageBodyHtml: "<p>Synthetic test message</p>",
    audienceType: "single",
    recipients: [{ email: "recipient@example.test" }],
    source: "emails_section",
  })],
  ["email campaigns", () => listEmailCampaigns(1, 10)],
  ["email recipients", () => listEmailRecipients("campaign-1", 1, 10)],
  ["email campaign detail", () => getEmailCampaignDetail(MISSING_ID)],
  ["email campaign contacts", () => listCampaignContacts(EXISTING_ID)],
  ["email campaign resume", () => resumeEmailCampaign(EXISTING_ID)],
  ["email campaign stop", () => stopEmailCampaign(EXISTING_ID)],
  ["SMS campaign resume", () => resumeSmsCampaign(EXISTING_ID)],
  ["SMS recipients", () => buildSmsRecipients(["user-1"])],
  ["SMS campaign queue", () => queueSmsCampaign({
    templateKey: "general_update",
    message: "Synthetic test message",
    audienceType: "single",
    recipients: [{ phone: "+233201234567" }],
    source: "sms_section",
  })],
  ["SMS campaigns", () => listSmsCampaigns(1, 10)],
];

const deniedCommunicationIdentities = [
  ["anonymous", null],
  ["ordinary user", { id: "user-1", email: "user@example.test" }],
  ["non-admin staff", { id: "staff-1", email: "staff@example.test" }],
] as const;

const adminCommunicationResults: Record<string, unknown> = {
  "email recipients by user": {
    recipients: [{ userId: "user-1", email: "feedback@example.test", name: "Test User" }],
    skipped: [],
  },
  "email recipient from feedback": {
    userId: "user-1",
    email: "feedback@example.test",
    name: "Test User",
  },
  "newsletter recipients": [
    { newsletterSubscriberId: "newsletter-1", email: "newsletter@example.test" },
  ],
  "email campaign queue": { campaignId: expect.any(String), queued: 1, sent: 0, failed: 0, remaining: 0, skipped: 0, pausedUntil: null },
  "email campaign detail": null,
  "email campaign contacts": [],
  "email campaign resume": { attempted: 0, sent: 0, failed: 0, remaining: 0, skipped: 0, undelivered: 0, pausedUntil: null },
  "email campaign stop": { stopped: 0 },
  "SMS campaign resume": { successCount: 0, failureCount: 0, remaining: 0 },
  "email campaigns": { data: [expect.objectContaining({ id: EXISTING_ID })], total: 1 },
  "email recipients": { data: [], total: 0 },
  "SMS recipients": {
    recipients: [{ userId: "user-1", phone: "+233201234567", name: "Test User" }],
    skipped: [],
  },
  "SMS campaign queue": {
    campaignId: expect.any(String),
    queued: 1,
    successCount: 1,
    failureCount: 0,
    remaining: 0,
  },
  "SMS campaigns": { data: [expect.objectContaining({ id: EXISTING_ID })], total: 1 },
};

function makeSuccessfulAdminClient() {
  const existing = () => [{ id: EXISTING_ID, status: "sent", message: "Hi", audience_type: "single" }];
  const fake = createFakeAdmin({ email_campaigns: existing(), sms_campaigns: existing() });

  return {
    auth: {
      admin: {
        listUsers: vi.fn().mockResolvedValue({
          data: {
            users: [{
              id: "user-1",
              email: "feedback@example.test",
              phone: "+233201234567",
              user_metadata: { full_name: "Test User" },
            }],
          },
          error: null,
        }),
      },
    },
    rpc: fake.rpc,
    from: vi.fn((table: string) => {
      if (/^(email|sms)_(campaigns|recipients)$/.test(table)) return fake.from(table);
      if (table === "feedback") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: "feedback-1", email: "feedback@example.test" },
                error: null,
              }),
            })),
          })),
        };
      }
      if (table === "newsletter_subscribers") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              order: vi.fn().mockResolvedValue({
                data: [{ id: "newsletter-1", email: "newsletter@example.test" }],
                error: null,
              }),
            })),
          })),
        };
      }
      throw new Error(`Unexpected admin table: ${table}`);
    }),
  };
}

describe("privileged admin server action boundaries", () => {
  let providerFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    requireAdminActionUser.mockRejectedValue(new Error("Unauthorized"));
    createClient.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "staff-1", email: "staff@example.com" } } }) },
    });
    isAdmin.mockResolvedValue(false);
    providerFetch = vi.fn();
    vi.stubGlobal("fetch", providerFetch);
    vi.stubEnv("AGOO_SMS_API_KEY", "synthetic-test-key");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://supabase.example.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic-service-role-key");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each(deniedActions)("denies non-admin access to %s before privileged reads or writes", async (_name, action) => {
    await expect(action()).rejects.toThrow("Unauthorized");
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it.each(deniedCommunicationIdentities)(
    "denies all email and SMS actions for %s before campaign or recipient access",
    async (identity, user) => {
      createClient.mockResolvedValue({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user } }) },
      });
      isAdmin.mockResolvedValue(false);

      for (const [name, action] of communicationActions) {
        await expect(action(), name).rejects.toThrow("Unauthorized");
      }

      if (user === null) {
        expect(isAdmin).not.toHaveBeenCalled();
      } else {
        expect(isAdmin).toHaveBeenCalledTimes(communicationActions.length);
        communicationActions.forEach((_, index) => {
          expect(isAdmin).toHaveBeenNthCalledWith(index + 1, user.id, user.email);
        });
      }
      expect(createAdminClient).not.toHaveBeenCalled();
      expect(providerFetch).not.toHaveBeenCalled();
    },
  );

  it.each(communicationActions)(
    "preserves the successful admin result for %s",
    async (name, action) => {
      const admin = makeSuccessfulAdminClient();
      createClient.mockResolvedValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: "admin-1", email: "admin@example.test" } },
          }),
        },
      });
      isAdmin.mockResolvedValue(true);
      createAdminClient.mockReturnValue(admin);
      providerFetch.mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue({
          success: true,
          data: { messageId: "provider-message-1" },
        }),
      });

      await expect(action()).resolves.toEqual(adminCommunicationResults[name]);
      expect(isAdmin).toHaveBeenCalledTimes(1);
      expect(isAdmin).toHaveBeenCalledWith("admin-1", "admin@example.test");
      expect(createAdminClient).toHaveBeenCalledTimes(1);
      if (name === "email campaign queue" || name === "SMS campaign queue") {
        expect(providerFetch).toHaveBeenCalledTimes(1);
      } else {
        expect(providerFetch).not.toHaveBeenCalled();
      }
    },
  );
});
