import { QuickActionButton } from "@/components/quick-actions/quick-start";
import { CaseList } from "@/components/support/case-list";
import { Card } from "@/components/ui/card";
import { LinkTabs } from "@/components/ui/link-tabs";
import { PageLinks } from "@/components/ui/page-links";
import { listSupportCases } from "@/lib/actions/support-cases";
import { requireAdminActionUser } from "@/lib/admin-action-auth";
import { SUPPORT_CASE_STATUSES } from "@/lib/support-cases/constants";
import { redirect } from "next/navigation";
import { OpenLinkedCase } from "./open-linked-case";

const PER_PAGE = 20;

const VIEWS = [
  { label: "All open", query: "" },
  { label: "To take", query: "assignee=none" },
  { label: "Yours", query: "assignee=me" },
  { label: "Waiting on customer", query: "status=waiting" },
  { label: "Resolved", query: "status=resolved" },
  { label: "Closed", query: "status=closed" },
  { label: "Everything", query: "status=all" },
];

const EMPTY: Record<string, string> = {
  "": "No open cases. New customer emails open one automatically.",
  "assignee=none": "Every open case has someone on it.",
  "assignee=me": "You have no open cases. Take one from “To take”.",
};

export default async function SupportCasesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const user = await requireAdminActionUser();
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const assignee = params.assignee === "me" || params.assignee === "none" ? params.assignee : undefined;
  const status = SUPPORT_CASE_STATUSES.find((value) => value === params.status);
  const query = assignee ? `assignee=${assignee}` : status ? `status=${status}` : params.status === "all" ? "status=all" : "";
  const { data, total } = await listSupportCases(
    page,
    PER_PAGE,
    assignee ? "active" : status ?? (params.status === "all" ? undefined : "active"),
    { assignee },
  );
  const pageCount = Math.max(1, Math.ceil(total / PER_PAGE));
  const href = (next: number) => `/support-cases?${[query, `page=${next}`].filter(Boolean).join("&")}`;
  // Resolving the last case on a page can leave that page past the end.
  if (page > pageCount) redirect(href(pageCount));
  const linked = params.userId || params.feedbackId || params.websiteReportId;

  return (
    <div className="space-y-6">
      {linked ? <OpenLinkedCase userId={params.userId} feedbackId={params.feedbackId} websiteReportId={params.websiteReportId} /> : null}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Support cases</h1>
          <p className="text-muted-foreground">Everything customers need help with, and who is on it.</p>
        </div>
        <QuickActionButton action="case" variant="default" />
      </div>
      <Card className="gap-0 py-0">
        <LinkTabs
          label="Case views"
          tabs={VIEWS.map((view) => ({ label: view.label, active: view.query === query, href: view.query ? `/support-cases?${view.query}` : "/support-cases" }))}
        />
        {data.length === 0
          ? <p className="px-5 py-16 text-center text-sm text-muted-foreground">{EMPTY[query] ?? "No cases here."}</p>
          : <CaseList cases={data} viewerId={user.id} />}
        <PageLinks page={page} pageCount={pageCount} href={href} label="Case pages" />
      </Card>
    </div>
  );
}
