"use server";

import { requireAdminActionUser } from "@/lib/admin-action-auth";
import { blockedAddressReason, resolveSupportCaseContact } from "@/lib/support-cases/contact";
import { pageBoundary } from "@/lib/support-cases/activity";
import type { InboundEmail } from "@/lib/support-cases/inbox";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  SUPPORT_CASE_ACTIVE_STATUSES,
  SUPPORT_CASE_NOTE_MAX_LENGTH,
  SUPPORT_CASE_PRIORITIES,
  SUPPORT_CASE_REASON_CODES,
  SUPPORT_CASE_STATUSES,
} from "@/lib/support-cases/constants";
import { revalidatePath } from "next/cache";

const CASE_COLUMNS = "id,user_id,feedback_id,website_report_id,status,priority,assignee_user_id,reason_code,created_by,created_at,updated_at,closed_at,contact_email,contact_name";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SupportCaseRecord = {
  id: string;
  user_id: string | null;
  feedback_id: string | null;
  website_report_id: string | null;
  status: (typeof SUPPORT_CASE_STATUSES)[number];
  priority: (typeof SUPPORT_CASE_PRIORITIES)[number];
  assignee_user_id: string | null;
  reason_code: (typeof SUPPORT_CASE_REASON_CODES)[number];
  created_by: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  contact_email: string | null;
  contact_name: string | null;
  linkedUser: { name: string | null; email: string | null } | null;
  assignee: { name: string | null; email: string | null } | null;
};

export type SupportCaseEvent = {
  id: string;
  case_id: string;
  actor_user_id: string | null;
  event_type: "created" | "updated";
  reason_code: (typeof SUPPORT_CASE_REASON_CODES)[number];
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown>;
  created_at: string;
  actor: { name: string | null; email: string | null } | null;
};

export type SupportCaseAssignee = { id: string; name: string | null; email: string | null };
export type SupportCaseHistoryCursor = { createdAt: string; id: string };

export type SupportCaseNote = {
  id: string;
  body: string;
  created_at: string;
  author: { name: string | null; email: string | null } | null;
};
export type SupportCaseEmail = {
  id: string;
  subject: string;
  status: string;
  created_at: string;
  message_body_text: string;
};
export type SupportCaseDetail = {
  supportCase: SupportCaseRecord;
  /** Masked address a reply goes to, or null when the customer has no email. */
  replyTo: { name: string | null; email: string | null } | null;
  /** Set when the customer's address must not be emailed. */
  blockedReason: string | null;
  original: { kind: "feedback" | "report"; message: string; created_at: string } | null;
  notes: SupportCaseNote[];
  emails: SupportCaseEmail[];
  /** Newest first. */
  received: InboundEmail[];
  /** Where the next, older page of emails and notes starts, or null on the last one. */
  olderBefore: string | null;
};

export type SupportCaseStatus = (typeof SUPPORT_CASE_STATUSES)[number];
export type SupportCasePriority = (typeof SUPPORT_CASE_PRIORITIES)[number];
export type SupportCaseReasonCode = (typeof SUPPORT_CASE_REASON_CODES)[number];

type CaseRow = Omit<SupportCaseRecord, "linkedUser" | "assignee">;

function isOneOf<T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === "string" && values.includes(value);
}

function validateOptionalId(value: string | null | undefined, label: string): string | null {
  if (value == null || value === "") return null;
  if (!UUID_PATTERN.test(value)) throw new Error(`${label} must be a valid ID.`);
  return value;
}

function displayEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const [local, domain, ...extra] = email.split("@");
  if (!local || !domain || extra.length) return null;
  return `${local.slice(0, 1)}***@${domain}`;
}

function displayName(value: unknown): string | null {
  return typeof value === "string" ? value.trim().slice(0, 100) || null : null;
}

async function resolveAuthUsers(userIds: Array<string | null | undefined>) {
  const admin = createAdminClient();
  const uniqueIds = [...new Set(userIds.filter((id): id is string => !!id))];
  const rows = await Promise.all(uniqueIds.map(async (id) => {
    const { data, error } = await admin.auth.admin.getUserById(id);
    if (error) throw new Error(error.message);
    const user = data.user;
    if (!user) return [id, null] as const;
    const metadata = user.user_metadata as Record<string, unknown> | undefined;
    return [id, {
      name: displayName(metadata?.full_name) ?? displayName(metadata?.name),
      email: displayEmail(user.email),
    }] as const;
  }));
  return new Map(rows);
}

export async function listSupportCases(
  page = 1,
  perPage = 20,
  status?: SupportCaseStatus | "active",
  filters: { assignee?: "me" | "none"; priority?: SupportCasePriority } = {},
): Promise<{ data: SupportCaseRecord[]; total: number }> {
  const actor = await requireAdminActionUser();
  if (!Number.isInteger(page) || page < 1) throw new Error("Invalid support case page.");
  if (![10, 20, 50, 100].includes(perPage)) throw new Error("Invalid support case page size.");
  if (status && status !== "active" && !isOneOf(SUPPORT_CASE_STATUSES, status)) throw new Error("Invalid support case status.");
  if (filters.priority && !isOneOf(SUPPORT_CASE_PRIORITIES, filters.priority)) throw new Error("Invalid support case priority.");

  const admin = createAdminClient();
  let query = admin
    .from("support_cases")
    .select(CASE_COLUMNS, { count: "exact" });
  if (status === "active") query = query.in("status", SUPPORT_CASE_ACTIVE_STATUSES);
  else if (status) query = query.eq("status", status);
  if (filters.priority) query = query.eq("priority", filters.priority);
  if (filters.assignee === "me") query = query.eq("assignee_user_id", actor.id);
  else if (filters.assignee === "none") query = query.is("assignee_user_id", null);
  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range((page - 1) * perPage, page * perPage - 1);
  if (error) throw new Error(error.message);

  return { data: await withPeople((data ?? []) as CaseRow[]), total: count ?? 0 };
}

async function withPeople(rows: CaseRow[]): Promise<SupportCaseRecord[]> {
  const userMap = await resolveAuthUsers(rows.flatMap((item) => [item.user_id, item.assignee_user_id]));
  return rows.map((item) => ({
    ...item,
    contact_email: displayEmail(item.contact_email),
    linkedUser: item.user_id ? userMap.get(item.user_id) ?? null : null,
    assignee: item.assignee_user_id ? userMap.get(item.assignee_user_id) ?? null : null,
  }));
}

const QUEUE_SCAN_LIMIT = 500;

/** Cases that need an administrator now: most urgent first, then the longest waiting. */
export async function listSupportQueue(limit = 6): Promise<{ data: SupportCaseRecord[]; viewerId: string }> {
  const actor = await requireAdminActionUser();
  const { data, error } = await createAdminClient()
    .from("support_cases").select(CASE_COLUMNS)
    .in("status", ["open", "in_progress"])
    .order("created_at", { ascending: true }).order("id", { ascending: true })
    .limit(QUEUE_SCAN_LIMIT);
  if (error) throw new Error(error.message);
  const rank = (row: CaseRow) => SUPPORT_CASE_PRIORITIES.indexOf(row.priority);
  // Sorting is stable, so cases with the same priority stay oldest first.
  const rows = ((data ?? []) as CaseRow[]).sort((a, b) => rank(b) - rank(a)).slice(0, limit);
  return { data: await withPeople(rows), viewerId: actor.id };
}

/** Assigns a case to the signed-in administrator. Safe to repeat after a lost response. */
export async function takeSupportCase(input: { caseId: string; requestKey: string }): Promise<{ success: true }> {
  const actor = await requireAdminActionUser();
  const caseId = validateOptionalId(input.caseId, "Support case ID");
  if (!caseId) throw new Error("Support case ID is required.");
  const { data: row, error } = await createAdminClient()
    .from("support_cases").select("status,assignee_user_id,reason_code").eq("id", caseId)
    .maybeSingle<Pick<SupportCaseRecord, "status" | "assignee_user_id" | "reason_code">>();
  if (error) throw new Error(error.message);
  if (!row) throw new Error("Support case not found.");
  if (row.assignee_user_id === actor.id) return { success: true };
  if (row.assignee_user_id) throw new Error("Someone else has already taken this case. Refresh to see who.");
  return updateSupportCase({
    caseId,
    requestKey: input.requestKey,
    changes: { assigneeUserId: actor.id, ...(row.status === "open" ? { status: "in_progress" } : {}) },
    reasonCode: row.reason_code,
  });
}

export async function listSupportCaseAssignees(): Promise<SupportCaseAssignee[]> {
  await requireAdminActionUser();
  const admin = createAdminClient();
  const { data, error } = await admin.from("admin_users").select("user_id").order("created_at");
  if (error) throw new Error(error.message);
  const userMap = await resolveAuthUsers((data ?? []).map((row) => row.user_id));
  return (data ?? []).flatMap(({ user_id }) => {
    const user = userMap.get(user_id);
    return user ? [{ id: user_id, ...user }] : [];
  });
}

export async function listSupportCaseEvents(
  caseId: string,
  before?: SupportCaseHistoryCursor,
): Promise<{ data: SupportCaseEvent[]; hasMore: boolean }> {
  await requireAdminActionUser();
  const validCaseId = validateOptionalId(caseId, "Support case ID");
  if (!validCaseId) throw new Error("Support case ID is required.");
  let cursorTimestamp: string | null = null;
  let cursorId: string | null = null;
  if (before !== undefined) {
    if (!before || typeof before.createdAt !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/i.test(before.createdAt) ||
      typeof before.id !== "string" || !UUID_PATTERN.test(before.id)) {
      throw new Error("Invalid support case history cursor.");
    }
    if (!Number.isFinite(Date.parse(before.createdAt))) throw new Error("Invalid support case history cursor.");
    cursorTimestamp = before.createdAt;
    cursorId = before.id;
  }
  const pageSize = 50;
  const admin = createAdminClient();
  let query = admin
    .from("support_case_events")
    .select("id,case_id,actor_user_id,event_type,reason_code,old_values,new_values,created_at")
    .eq("case_id", validCaseId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (cursorTimestamp && cursorId) {
    query = query.or(`created_at.lt.${cursorTimestamp},and(created_at.eq.${cursorTimestamp},id.lt.${cursorId})`);
  }
  const { data, error } = await query.range(0, pageSize);
  if (error) throw new Error(error.message);
  const rows = (data ?? []).slice(0, pageSize);
  const userMap = await resolveAuthUsers(rows.map((event) => event.actor_user_id));
  return { data: rows.map((event) => ({
    ...(event as Omit<SupportCaseEvent, "actor">),
    actor: event.actor_user_id ? userMap.get(event.actor_user_id) ?? null : null,
  })), hasMore: (data ?? []).length > pageSize };
}

export async function createSupportCase(input: {
  creationKey: string;
  userId?: string | null;
  feedbackId?: string | null;
  websiteReportId?: string | null;
  priority: string;
  reasonCode: string;
}): Promise<{ caseId: string }> {
  const actor = await requireAdminActionUser();
  const creationKey = validateOptionalId(input.creationKey, "Creation key");
  if (!creationKey) throw new Error("A support case creation key is required.");
  const userId = validateOptionalId(input.userId, "User ID");
  const feedbackId = validateOptionalId(input.feedbackId, "Feedback ID");
  const websiteReportId = validateOptionalId(input.websiteReportId, "Website report ID");
  if (!userId && !feedbackId && !websiteReportId) {
    throw new Error("Link the case to a user, app feedback item, or website report.");
  }
  if (!isOneOf(SUPPORT_CASE_PRIORITIES, input.priority)) throw new Error("Invalid priority.");
  if (!isOneOf(SUPPORT_CASE_REASON_CODES, input.reasonCode)) throw new Error("Select a reason code.");

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("admin_create_support_case", {
    p_creation_key: creationKey,
    p_user_id: userId,
    p_feedback_id: feedbackId,
    p_website_report_id: websiteReportId,
    p_priority: input.priority,
    p_reason_code: input.reasonCode,
    p_actor_user_id: actor.id,
  });
  if (error) throw new Error(error.message);
  if (typeof data !== "string") throw new Error("Support case was not created.");
  revalidatePath("/support-cases");
  return { caseId: data };
}

export async function updateSupportCase(input: {
  caseId: string;
  requestKey: string;
  changes: { status?: string; priority?: string; assigneeUserId?: string | null };
  reasonCode: string;
}): Promise<{ success: true }> {
  const actor = await requireAdminActionUser();
  const caseId = validateOptionalId(input.caseId, "Support case ID");
  if (!caseId) throw new Error("Support case ID is required.");
  const requestKey = validateOptionalId(input.requestKey, "Update request key");
  if (!requestKey) throw new Error("An update request key is required.");
  if (!input.changes || Object.keys(input.changes).length === 0) throw new Error("Choose at least one case change.");
  if (input.changes.status !== undefined && !isOneOf(SUPPORT_CASE_STATUSES, input.changes.status)) throw new Error("Invalid status.");
  if (input.changes.priority !== undefined && !isOneOf(SUPPORT_CASE_PRIORITIES, input.changes.priority)) throw new Error("Invalid priority.");
  const changes: Record<string, unknown> = {};
  if (input.changes.status !== undefined) changes.status = input.changes.status;
  if (input.changes.priority !== undefined) changes.priority = input.changes.priority;
  if (Object.hasOwn(input.changes, "assigneeUserId")) {
    changes.assigneeUserId = validateOptionalId(input.changes.assigneeUserId, "Assignee ID");
  }
  changes.requestKey = requestKey;
  if (!isOneOf(SUPPORT_CASE_REASON_CODES, input.reasonCode)) throw new Error("Select a reason code.");

  const admin = createAdminClient();
  const { error } = await admin.rpc("admin_update_support_case", {
    p_case_id: caseId,
    p_changes: changes,
    p_reason_code: input.reasonCode,
    p_actor_user_id: actor.id,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/support-cases");
  revalidatePath(`/support-cases/${caseId}`);
  revalidatePath("/");
  return { success: true };
}

const CASE_ACTIVITY_LIMIT = 100;

/** Emails and notes come in pages. `before` is the `olderBefore` of the page before. */
export async function getSupportCaseDetail(caseId: string, before?: string): Promise<SupportCaseDetail | null> {
  await requireAdminActionUser();
  if (!UUID_PATTERN.test(caseId)) return null;
  const admin = createAdminClient();
  const { data: row, error } = await admin
    .from("support_cases").select(CASE_COLUMNS).eq("id", caseId)
    .maybeSingle<Omit<SupportCaseRecord, "linkedUser" | "assignee">>();
  if (error) throw new Error(error.message);
  if (!row) return null;

  const until = before && !Number.isNaN(Date.parse(before)) ? new Date(before).toISOString() : "infinity";
  const [contact, notes, emails, received, source] = await Promise.all([
    resolveSupportCaseContact(admin, caseId),
    admin.from("support_case_notes").select("id,author_user_id,body,created_at")
      .eq("case_id", caseId).lte("created_at", until)
      .order("created_at", { ascending: false }).order("id", { ascending: false })
      .limit(CASE_ACTIVITY_LIMIT + 1),
    admin.from("email_campaigns").select("id,subject,status,created_at,message_body_text")
      .eq("source_support_case_id", caseId).lte("created_at", until)
      .order("created_at", { ascending: false }).order("id", { ascending: false })
      .limit(CASE_ACTIVITY_LIMIT + 1),
    admin.from("support_inbound_emails")
      .select("id,case_id,from_email,from_name,subject,body_text,attachments,sender_verified,from_other_address,is_automatic,received_at,read_at")
      .eq("case_id", caseId).lte("received_at", until)
      .order("received_at", { ascending: false }).order("id", { ascending: false })
      .limit(CASE_ACTIVITY_LIMIT + 1),
    row.feedback_id
      ? admin.from("feedback").select("message:feedback_text,created_at").eq("id", row.feedback_id)
        .maybeSingle<{ message: string; created_at: string }>()
      : row.website_report_id
        ? admin.from("website_reports").select("message,created_at").eq("id", row.website_report_id)
          .maybeSingle<{ message: string; created_at: string }>()
        : { data: null, error: null },
  ]);
  for (const result of [notes, emails, received, source]) {
    if (result.error) throw new Error(result.error.message);
  }

  const { since, before: olderBefore } = pageBoundary([
    (notes.data ?? []).map((note) => note.created_at as string),
    (emails.data ?? []).map((email) => email.created_at as string),
    (received.data ?? []).map((email) => email.received_at as string),
  ], CASE_ACTIVITY_LIMIT);
  const onPage = (at: string) => since === null || Date.parse(at) >= since;

  const userMap = await resolveAuthUsers([
    row.user_id,
    row.assignee_user_id,
    ...(notes.data ?? []).map((note) => note.author_user_id as string | null),
  ]);
  return {
    supportCase: {
      ...row,
      contact_email: displayEmail(row.contact_email),
      linkedUser: row.user_id ? userMap.get(row.user_id) ?? null : null,
      assignee: row.assignee_user_id ? userMap.get(row.assignee_user_id) ?? null : null,
    },
    replyTo: contact ? { name: contact.name ?? null, email: displayEmail(contact.email) } : null,
    blockedReason: contact ? await blockedAddressReason(admin, contact.email) : null,
    original: source.data ? { kind: row.feedback_id ? "feedback" : "report", ...source.data } : null,
    olderBefore,
    notes: (notes.data ?? []).filter((note) => onPage(note.created_at)).map((note) => ({
      id: note.id,
      body: note.body,
      created_at: note.created_at,
      author: note.author_user_id ? userMap.get(note.author_user_id) ?? null : null,
    })),
    emails: ((emails.data ?? []) as SupportCaseEmail[]).filter((email) => onPage(email.created_at)),
    received: ((received.data ?? []) as InboundEmail[]).filter((email) => onPage(email.received_at)),
  };
}

export async function addSupportCaseNote(input: { noteId: string; caseId: string; body: string }): Promise<{ success: true }> {
  const actor = await requireAdminActionUser();
  const noteId = validateOptionalId(input.noteId, "Note ID");
  const caseId = validateOptionalId(input.caseId, "Support case ID");
  if (!noteId || !caseId) throw new Error("A note ID and support case ID are required.");
  const body = typeof input.body === "string" ? input.body.trim() : "";
  if (!body || body.length > SUPPORT_CASE_NOTE_MAX_LENGTH) {
    throw new Error(`Notes must be between 1 and ${SUPPORT_CASE_NOTE_MAX_LENGTH} characters.`);
  }
  const { error } = await createAdminClient().rpc("admin_add_support_case_note", {
    p_note_id: noteId,
    p_case_id: caseId,
    p_body: body,
    p_actor_user_id: actor.id,
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/support-cases/${caseId}`);
  return { success: true };
}
