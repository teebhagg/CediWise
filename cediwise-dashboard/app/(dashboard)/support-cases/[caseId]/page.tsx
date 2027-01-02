import { EmailComposerDialog } from "@/components/emails/email-composer-dialog";
import { InboundAttachments, InboundWarnings } from "@/components/support/inbound-message";
import { MarkRead } from "@/components/support/mark-read";
import { CasePriorityBadge, CaseStatusBadge } from "@/components/support/case-badges";
import { CaseQuickActions } from "@/components/support/case-quick-actions";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getSupportCaseDetail, listSupportCaseAssignees } from "@/lib/actions/support-cases";
import { campaignStatusLabel, formatAccraTime } from "@/lib/emails/labels";
import { SUPPORT_CASE_REASON_LABELS } from "@/lib/support-cases/constants";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CaseControls } from "./case-controls";
import { NoteForm } from "./note-form";

export default async function SupportCasePage({ params, searchParams }: {
  params: Promise<{ caseId: string }>;
  searchParams: Promise<{ before?: string }>;
}) {
  const { caseId } = await params;
  const { before } = await searchParams;
  const [detail, assignees] = await Promise.all([getSupportCaseDetail(caseId, before), listSupportCaseAssignees()]);
  if (!detail) notFound();
  const { supportCase, replyTo, blockedReason, original, notes, emails, received, olderBefore } = detail;
  const conversation = [
    ...received.map((email) => ({ at: email.received_at, received: email, sent: null })),
    ...emails.map((email) => ({ at: email.created_at, received: null, sent: email })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const lastSubject = received.find((email) => !email.is_automatic)?.subject;
  const replySubject = lastSubject
    ? (/^re:/i.test(lastSubject) ? lastSubject : `Re: ${lastSubject}`).slice(0, 160)
    : undefined;
  const customer = replyTo?.name || supportCase.linkedUser?.name || supportCase.contact_name || replyTo?.email || "Customer";

  return (
    <div className="space-y-6">
      <MarkRead ids={received.filter((email) => !email.read_at).map((email) => email.id)} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{customer}</h1>
          <p className="text-muted-foreground">
            {SUPPORT_CASE_REASON_LABELS[supportCase.reason_code]} · opened {formatAccraTime(supportCase.created_at)}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <CaseStatusBadge status={supportCase.status} />
            <CasePriorityBadge priority={supportCase.priority} />
            <Badge variant="outline">{supportCase.assignee?.name || supportCase.assignee?.email || (supportCase.assignee_user_id ? "Former admin" : "Nobody has taken it")}</Badge>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {supportCase.user_id ? (
            <Link className="text-sm underline underline-offset-4" href={`/users/${supportCase.user_id}`}>View customer</Link>
          ) : null}
          {before ? (
            // The subject of a reply comes from the customer's latest email, which is not on this page.
            <Link className="text-sm underline underline-offset-4" href={`/support-cases/${supportCase.id}`}>Back to the latest</Link>
          ) : blockedReason ? (
            <p className="max-w-xs text-sm text-destructive">{blockedReason}</p>
          ) : replyTo ? (
            <EmailComposerDialog
              triggerLabel="Reply by email"
              triggerVariant="default"
              triggerSize="default"
              audienceType="single"
              source="support_case"
              supportCaseId={supportCase.id}
              recipientLabel={[replyTo.name, replyTo.email].filter(Boolean).join(" · ")}
              initialTemplate="support_response"
              initialSubject={replySubject}
              title="Reply to customer"
              description="After the reply is sent, an open or in-progress case moves to waiting."
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              {supportCase.user_id ? "No email address. Contact them from their profile." : "No contact address left on this case."}
            </p>
          )}
          <CaseQuickActions supportCase={supportCase} label={customer} size="default" />
        </div>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-3">
        <div className="min-w-0 space-y-6 xl:col-span-2">
          {original ? (
            <Card>
              <CardHeader>
                <CardTitle>{original.kind === "feedback" ? "App feedback" : "Website report"}</CardTitle>
                <CardDescription>{formatAccraTime(original.created_at)}</CardDescription>
              </CardHeader>
              <CardContent><p className="whitespace-pre-wrap break-words text-sm">{original.message}</p></CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Conversation</CardTitle>
              <CardDescription>Emails to and from the customer, newest first.</CardDescription>
            </CardHeader>
            <CardContent>
              {conversation.length === 0 ? <p className="text-sm text-muted-foreground">{before || olderBefore ? "No emails on this page." : "No emails on this case yet."}</p> : (
                <ul className="space-y-4">
                  {conversation.map(({ at, received: inbound, sent }) => inbound ? (
                    <li key={inbound.id} className="mr-4 rounded-lg bg-muted p-3.5 sm:mr-12">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        From {inbound.from_name || customer}
                        <InboundWarnings email={inbound} />
                      </div>
                      <p className="break-words text-xs text-muted-foreground">
                        {inbound.from_other_address || !inbound.sender_verified ? `${inbound.from_email} · ` : ""}{inbound.subject} · {formatAccraTime(at)}
                      </p>
                      <p className="mt-2 whitespace-pre-wrap break-words text-sm">{inbound.body_text || "(No text)"}</p>
                      <InboundAttachments email={inbound} />
                    </li>
                  ) : sent ? (
                    <li key={sent.id} className="ml-4 rounded-lg bg-primary/10 p-3.5 sm:ml-12">
                      <p className="text-sm font-medium">CediWise</p>
                      <p className="text-xs text-muted-foreground">
                        <Link href={`/emails/${sent.id}`} className="underline underline-offset-4">{sent.subject}</Link> · {campaignStatusLabel(sent.status)} · {formatAccraTime(at)}
                      </p>
                      <p className="mt-2 whitespace-pre-wrap break-words text-sm">{sent.message_body_text}</p>
                    </li>
                  ) : null)}
                </ul>
              )}
            </CardContent>
          </Card>

          {olderBefore ? (
            <p className="text-center text-sm">
              <Link href={`/support-cases/${supportCase.id}?before=${encodeURIComponent(olderBefore)}`} className="underline underline-offset-4">Older emails and notes</Link>
            </p>
          ) : null}
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Case details</CardTitle></CardHeader>
            <CardContent>
              <CaseControls key={supportCase.updated_at} supportCase={supportCase} assignees={assignees} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Internal notes</CardTitle>
              <CardDescription>Only admins see these. Notes can&apos;t be edited, and are deleted with the customer&apos;s account or 12 months after the case closes.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {before ? null : <NoteForm caseId={supportCase.id} />}
              {notes.length === 0 ? <p className="text-sm text-muted-foreground">{before || olderBefore ? "No notes on this page." : "No notes yet."}</p> : (
                <ul className="space-y-4">
                  {notes.map((note) => (
                    <li key={note.id} className="border-b pb-4 last:border-0 last:pb-0">
                      <p className="whitespace-pre-wrap break-words text-sm">{note.body}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{note.author?.name || note.author?.email || "Former admin"} · {formatAccraTime(note.created_at)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
