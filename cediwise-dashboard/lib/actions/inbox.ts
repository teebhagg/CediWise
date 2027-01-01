"use server";

import { requireAdminActionUser } from "@/lib/admin-action-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { InboundEmail } from "@/lib/support-cases/inbox";
import { revalidatePath } from "next/cache";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLUMNS = "id,case_id,from_email,from_name,subject,body_text,attachments,sender_verified,from_other_address,is_automatic,received_at,read_at";

export async function listInboundEmails(page = 1, perPage = 25, unreadOnly = false) {
  await requireAdminActionUser();
  const from = (Math.max(1, page) - 1) * perPage;
  let query = createAdminClient().from("support_inbound_emails").select(COLUMNS, { count: "exact" });
  if (unreadOnly) query = query.is("read_at", null);
  const { data, error, count } = await query
    .order("received_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, from + perPage - 1);
  // Past the end of the list. The total is then reported as 0, which sends the page back to the first one.
  if (error && error.code !== "PGRST103") throw new Error(error.message);
  return { data: (data ?? []) as InboundEmail[], total: count ?? 0 };
}

/** Takes explicit IDs so a message that arrives while a page is open stays unread. */
export async function setInboundEmailsRead(ids: string[], read = true): Promise<void> {
  await requireAdminActionUser();
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 200 || !ids.every((id) => UUID_PATTERN.test(id))) {
    throw new Error("Choose valid messages.");
  }
  const { error } = await createAdminClient()
    .from("support_inbound_emails")
    .update({ read_at: read ? new Date().toISOString() : null })
    .in("id", ids);
  if (error) throw new Error(error.message);
  // The unread count is in the sidebar of every page.
  revalidatePath("/", "layout");
}
