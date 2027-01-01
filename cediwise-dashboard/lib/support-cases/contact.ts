import type { createAdminClient } from "@/lib/supabase/admin";
import { isCediwisePhoneUser } from "@/lib/utils/users";

type AdminClient = ReturnType<typeof createAdminClient>;

export type SupportCaseContact = { userId?: string; email: string; name?: string };

function usableEmail(value: string | null | undefined): string | null {
  const email = value?.trim().toLowerCase();
  return email && email.includes("@") && !isCediwisePhoneUser(email) ? email : null;
}

/**
 * Who a case reply goes to: the address the customer wrote from, otherwise
 * their account email. Null when neither can receive email.
 */
export async function resolveSupportCaseContact(
  admin: AdminClient,
  caseId: string,
): Promise<SupportCaseContact | null> {
  const { data: supportCase, error } = await admin
    .from("support_cases")
    .select("user_id,feedback_id,website_report_id,contact_email,contact_name")
    .eq("id", caseId)
    .maybeSingle<{ user_id: string | null; feedback_id: string | null; website_report_id: string | null; contact_email: string | null; contact_name: string | null }>();
  if (error) throw new Error(error.message);
  if (!supportCase) throw new Error("Support case not found");

  let account: SupportCaseContact | null = null;
  if (supportCase.user_id) {
    const { data, error: userError } = await admin.auth.admin.getUserById(supportCase.user_id);
    if (userError) throw new Error(userError.message);
    const email = usableEmail(data.user?.email);
    const metadata = data.user?.user_metadata as Record<string, unknown> | undefined;
    const name = [metadata?.full_name, metadata?.name]
      .find((value): value is string => typeof value === "string" && !!value.trim());
    if (email) account = { userId: supportCase.user_id, email, name: name?.trim() };
  }

  let written: SupportCaseContact | null = null;
  if (supportCase.feedback_id) {
    const { data, error: feedbackError } = await admin
      .from("feedback").select("email").eq("id", supportCase.feedback_id)
      .maybeSingle<{ email: string }>();
    if (feedbackError) throw new Error(feedbackError.message);
    const email = usableEmail(data?.email);
    if (email) written = { email };
  }
  if (!written && supportCase.website_report_id) {
    const { data, error: reportError } = await admin
      .from("website_reports").select("reporter_name,reporter_email").eq("id", supportCase.website_report_id)
      .maybeSingle<{ reporter_name: string | null; reporter_email: string }>();
    if (reportError) throw new Error(reportError.message);
    const email = usableEmail(data?.reporter_email);
    if (email) written = { email, name: data?.reporter_name ?? undefined };
  }

  const contactEmail = usableEmail(supportCase.contact_email);
  if (!written && contactEmail) written = { email: contactEmail, name: supportCase.contact_name ?? undefined };

  if (!written) return account;
  return {
    email: written.email,
    name: written.name ?? account?.name,
    userId: supportCase.user_id ?? undefined,
  };
}

/** Why an address must not be emailed, in words for the admin. Null when it is fine. */
export async function blockedAddressReason(admin: AdminClient, email: string): Promise<string | null> {
  const { data, error } = await admin
    .from("email_suppressions").select("reason").eq("email", email.trim().toLowerCase())
    .maybeSingle<{ reason: string }>();
  if (error) throw new Error(error.message);
  if (!data) return null;
  if (data.reason === "bounce") return "Emails to this customer bounce, so the address is blocked.";
  if (data.reason === "complaint") return "This customer marked an earlier email as spam, so the address is blocked.";
  return "This address is blocked in Resend.";
}

/** The customer's latest email on a case, so a reply joins the same thread. */
export async function latestInboundMessageId(admin: AdminClient, caseId: string): Promise<string | null> {
  const { data, error } = await admin
    .from("support_inbound_emails").select("message_id").eq("case_id", caseId).eq("is_automatic", false)
    .order("received_at", { ascending: false }).limit(1)
    .maybeSingle<{ message_id: string | null }>();
  if (error) throw new Error(error.message);
  return data?.message_id ?? null;
}

export async function findSupportCaseForWebsiteReport(admin: AdminClient, reportId: string) {
  const { data, error } = await admin
    .from("support_cases").select("id").eq("website_report_id", reportId)
    .maybeSingle<{ id: string }>();
  if (error) throw new Error(error.message);
  return data?.id ?? null;
}

/**
 * After a reply, an active case waits on the customer. Resolved and closed cases
 * stay as they are. Returns false rather than throwing: the reply has been sent.
 */
export async function markSupportCaseWaiting(
  admin: AdminClient,
  caseId: string,
  actorUserId: string,
  requestKey: string,
): Promise<boolean> {
  const { data, error } = await admin
    .from("support_cases").select("status,reason_code").eq("id", caseId)
    .maybeSingle<{ status: string; reason_code: string }>();
  if (error || !data) {
    console.error("Could not read the support case after a reply", error);
    return false;
  }
  if (data.status !== "open" && data.status !== "in_progress") return data.status === "waiting";
  const { error: updateError } = await admin.rpc("admin_update_support_case", {
    p_case_id: caseId,
    p_changes: { status: "waiting", requestKey },
    p_reason_code: data.reason_code,
    p_actor_user_id: actorUserId,
  });
  if (updateError) console.error("Could not move the support case to waiting", updateError);
  return !updateError;
}
