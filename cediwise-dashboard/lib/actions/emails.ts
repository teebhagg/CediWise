"use server";

import { isAdmin } from "@/lib/auth";
import { listAllAuthUsersWithAdmin } from "@/lib/data/auth-users";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  blockedAddressReason,
  findSupportCaseForWebsiteReport,
  latestInboundMessageId,
  markSupportCaseWaiting,
  resolveSupportCaseContact,
} from "@/lib/support-cases/contact";
import { isCediwisePhoneUser } from "@/lib/utils/users";
import { htmlToText } from "html-to-text";
import { revalidatePath } from "next/cache";
import sanitizeHtml from "sanitize-html";

export type EmailTemplateKey =
  | "general_update"
  | "support_response"
  | "feedback_followup"
  | "join_beta"
  | "app_update"
  | "customer_checkin"
  | "maintenance_notice"
  | "educational_tip";
export type EmailAudienceType = "single" | "selected_users" | "feedback_reply" | "newsletter";
export type EmailSource =
  | "users_tab"
  | "user_profile"
  | "app_feedback"
  | "emails_section"
  | "support_case"
  | "website_report";

export type EmailRecipientInput = {
  userId?: string;
  newsletterSubscriberId?: string;
  email: string;
  name?: string;
};

export type QueueEmailCampaignInput = {
  templateKey: EmailTemplateKey;
  subject: string;
  messageBodyHtml: string;
  messageBodyText?: string;
  messageBody?: string;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  audienceType: EmailAudienceType;
  recipients: Array<EmailRecipientInput>;
  source: EmailSource;
  sourceFeedbackId?: string | null;
  /** Set for source "support_case". The recipient is resolved on the server. */
  supportCaseId?: string | null;
  /** Set for source "website_report". The recipient is resolved on the server. */
  websiteReportId?: string | null;
};

export type EmailCampaignRow = {
  id: string;
  template_key: EmailTemplateKey;
  subject: string;
  message_body: string;
  message_body_html: string;
  message_body_text: string;
  cta_label: string | null;
  cta_url: string | null;
  audience_type: EmailAudienceType;
  recipient_count: number;
  success_count: number;
  failure_count: number;
  status: "queued" | "sending" | "sent" | "failed" | "partial_failed";
  source: EmailSource;
  source_feedback_id: string | null;
  error_message: string | null;
  created_at: string;
  sent_at: string | null;
  /** When sending continues by itself. */
  resume_at: string | null;
  paused_for_limit: boolean;
};

export type EmailRecipientRow = {
  id: string;
  campaign_id: string;
  user_id: string | null;
  email: string;
  recipient_name: string | null;
  delivery_status: "queued" | "sent" | "failed" | "bounced" | "complained" | "suppressed";
  provider_message_id: string | null;
  error_code: string | null;
  error_message: string | null;
  sent_at: string | null;
  created_at: string;
};

export type EmailDeliveryCounts = {
  pending: number;
  sent: number;
  /** Everyone the email did not reach, including bounces and blocked addresses. */
  failed: number;
  /** The part of `failed` that Retry would send again. */
  retryable: number;
};

const MAX_EMAIL_RECIPIENTS = 1_000;
// Resend remembers idempotency keys for 24 hours. Past that, resending an email
// whose first outcome is unknown could deliver it twice.
const UNKNOWN_OUTCOME_RETRY_MS = 23 * 60 * 60 * 1000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Failures worth sending again. Resend accepted "provider_failed" emails, so repeating the
 * same request would only return the first answer without sending anything.
 */
const retryableCondition = () =>
  `error_code.is.null,error_code.not.in.(outcome_unknown,provider_failed),and(error_code.eq.outcome_unknown,created_at.gt.${new Date(Date.now() - UNKNOWN_OUTCOME_RETRY_MS).toISOString()})`;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const SANITIZE_CONFIG: sanitizeHtml.IOptions = {
  allowedTags: [
    "p",
    "br",
    "strong",
    "em",
    "u",
    "h2",
    "h3",
    "ul",
    "ol",
    "li",
    "blockquote",
    "a",
  ],
  allowedAttributes: {
    a: ["href"],
  },
  allowedSchemes: ["https"],
  allowProtocolRelative: false,
};

function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

function isValidEmail(value: string) {
  return EMAIL_REGEX.test(value);
}

function sanitizeText(value: string) {
  return value.replace(/\u0000/g, "").trim();
}

function sanitizeBodyHtml(rawHtml: string) {
  const sanitized = sanitizeHtml(rawHtml, SANITIZE_CONFIG).trim();
  const plain = htmlToText(sanitized, {
    wordwrap: false,
    selectors: [{ selector: "a", options: { hideLinkHrefIfSameAsText: true } }],
  }).trim();

  if (!plain) {
    throw new Error("Message body is required");
  }

  return { sanitizedHtml: sanitized, plainText: plain };
}

async function requireAdminUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error("Unauthorized");

  const adminAllowed = await isAdmin(user.id, user.email ?? undefined);
  if (!adminAllowed) throw new Error("Unauthorized");

  return user;
}

function validateInput(input: QueueEmailCampaignInput) {
  const subject = sanitizeText(input.subject);
  if (!subject) throw new Error("Subject is required");
  if (subject.length > 160) throw new Error("Subject is too long");

  const fallbackBody = sanitizeText(input.messageBody ?? "");
  const htmlInput =
    input.messageBodyHtml?.trim() ||
    (fallbackBody ? `<p>${fallbackBody}</p>` : "");
  const { sanitizedHtml, plainText } = sanitizeBodyHtml(htmlInput);

  if (plainText.length > 5000) throw new Error("Message body is too long");

  const ctaLabel = sanitizeText(input.ctaLabel ?? "");
  const ctaUrl = sanitizeText(input.ctaUrl ?? "");
  if (ctaUrl && !ctaUrl.startsWith("https://")) {
    throw new Error("CTA URL must start with https://");
  }

  const deduped = new Map<string, EmailRecipientInput>();
  for (const recipient of input.recipients) {
    const email = normalizeEmail(recipient.email);
    if (!email || !isValidEmail(email) || isCediwisePhoneUser(email)) continue;
    if (!deduped.has(email)) {
      deduped.set(email, {
        userId: recipient.userId,
        // Needed for the unsubscribe link and the last-minute unsubscribe check.
        newsletterSubscriberId: recipient.newsletterSubscriberId,
        email,
        name: recipient.name?.trim() || undefined,
      });
    }
  }

  if (deduped.size === 0) {
    throw new Error("At least one valid recipient email is required");
  }
  if (input.audienceType !== "newsletter" && deduped.size > MAX_EMAIL_RECIPIENTS) {
    throw new Error("Send to at most 1,000 people at a time");
  }

  return {
    subject,
    messageBody: plainText,
    messageBodyHtml: sanitizedHtml,
    messageBodyText: plainText,
    ctaLabel: ctaLabel || null,
    ctaUrl: ctaUrl || null,
    recipients: Array.from(deduped.values()),
  };
}

export async function buildRecipientsFromUserIds(userIds: Array<string>) {
  await requireAdminUser();
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  if (ids.length === 0)
    return {
      recipients: [],
      skipped: [] as Array<{ userId: string; reason: string }>,
    };

  const admin = createAdminClient();
  const users = await listAllAuthUsersWithAdmin(admin);
  const byId = new Map(users.map((u) => [u.id, u]));
  const recipients: Array<EmailRecipientInput> = [];
  const skipped: Array<{ userId: string; reason: string }> = [];

  for (const userId of ids) {
    const user = byId.get(userId);
    if (!user) {
      skipped.push({ userId, reason: "User not found" });
      continue;
    }

    const email = normalizeEmail(user.email ?? "");
    if (!email || !isValidEmail(email)) {
      skipped.push({ userId, reason: "No valid email" });
      continue;
    }

    const meta = (user as { user_metadata?: Record<string, unknown> })
      .user_metadata;
    const name =
      (meta?.full_name as string) ?? (meta?.name as string) ?? undefined;

    recipients.push({ userId, email, name });
  }

  return { recipients, skipped };
}

export async function buildRecipientFromFeedback(feedbackId: string) {
  await requireAdminUser();
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("feedback")
    .select("id,email")
    .eq("id", feedbackId)
    .maybeSingle<{ id: string; email: string }>();

  if (error) throw new Error(error.message);
  if (!data) throw new Error("Feedback not found");

  const email = normalizeEmail(data.email);
  if (!isValidEmail(email)) throw new Error("Feedback email is invalid");

  // Feedback is submitted with only an email address. Resolve it against Auth
  // here, rather than in the browser, so the greeting is based on trusted data.
  const perPage = 1000;
  let page = 1;

  while (true) {
    const { data: authData, error: authError } = await admin.auth.admin.listUsers({
      page,
      perPage,
    });

    // A name is optional; a lookup failure must not stop an admin replying to
    // valid feedback.
    if (authError) break;

    const matchedUser = authData.users.find(
      (authUser) => normalizeEmail(authUser.email ?? "") === email,
    );
    if (matchedUser) {
      const meta = (matchedUser as { user_metadata?: Record<string, unknown> })
        .user_metadata;
      const fullName = meta?.full_name;
      const name = meta?.name;
      const recipientName =
        (typeof fullName === "string" && fullName.trim()) ||
        (typeof name === "string" && name.trim()) ||
        undefined;

      return {
        userId: matchedUser.id,
        email,
        name: recipientName,
      } satisfies EmailRecipientInput;
    }

    if (authData.users.length < perPage) break;
    page += 1;
  }

  return { userId: undefined, email, name: undefined } satisfies EmailRecipientInput;
}

export async function buildNewsletterRecipients() {
  await requireAdminUser();
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("newsletter_subscribers")
    .select("id,email")
    .eq("status", "active")
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);

  return (data ?? []).map((subscriber) => ({
    newsletterSubscriberId: subscriber.id,
    email: normalizeEmail(subscriber.email),
  })) satisfies Array<EmailRecipientInput>;
}

async function resolveWebsiteReportContact(
  admin: ReturnType<typeof createAdminClient>,
  reportId: string,
) {
  const { data, error } = await admin
    .from("website_reports")
    .select("id,reporter_name,reporter_email")
    .eq("id", reportId)
    .maybeSingle<{ id: string; reporter_name: string | null; reporter_email: string }>();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Website report not found");
  return { email: normalizeEmail(data.reporter_email), name: data.reporter_name ?? undefined };
}

/**
 * Ask the Edge Function to send queued recipients. It works in time-limited
 * batches and reports how many people are still waiting.
 */
async function dispatchEmailCampaign(
  admin: ReturnType<typeof createAdminClient>,
  campaignId: string,
) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Missing Supabase service credentials");
  }

  // Set first, so the scheduled job takes over even if the sender cannot be reached.
  // A problem here must not stop the email itself.
  const { error: scheduleError } = await admin
    .from("email_campaigns")
    .update({ resume_at: new Date(Date.now() + 10 * 60_000).toISOString(), paused_for_limit: false })
    .eq("id", campaignId);
  if (scheduleError) console.error("Could not schedule the automatic retry", scheduleError);

  const response = await fetch(
    `${supabaseUrl}/functions/v1/send-email-campaign`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${serviceRoleKey}`,
        apikey: serviceRoleKey,
      },
      body: JSON.stringify({ campaign_id: campaignId }),
      cache: "no-store",
    },
  );

  if (!response.ok) {
    const message = await response.text();
    // It can fail after the last email went out. Then the recount is the true result.
    const { data: totals } = await admin.rpc("refresh_email_campaign_totals", { p_campaign_id: campaignId });
    if (!totals || totals.remaining > 0) {
      await admin
        .from("email_campaigns")
        // Still unfinished, so the scheduled job tries again if nobody continues it first.
        .update({ status: "queued", error_message: message.slice(0, 300) })
        .eq("id", campaignId);
    }
    throw new Error("Email campaign queued but sending failed to start.");
  }

  const result = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  const count = (key: string) => (typeof result[key] === "number" ? (result[key] as number) : 0);
  return {
    // Everyone reached so far, over all batches.
    sent: count("total_sent"),
    failed: count("failed"),
    remaining: count("remaining"),
    skipped: count("suppressed"),
    // Everyone this campaign has not reached, including failures a retry leaves out.
    undelivered: count("total_failed"),
    // Set when the daily limit stopped the send. The rest continue by themselves then.
    pausedUntil: typeof result.paused_until === "string" ? result.paused_until : null,
  };
}

export async function queueEmailCampaign(input: QueueEmailCampaignInput) {
  const user = await requireAdminUser();
  const isFeedbackReply =
    input.audienceType === "feedback_reply" && input.source === "app_feedback";
  if (isFeedbackReply && !input.sourceFeedbackId) {
    throw new Error("Feedback replies require a feedback source ID");
  }

  // Resolve the feedback recipient on the server. This ensures the name and
  // user ID come from the matching Auth user, not from client-provided input.
  const admin = createAdminClient();
  let supportCaseId: string | null = null;
  let resolvedRecipient: EmailRecipientInput | null = null;
  if (input.source === "support_case") {
    if (!input.supportCaseId || !UUID_PATTERN.test(input.supportCaseId)) {
      throw new Error("Support case replies require a support case ID");
    }
    const contact = await resolveSupportCaseContact(admin, input.supportCaseId);
    if (!contact) throw new Error("This customer has no email address on file");
    supportCaseId = input.supportCaseId;
    resolvedRecipient = contact;
  } else if (input.source === "website_report") {
    if (!input.websiteReportId || !UUID_PATTERN.test(input.websiteReportId)) {
      throw new Error("Report replies require a website report ID");
    }
    resolvedRecipient = await resolveWebsiteReportContact(admin, input.websiteReportId);
    supportCaseId = await findSupportCaseForWebsiteReport(admin, input.websiteReportId);
  }
  if (resolvedRecipient) {
    const blocked = await blockedAddressReason(admin, resolvedRecipient.email);
    if (blocked) throw new Error(blocked);
  }
  const inReplyTo = supportCaseId ? await latestInboundMessageId(admin, supportCaseId) : null;
  const recipients = resolvedRecipient
    ? [resolvedRecipient]
    : isFeedbackReply
    ? [await buildRecipientFromFeedback(input.sourceFeedbackId!)]
    : input.audienceType === "newsletter"
      ? await buildNewsletterRecipients()
      : input.recipients;
  const validated = validateInput({ ...input, recipients });

  const { data: campaign, error: campaignError } = await admin
    .from("email_campaigns")
    .insert({
      template_key: input.templateKey,
      subject: validated.subject,
      message_body: validated.messageBody,
      message_body_html: validated.messageBodyHtml,
      message_body_text: validated.messageBodyText,
      cta_label: validated.ctaLabel,
      cta_url: validated.ctaUrl,
      audience_type: input.audienceType,
      recipient_count: validated.recipients.length,
      success_count: 0,
      failure_count: 0,
      status: "queued",
      created_by: user.id,
      source: input.source,
      source_feedback_id: input.sourceFeedbackId ?? null,
      ...(supportCaseId ? { source_support_case_id: supportCaseId } : {}),
      ...(inReplyTo ? { in_reply_to_message_id: inReplyTo } : {}),
    })
    .select("id")
    .single<{ id: string }>();

  if (campaignError || !campaign) {
    throw new Error(
      campaignError?.message ?? "Failed to create email campaign",
    );
  }

  const recipientRows = validated.recipients.map((recipient) => ({
    campaign_id: campaign.id,
    user_id: recipient.userId ?? null,
    newsletter_subscriber_id: recipient.newsletterSubscriberId ?? null,
    email: recipient.email,
    recipient_name: recipient.name ?? null,
    delivery_status: "queued",
  }));

  const { error: recipientsError } = await admin
    .from("email_recipients")
    .insert(recipientRows);
  if (recipientsError) {
    throw new Error(recipientsError.message);
  }

  let result: Awaited<ReturnType<typeof dispatchEmailCampaign>>;
  try {
    result = await dispatchEmailCampaign(admin, campaign.id);
  } catch (cause) {
    // Some people may have been emailed already. The caller needs the campaign, so that
    // it is continued rather than sent again as a new one.
    console.error("Email sending stopped", cause);
    revalidatePath("/emails");
    return { campaignId: campaign.id, queued: validated.recipients.length, sent: 0, failed: 0, remaining: 0, skipped: 0, pausedUntil: null, stopped: true as const };
  }
  const { sent, failed, remaining, skipped, pausedUntil } = result;

  // The email has gone out by now, so a status problem must not look like a
  // failed send. The campaign ID doubles as the update's retry key.
  let caseMovedToWaiting = false;
  if (supportCaseId && failed + skipped + remaining === 0) {
    caseMovedToWaiting = await markSupportCaseWaiting(admin, supportCaseId, user.id, campaign.id);
    revalidatePath("/support-cases");
    revalidatePath(`/support-cases/${supportCaseId}`);
  }

  revalidatePath("/emails");
  revalidatePath("/users");
  revalidatePath("/feedback");

  return {
    campaignId: campaign.id,
    queued: validated.recipients.length,
    sent,
    failed,
    remaining,
    skipped,
    pausedUntil,
    ...(supportCaseId ? { caseMovedToWaiting } : {}),
  };
}

/**
 * Continue a campaign that still has people waiting. With `retryFailed`, failed
 * recipients go back in the queue first; people already emailed never do.
 */
export async function resumeEmailCampaign(campaignId: string, retryFailed = false) {
  const user = await requireAdminUser();
  if (!UUID_PATTERN.test(campaignId)) throw new Error("Campaign not found");
  const admin = createAdminClient();
  const { data: campaign, error } = await admin
    .from("email_campaigns")
    .select("id,status,source_support_case_id,paused_for_limit")
    .eq("id", campaignId)
    .maybeSingle<{
      id: string;
      status: EmailCampaignRow["status"];
      source_support_case_id: string | null;
      paused_for_limit: boolean;
    }>();
  if (error) throw new Error(error.message);
  if (!campaign) throw new Error("Campaign not found");

  if (retryFailed) {
    // Mid-send, someone being emailed right now looks like a failure. Waiting overnight, nobody is.
    if (campaign.status !== "failed" && campaign.status !== "partial_failed" && !campaign.paused_for_limit) {
      throw new Error("Wait until this email stops sending, then retry the failures");
    }
    const { error: retryError } = await admin
      .from("email_recipients")
      // error_code stays: the sender uses it to refuse an unknown result that has become too old.
      .update({ delivery_status: "queued" })
      .eq("campaign_id", campaignId)
      .eq("delivery_status", "failed")
      .or(retryableCondition());
    if (retryError) throw new Error(retryError.message);
  }

  const { count, error: countError } = await admin
    .from("email_recipients")
    .select("id", { count: "exact", head: true })
    .eq("campaign_id", campaignId)
    .eq("delivery_status", "queued");
  if (countError) throw new Error(countError.message);
  if (!count && campaign.status !== "queued" && campaign.status !== "sending") {
    const { count: undelivered, error: undeliveredError } = await admin
      .from("email_recipients")
      .select("id", { count: "exact", head: true })
      .eq("campaign_id", campaignId)
      .in("delivery_status", ["failed", "bounced", "complained"]);
    if (undeliveredError) throw new Error(undeliveredError.message);
    return { sent: 0, failed: 0, remaining: 0, skipped: 0, attempted: 0, undelivered: undelivered ?? 0, pausedUntil: null };
  }

  const { error: statusError } = await admin
    .from("email_campaigns")
    .update({ status: "queued", error_message: null, ...(retryFailed ? { stopped_at: null } : {}) })
    .eq("id", campaignId);
  if (statusError) throw new Error(statusError.message);

  const result = await dispatchEmailCampaign(admin, campaignId);

  // As after a first send: once the reply has gone out, the case waits on the customer.
  const supportCaseId = campaign.source_support_case_id;
  if (supportCaseId && count && result.failed + result.skipped + result.remaining === 0) {
    await markSupportCaseWaiting(admin, supportCaseId, user.id, campaignId);
    revalidatePath("/support-cases");
    revalidatePath(`/support-cases/${supportCaseId}`);
  }

  revalidatePath("/emails");
  revalidatePath(`/emails/${campaignId}`);
  return { ...result, attempted: count ?? 0 };
}

/** Stop an unfinished email. People still pending are not emailed; the others are unaffected. */
export async function stopEmailCampaign(campaignId: string) {
  await requireAdminUser();
  if (!UUID_PATTERN.test(campaignId)) throw new Error("Campaign not found");
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("stop_email_campaign", { p_campaign_id: campaignId });
  if (error) throw new Error(error.message);
  revalidatePath("/emails");
  revalidatePath(`/emails/${campaignId}`);
  return { stopped: Number(data ?? 0) };
}

export async function getEmailCampaignDetail(campaignId: string, page = 1, perPage = 50) {
  await requireAdminUser();
  if (!UUID_PATTERN.test(campaignId)) return null;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("email_campaigns")
    .select("*")
    .eq("id", campaignId)
    .maybeSingle<EmailCampaignRow>();
  if (error) throw new Error(error.message);
  if (!data) return null;

  const countByStatus = async (...statuses: Array<EmailRecipientRow["delivery_status"]>) => {
    const { count, error: countError } = await admin
      .from("email_recipients")
      .select("id", { count: "exact", head: true })
      .eq("campaign_id", campaignId)
      .in("delivery_status", statuses);
    if (countError) throw new Error(countError.message);
    return count ?? 0;
  };
  const from = (Math.max(1, page) - 1) * perPage;
  const [recipients, pending, sent, failed, retryable] = await Promise.all([
    admin
      .from("email_recipients")
      .select("*", { count: "exact" })
      .eq("campaign_id", campaignId)
      // Alphabetical status order happens to list bounced and failed people first.
      .order("delivery_status")
      .order("id")
      .range(from, from + perPage - 1),
    countByStatus("queued"),
    countByStatus("sent"),
    countByStatus("failed", "bounced", "complained", "suppressed"),
    admin
      .from("email_recipients")
      .select("id", { count: "exact", head: true })
      .eq("campaign_id", campaignId)
      .eq("delivery_status", "failed")
      .or(retryableCondition()),
  ]);
  if (recipients.error) throw new Error(recipients.error.message);
  if (retryable.error) throw new Error(retryable.error.message);

  return {
    campaign: {
      ...data,
      message_body_html: sanitizeHtml(data.message_body_html, SANITIZE_CONFIG),
    },
    recipients: (recipients.data ?? []) as Array<EmailRecipientRow>,
    total: recipients.count ?? 0,
    counts: { pending, sent, failed, retryable: retryable.count ?? 0 } satisfies EmailDeliveryCounts,
  };
}

/** People from an earlier campaign who can be emailed again. */
export async function listCampaignContacts(campaignId: string): Promise<Array<EmailRecipientInput>> {
  await requireAdminUser();
  if (!UUID_PATTERN.test(campaignId)) throw new Error("Campaign not found");
  const admin = createAdminClient();
  const { data: campaign, error: campaignError } = await admin
    .from("email_campaigns")
    .select("audience_type")
    .eq("id", campaignId)
    .maybeSingle<{ audience_type: EmailAudienceType }>();
  if (campaignError) throw new Error(campaignError.message);
  if (!campaign) throw new Error("Campaign not found");
  // An old newsletter list can include people who have since unsubscribed.
  if (campaign.audience_type === "newsletter") {
    throw new Error("Send a new newsletter issue to reach newsletter subscribers");
  }

  const { data, error } = await admin
    .from("email_recipients")
    .select("user_id,email,recipient_name")
    .eq("campaign_id", campaignId)
    .in("delivery_status", ["sent", "failed", "queued"])
    .limit(MAX_EMAIL_RECIPIENTS);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    userId: row.user_id ?? undefined,
    email: row.email,
    name: row.recipient_name ?? undefined,
  }));
}

export async function listEmailCampaigns(page = 1, perPage = 20) {
  await requireAdminUser();
  const admin = createAdminClient();

  const from = (page - 1) * perPage;
  const to = from + perPage - 1;

  const { data, error, count } = await admin
    .from("email_campaigns")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) throw new Error(error.message);

  return {
    data: (data ?? []) as Array<EmailCampaignRow>,
    total: count ?? 0,
  };
}

export async function listEmailRecipients(
  campaignId: string,
  page = 1,
  perPage = 20,
) {
  await requireAdminUser();
  const admin = createAdminClient();

  const from = (page - 1) * perPage;
  const to = from + perPage - 1;

  const { data, error, count } = await admin
    .from("email_recipients")
    .select("*", { count: "exact" })
    .eq("campaign_id", campaignId)
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) throw new Error(error.message);

  return {
    data: (data ?? []) as Array<EmailRecipientRow>,
    total: count ?? 0,
  };
}
