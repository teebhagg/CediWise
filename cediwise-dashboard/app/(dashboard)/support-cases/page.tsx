import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { listSupportCaseAssignees, listSupportCases } from "@/lib/actions/support-cases";
import { SUPPORT_CASE_STATUSES } from "@/lib/support-cases/constants";
import { SupportCasesTable } from "./support-cases-table";

type SearchParams = Record<string, string | undefined>;

function parsePositiveInt(value: string | undefined, fallback: number) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export default async function SupportCasesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const page = parsePositiveInt(params.page, 1);
  const requestedPerPage = parsePositiveInt(params.perPage, 20);
  const perPage = [10, 20, 50, 100].includes(requestedPerPage) ? requestedPerPage : 20;
  const status = SUPPORT_CASE_STATUSES.find((value) => value === params.status);
  const [result, assignees] = await Promise.all([
    listSupportCases(page, perPage, status),
    listSupportCaseAssignees(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Support cases</h1>
        <p className="text-muted-foreground">Track linked user issues, assignments, status, and reason-coded history.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Open a case</CardTitle>
          <CardDescription>Link a case to a user or an existing feedback/report record. Open a case below to reply or add a note.</CardDescription>
        </CardHeader>
        <CardContent>
          <SupportCasesTable
            cases={result.data}
            total={result.total}
            page={page}
            perPage={perPage}
            status={status}
            assignees={assignees}
            initialUserId={params.userId}
            initialFeedbackId={params.feedbackId}
            initialWebsiteReportId={params.websiteReportId}
          />
        </CardContent>
      </Card>
    </div>
  );
}
