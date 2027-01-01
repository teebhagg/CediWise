import { createAdminClient } from "@/lib/supabase/admin";

export type InboundEmail = {
  id: string;
  case_id: string | null;
  from_email: string;
  from_name: string | null;
  subject: string;
  body_text: string;
  attachments: Array<{ id?: string; filename: string; size?: number | null }>;
  sender_verified: boolean;
  from_other_address: boolean;
  is_automatic: boolean;
  received_at: string;
  read_at: string | null;
};

/** For the sidebar. The caller must have verified the administrator. */
export async function countUnreadInbound(): Promise<number> {
  try {
    const { count, error } = await createAdminClient()
      .from("support_inbound_emails")
      .select("id", { count: "exact", head: true })
      .is("read_at", null);
    if (error) throw error;
    return count ?? 0;
  } catch (error) {
    // A badge must not take the whole dashboard down.
    console.error("Could not count unread customer emails", error);
    return 0;
  }
}
