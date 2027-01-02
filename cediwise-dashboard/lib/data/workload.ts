import { createAdminClient } from "@/lib/supabase/admin";
import { SUPPORT_CASE_ACTIVE_STATUSES } from "@/lib/support-cases/constants";

export type Workload = {
  /** Each is null when it could not be counted, so a failure never looks like "nothing to do". */
  unreadEmails: number | null;
  unassignedCases: number | null;
  myCases: number | null;
  openReports: number | null;
  lessonFeedback: number | null;
};

type CountResult = PromiseLike<{ count: number | null; error: unknown }>;

async function countOrNull(query: CountResult): Promise<number | null> {
  try {
    const { count, error } = await query;
    if (error) throw error;
    return count ?? 0;
  } catch (error) {
    console.error("Could not count waiting work", error);
    return null;
  }
}

/** What is waiting for an administrator. The caller must have verified the administrator. */
export async function getWorkload(adminUserId: string): Promise<Workload> {
  const admin = createAdminClient();
  const count = (table: string) => admin.from(table).select("id", { count: "exact", head: true });
  const [unreadEmails, unassignedCases, myCases, openReports, lessonFeedback] = await Promise.all([
    countOrNull(count("support_inbound_emails").is("read_at", null)),
    countOrNull(count("support_cases").in("status", SUPPORT_CASE_ACTIVE_STATUSES).is("assignee_user_id", null)),
    countOrNull(count("support_cases").in("status", SUPPORT_CASE_ACTIVE_STATUSES).eq("assignee_user_id", adminUserId)),
    countOrNull(count("website_reports").eq("status", "open")),
    countOrNull(count("lesson_feedback").eq("is_resolved", false)),
  ]);
  return { unreadEmails, unassignedCases, myCases, openReports, lessonFeedback };
}
