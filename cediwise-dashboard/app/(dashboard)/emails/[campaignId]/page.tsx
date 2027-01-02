import { EmailComposerDialog } from "@/components/emails/email-composer-dialog";
import { EmailPreview } from "@/components/emails/email-preview";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getEmailCampaignDetail, listCampaignContacts } from "@/lib/actions/emails";
import { deliveryProblem, deliveryStatusLabel, emailStatusLabel, formatAccraTime, formatResumeTime } from "@/lib/emails/labels";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CampaignActions } from "./campaign-actions";

const PER_PAGE = 50;

export default async function EmailDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ campaignId: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const [{ campaignId }, query] = await Promise.all([params, searchParams]);
  const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
  const detail = await getEmailCampaignDetail(campaignId, page, PER_PAGE);
  if (!detail) notFound();
  const { campaign, recipients, counts, total } = detail;
  const contacts = campaign.audience_type === "newsletter" ? [] : await listCampaignContacts(campaignId);
  const pageCount = Math.max(1, Math.ceil(total / PER_PAGE));
  const metrics: Array<[string, number]> = [
    ["Pending", counts.pending],
    ["Sent", counts.sent],
    ["Failed", counts.failed],
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{campaign.subject}</h1>
          <p className="text-muted-foreground">
            {emailStatusLabel(campaign.status)} · created {formatAccraTime(campaign.created_at)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <CampaignActions campaignId={campaign.id} status={campaign.status} pending={counts.pending} retryable={counts.retryable} paused={campaign.paused_for_limit} />
          {contacts.length > 0 ? (
            <EmailComposerDialog
              triggerLabel={contacts.length === 1 ? "Email this person again" : "Email these people again"}
              triggerSize="default"
              recipients={contacts}
              lockedRecipients
              audienceType={contacts.length === 1 ? "single" : "selected_users"}
              source="emails_section"
              title="Email the same people"
              description="Writes a new email. People whose address bounced or who marked the last one as spam are left out."
            />
          ) : null}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Delivery</CardTitle>
          <CardDescription>“Sent” means the email provider accepted it. It does not confirm the person received or opened it. “Failed” includes bounces and people who can’t be emailed; the reason is in the list below.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          {metrics.map(([label, value]) => (
            <div key={label}>
              <div className="text-sm text-muted-foreground">{label}</div>
              <div className="text-xl font-semibold tabular-nums">{value}</div>
            </div>
          ))}
          {campaign.paused_for_limit && campaign.resume_at ? (
            <p className="text-sm sm:col-span-3">
              The daily email limit was reached. The other {counts.pending.toLocaleString("en-GB")} continue by themselves on {formatResumeTime(campaign.resume_at)}.
            </p>
          ) : null}
          {campaign.error_message ? (
            <p className="break-words text-sm text-destructive sm:col-span-3">{campaign.error_message}</p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Email content</CardTitle>
          <CardDescription>The greeting and sign-off are added when the email is sent.</CardDescription>
        </CardHeader>
        <CardContent>
          {campaign.message_body_html ? (
            <EmailPreview
              subject={campaign.subject}
              html={campaign.message_body_html}
              ctaLabel={campaign.cta_label}
              ctaUrl={campaign.cta_url}
              newsletter={campaign.audience_type === "newsletter"}
              date={campaign.created_at}
            />
          ) : (
            <p className="whitespace-pre-wrap text-sm">{campaign.message_body}</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recipients</CardTitle>
          <CardDescription>{total.toLocaleString("en-GB")} in total</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="h-10 px-4 text-left font-medium">Name</th>
                  <th className="h-10 px-4 text-left font-medium">Email</th>
                  <th className="h-10 px-4 text-left font-medium">Status</th>
                  <th className="h-10 px-4 text-left font-medium">Sent</th>
                  <th className="h-10 px-4 text-left font-medium">Problem</th>
                </tr>
              </thead>
              <tbody>
                {recipients.length === 0 ? (
                  <tr><td colSpan={5} className="h-24 px-4 text-center text-muted-foreground">No recipients on this page.</td></tr>
                ) : recipients.map((recipient) => (
                  <tr key={recipient.id} className="border-b last:border-0">
                    <td className="px-4 py-3">
                      {recipient.user_id ? (
                        <Link className="underline underline-offset-4" href={`/users/${recipient.user_id}`}>
                          {recipient.recipient_name || "View profile"}
                        </Link>
                      ) : recipient.recipient_name || "—"}
                    </td>
                    <td className="px-4 py-3">{recipient.email}</td>
                    <td className="px-4 py-3">
                      <Badge variant={recipient.delivery_status === "sent" ? "success" : recipient.delivery_status === "queued" ? "warning" : "destructive"}>
                        {deliveryStatusLabel(recipient.delivery_status)}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                      {recipient.sent_at ? formatAccraTime(recipient.sent_at) : "—"}
                    </td>
                    <td className="max-w-sm break-words px-4 py-3 text-xs text-muted-foreground">{deliveryProblem(recipient) ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pageCount > 1 ? (
            <nav className="mt-4 flex items-center justify-between text-sm" aria-label="Recipient pages">
              {page > 1 ? <Link className="underline underline-offset-4" href={`/emails/${campaignId}?page=${page - 1}`}>Previous</Link> : <span />}
              <span>Page {page} of {pageCount}</span>
              {page < pageCount ? <Link className="underline underline-offset-4" href={`/emails/${campaignId}?page=${page + 1}`}>Next</Link> : <span />}
            </nav>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
