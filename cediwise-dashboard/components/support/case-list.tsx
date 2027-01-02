import { CasePriorityBadge, CaseStatusBadge } from "@/components/support/case-badges";
import { CaseQuickActions } from "@/components/support/case-quick-actions";
import type { SupportCaseRecord } from "@/lib/actions/support-cases";
import { SUPPORT_CASE_REASON_LABELS } from "@/lib/support-cases/constants";
import { formatAge } from "@/lib/utils/format-age";
import Link from "next/link";

export function caseTitle(item: SupportCaseRecord) {
  return item.linkedUser?.name || item.contact_name || item.linkedUser?.email || item.contact_email
    || (item.feedback_id ? "App feedback" : item.website_report_id ? "Website report" : "Customer removed");
}

export function CaseList({ cases, viewerId }: { cases: SupportCaseRecord[]; viewerId: string }) {
  return (
    <ul className="divide-y">
      {cases.map((item) => {
        const title = caseTitle(item);
        const assignee = item.assignee_user_id === viewerId ? "you" : item.assignee?.name || item.assignee?.email || (item.assignee_user_id ? "Former admin" : null);
        return (
          <li key={item.id} className="relative flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-muted/60">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Link
                  href={`/support-cases/${item.id}`}
                  className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                >
                  {title}
                </Link>
                {item.priority === "high" || item.priority === "urgent" ? <CasePriorityBadge priority={item.priority} /> : null}
                <CaseStatusBadge status={item.status} />
              </div>
              <p className="mt-0.5 truncate text-sm text-muted-foreground">
                {SUPPORT_CASE_REASON_LABELS[item.reason_code]} · {assignee ? `with ${assignee}` : "nobody has taken it"} · opened {formatAge(item.created_at)}
              </p>
            </div>
            {/* Above the link that covers the row. */}
            <div className="relative z-10"><CaseQuickActions supportCase={item} label={title} /></div>
          </li>
        );
      })}
    </ul>
  );
}
