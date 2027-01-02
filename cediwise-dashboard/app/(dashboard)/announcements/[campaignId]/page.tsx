import { formatAccraTime } from "@/lib/emails/labels";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAnnouncementDeliveryReport } from "@/lib/actions/announcements";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckReceiptsButton } from "./check-receipts-button";
import { ResumePendingButton } from "./resume-pending-button";
import { shouldOfferAnnouncementResume } from "../../../../../supabase/functions/_shared/announcement-delivery";

export default async function AnnouncementReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ campaignId: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const [{ campaignId }, query] = await Promise.all([params, searchParams]);
  const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
  let report;
  try {
    report = await getAnnouncementDeliveryReport(campaignId, page, 50);
  } catch (error) {
    if (error instanceof Error && error.message === "Campaign was not found") notFound();
    throw error;
  }
  const campaign = report.campaign;
  const staleSending = report.recoverableStaleSending;
  const pageCount = Math.max(1, Math.ceil(report.total / report.perPage));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Campaign report</h1>
          <p className="text-muted-foreground">Apple or Google taking a message does not confirm that the phone displayed it.</p>
        </div>
        <Link href="/announcements" className="text-sm text-primary underline-offset-2 hover:underline">Back to announcements</Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{campaign.title}</CardTitle>
          <CardDescription>{campaign.audience_type.replaceAll("_", " ")} · {campaign.status}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Eligible users" value={campaign.recipient_user_count} />
          <Metric label="Devices snapshotted" value={campaign.eligible_device_count} />
          <Metric label="Excluded users / devices" value={`${campaign.excluded_user_count} / ${campaign.excluded_device_count}`} />
          <Metric label="Provider accepted" value={campaign.success_count} />
          <Metric label="Taken by Apple or Google" value={report.receipts.ok} />
          <Metric label="Refused by Apple or Google" value={report.receipts.failed} />
          <Metric label="Attempted" value={campaign.attempted_count} />
          <Metric label="Failed / rejected" value={campaign.failure_count} />
          <Metric label="Skipped after preview" value={campaign.skipped_count} />
          <Metric label="Unknown provider outcome" value={campaign.unknown_count} />
          <Metric label="Unsent pending devices" value={report.pendingCount} />
          {shouldOfferAnnouncementResume(campaign.status, report.pendingCount, staleSending) ? (
            <div className="sm:col-span-2 lg:col-span-4">
              <ResumePendingButton campaignId={campaign.id} />
              <p className="mt-2 text-xs text-muted-foreground">{staleSending ? "The worker has been inactive for over 15 minutes. Recover it to mark in-flight outcomes unknown and resume only pending devices." : "Only records still marked pending are resumed. Accepted and unknown provider outcomes are never resent."}</p>
            </div>
          ) : null}
          {report.receipts.ready > 0 ? (
            <div className="sm:col-span-2 lg:col-span-4">
              <CheckReceiptsButton />
              <p className="mt-2 text-xs text-muted-foreground">Delivery results not collected yet: {report.receipts.ready}. Expo deletes them 24 hours after sending.</p>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Device outcomes</CardTitle>
          <CardDescription>{report.total} saved delivery records. Expo tokens and raw provider responses are not shown.</CardDescription>
        </CardHeader>
        <CardContent>
          {report.deliveries.length === 0 ? (
            <p className="text-sm text-muted-foreground">No device delivery records are available for this campaign.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead><tr className="border-b bg-muted/50">
                  <th className="h-10 px-4 text-left font-medium">User ref</th>
                  <th className="h-10 px-4 text-left font-medium">Device</th>
                  <th className="h-10 px-4 text-left font-medium">Outcome</th>
                  <th className="h-10 px-4 text-left font-medium">Provider ticket</th>
                  <th className="h-10 px-4 text-left font-medium">Error code</th>
                  <th className="h-10 px-4 text-left font-medium">Attempts</th>
                  <th className="h-10 px-4 text-left font-medium">Updated</th>
                </tr></thead>
                <tbody>
                  {report.deliveries.map((delivery) => (
                    <tr key={delivery.id} className="border-b last:border-0">
                      <td className="px-4 py-3 font-mono text-xs">{delivery.userReference}</td>
                      <td className="px-4 py-3">{delivery.platform}{delivery.appVersion ? ` · ${delivery.appVersion}` : ""}</td>
                      <td className="px-4 py-3">{displayOutcome(delivery.status, delivery.receiptStatus)}</td>
                      <td className="px-4 py-3 font-mono text-xs">{delivery.providerTicketId ?? "—"}</td>
                      <td className="px-4 py-3 font-mono text-xs">{delivery.errorCode ?? delivery.receiptErrorCode ?? "—"}</td>
                      <td className="px-4 py-3">{delivery.attemptCount}</td>
                      <td className="px-4 py-3 text-muted-foreground">{delivery.updatedAt ? formatAccraTime(delivery.updatedAt) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {report.total > report.perPage && (
            <nav className="mt-4 flex items-center justify-between text-sm" aria-label="Delivery report pages">
              {page > 1 ? <Link className="text-primary underline-offset-2 hover:underline" href={`/announcements/${campaignId}?page=${page - 1}`}>Previous</Link> : <span />}
              <span>Page {page} of {pageCount}</span>
              {page < pageCount ? <Link className="text-primary underline-offset-2 hover:underline" href={`/announcements/${campaignId}?page=${page + 1}`}>Next</Link> : <span />}
            </nav>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return <div><div className="text-sm text-muted-foreground">{label}</div><div className="text-xl font-semibold">{value}</div></div>;
}

function displayOutcome(status: string, receipt: "ok" | "error" | null) {
  if (receipt === "ok") return "Taken by Apple or Google";
  if (receipt === "error") return "Refused by Apple or Google";
  switch (status) {
    case "accepted": return "Provider accepted";
    case "rejected": return "Rejected";
    case "skipped": return "Skipped";
    case "unknown": return "Unknown outcome";
    case "sending": return "Sending";
    case "pending": return "Pending";
    case "success": return "Provider accepted (legacy)";
    case "error": return "Legacy error";
    default: return status;
  }
}
