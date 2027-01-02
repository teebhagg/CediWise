import type { createAdminClient } from "@/lib/supabase/admin";
import { deliveryStatusLabel } from "@/lib/emails/labels";
import { compareVersions } from "@/lib/utils/user-filters";
import { SUPPORT_CASE_REASON_LABELS } from "@/lib/support-cases/constants";

export type TimelineItem = {
  key: string;
  kind: "Email" | "Customer email" | "Push" | "SMS" | "App version" | "Feedback" | "Website report" | "Support case";
  title: string;
  detail: string;
  at: string;
  href?: string;
};

type PushCampaign = { id: string; title: string; body: string; status: string; created_at: string };

// A group send has one status for everyone in it, so "partly sent" may not mean this customer missed it.
const PUSH_STATUS_LABELS: Record<string, string> = {
  queued: "Queued",
  sending: "Sending",
  sent: "Sent",
  partial: "Partly sent",
  failed: "Failed",
  unknown: "Result unknown",
};

const TIMELINE_LIMIT = 50;
// One more than is shown, so a single long source is enough to say there is more.
const PER_SOURCE_LIMIT = TIMELINE_LIMIT + 1;

type Campaign<T> = T | T[] | null;
const one = <T,>(value: Campaign<T>): T | null => (Array.isArray(value) ? value[0] ?? null : value);

/** `_`, `%` and `\` match literally, so one address cannot match another. */
const exactIgnoringCase = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

/**
 * Everything exchanged with one customer, newest first. Pass an email only when
 * it is a real address: feedback and website reports are matched by it.
 * The caller must verify the administrator before creating the admin client.
 */
export async function listCustomerTimeline(
  admin: ReturnType<typeof createAdminClient>,
  { userId, email }: { userId: string; email: string | null },
): Promise<{ items: TimelineItem[]; hasMore: boolean }> {
  const emailColumns = "id,delivery_status,created_at,campaign_id,email_campaigns(subject)";
  const newest = { ascending: false } as const;
  const none = Promise.resolve({ data: [], error: null });
  const [emailsById, emailsByAddress, sms, cases, received, pushes, groupPushes, updatePushes, versionChanges, pushReads, feedback, reports] = await Promise.all([
    admin.from("email_recipients").select(emailColumns).eq("user_id", userId)
      .order("created_at", newest).limit(PER_SOURCE_LIMIT),
    email
      ? admin.from("email_recipients").select(emailColumns).eq("email", email.toLowerCase())
        .order("created_at", newest).limit(PER_SOURCE_LIMIT)
      : none,
    admin.from("sms_recipients").select("id,delivery_status,created_at,sms_campaigns(message)").eq("user_id", userId)
      .order("created_at", newest).limit(PER_SOURCE_LIMIT),
    admin.from("support_cases").select("id,status,reason_code,created_at").eq("user_id", userId)
      .order("created_at", newest).limit(PER_SOURCE_LIMIT),
    admin.from("support_inbound_emails").select("id,case_id,subject,body_text,received_at,support_cases!inner(user_id)")
      .eq("support_cases.user_id", userId).order("received_at", newest).limit(PER_SOURCE_LIMIT),
    // Announcements to everyone are left out: they are not about this customer.
    admin.from("announcement_campaigns").select("id,title,body,status,created_at").eq("target_user_id", userId)
      .order("created_at", newest).limit(PER_SOURCE_LIMIT),
    admin.from("announcement_campaign_recipients").select("announcement_campaigns!inner(id,title,body,status,created_at)")
      .eq("user_id", userId).eq("is_eligible_for_inbox", true).neq("announcement_campaigns.status", "draft")
      .order("created_at", newest).limit(PER_SOURCE_LIMIT),
    // Update reminders go to devices, not to the in-app inbox, so they have no recipient row.
    // Read from campaigns, so someone with several phones gets one row for each reminder.
    admin.from("announcement_campaigns")
      .select("id,title,body,status,created_at,announcement_deliveries!inner(push_devices!inner(user_id))")
      .eq("announcement_deliveries.push_devices.user_id", userId).eq("audience_type", "outdated_devices").neq("status", "draft")
      .order("created_at", newest).limit(PER_SOURCE_LIMIT),
    admin.from("app_version_changes").select("id,platform,from_version,to_version,changed_at").eq("user_id", userId)
      .order("changed_at", newest).limit(PER_SOURCE_LIMIT),
    admin.from("user_announcement_reads").select("campaign_id").eq("user_id", userId)
      .order("read_at", newest).limit(500),
    email
      ? admin.from("feedback").select("id,rating,feedback_text,created_at").ilike("email", exactIgnoringCase(email))
        .order("created_at", newest).limit(PER_SOURCE_LIMIT)
      : none,
    email
      ? admin.from("website_reports").select("id,status,message,created_at").eq("reporter_email", email.toLowerCase())
        .order("created_at", newest).limit(PER_SOURCE_LIMIT)
      : none,
  ]);
  for (const result of [emailsById, emailsByAddress, sms, cases, received, pushes, groupPushes, updatePushes, versionChanges, pushReads, feedback, reports]) {
    if (result.error) throw new Error(result.error.message);
  }

  const items = new Map<string, TimelineItem>();
  const add = (item: TimelineItem) => items.set(item.key, item);
  for (const row of [...(emailsById.data ?? []), ...(emailsByAddress.data ?? [])]) {
    add({
      key: `email:${row.id}`,
      kind: "Email",
      title: one(row.email_campaigns as Campaign<{ subject: string }>)?.subject ?? "Email",
      detail: deliveryStatusLabel(row.delivery_status),
      at: row.created_at,
      href: `/emails/${row.campaign_id}`,
    });
  }
  for (const row of sms.data ?? []) {
    add({
      key: `sms:${row.id}`,
      kind: "SMS",
      title: one(row.sms_campaigns as Campaign<{ message: string }>)?.message ?? "SMS",
      detail: deliveryStatusLabel(row.delivery_status),
      at: row.created_at,
    });
  }
  for (const row of cases.data ?? []) {
    add({
      key: `case:${row.id}`,
      kind: "Support case",
      title: SUPPORT_CASE_REASON_LABELS[row.reason_code as keyof typeof SUPPORT_CASE_REASON_LABELS] ?? "Support case",
      detail: String(row.status).replaceAll("_", " "),
      at: row.created_at,
      href: `/support-cases/${row.id}`,
    });
  }
  for (const row of received.data ?? []) {
    add({
      key: `received:${row.id}`,
      kind: "Customer email",
      title: row.subject,
      detail: String(row.body_text).slice(0, 140),
      at: row.received_at,
      href: `/support-cases/${row.case_id}`,
    });
  }
  const read = new Set((pushReads.data ?? []).map((row) => row.campaign_id));
  const groupCampaigns = (groupPushes.data ?? [])
    .flatMap((row) => one(row.announcement_campaigns as Campaign<PushCampaign>) ?? []);
  for (const row of [...((pushes.data ?? []) as PushCampaign[]), ...groupCampaigns, ...((updatePushes.data ?? []) as PushCampaign[])]) {
    add({
      key: `push:${row.id}`,
      kind: "Push",
      title: row.title,
      detail: `${read.has(row.id) ? "Read in the app" : PUSH_STATUS_LABELS[row.status] ?? row.status}: ${row.body.slice(0, 140)}`,
      at: row.created_at,
      href: `/announcements/${row.id}`,
    });
  }
  for (const row of versionChanges.data ?? []) {
    const upgraded = compareVersions(row.to_version, row.from_version) > 0;
    add({
      key: `version:${row.id}`,
      kind: "App version",
      title: `${upgraded ? "Updated" : "Went back"} from ${row.from_version} to ${row.to_version}`,
      detail: row.platform === "ios" ? "iOS" : "Android",
      at: row.changed_at,
    });
  }
  for (const row of feedback.data ?? []) {
    add({ key: `feedback:${row.id}`, kind: "Feedback", title: row.feedback_text, detail: `Rated ${row.rating}/5`, at: row.created_at });
  }
  for (const row of reports.data ?? []) {
    add({ key: `report:${row.id}`, kind: "Website report", title: row.message, detail: String(row.status).replaceAll("_", " "), at: row.created_at });
  }

  const sorted = [...items.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return { items: sorted.slice(0, TIMELINE_LIMIT), hasMore: sorted.length > TIMELINE_LIMIT };
}
