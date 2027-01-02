import { InboundAttachments, InboundWarnings } from "@/components/support/inbound-message";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { listInboundEmails } from "@/lib/actions/inbox";
import { formatAccraTime } from "@/lib/emails/labels";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ReadToggle } from "./read-toggle";

const PER_PAGE = 25;

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ page?: string; show?: string }> }) {
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const unreadOnly = params.show === "unread";
  const { data, total } = await listInboundEmails(page, PER_PAGE, unreadOnly);
  const pageCount = Math.max(1, Math.ceil(total / PER_PAGE));
  const href = (next: number, unread = unreadOnly) => `/inbox?page=${next}${unread ? "&show=unread" : ""}`;
  // Marking the last message on a page as read can leave that page past the end.
  if (page > pageCount) redirect(href(pageCount));
  const tab = (active: boolean) => active ? "font-medium" : "text-muted-foreground underline underline-offset-4";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Inbox</h1>
        <p className="text-muted-foreground">Emails from customers. Each one is filed under a support case.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Customer emails</CardTitle>
          <CardDescription className="flex gap-4">
            <Link href={href(1, false)} aria-current={!unreadOnly ? "true" : undefined} className={tab(!unreadOnly)}>All</Link>
            <Link href={href(1, true)} aria-current={unreadOnly ? "true" : undefined} className={tab(unreadOnly)}>Unread</Link>
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{unreadOnly ? "Nothing unread." : "No customer emails yet."}</p>
          ) : (
            <ul>
              {data.map((email) => (
                <li key={email.id} className="flex items-start justify-between gap-3 border-b py-4 last:border-0">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {!email.read_at ? <Badge>New</Badge> : null}
                      <span className={email.read_at ? "text-sm" : "text-sm font-semibold"}>{email.from_name || email.from_email}</span>
                      <InboundWarnings email={email} />
                    </div>
                    {email.case_id ? (
                      <Link href={`/support-cases/${email.case_id}`} className="mt-1 block break-words text-sm font-medium underline underline-offset-4">{email.subject}</Link>
                    ) : (
                      <p className="mt-1 break-words text-sm font-medium">{email.subject}</p>
                    )}
                    <p className="line-clamp-2 break-words text-sm text-muted-foreground">{email.body_text || "(No text)"}</p>
                    <InboundAttachments email={email} />
                    <p className="mt-1 text-xs text-muted-foreground">{email.from_email} · {formatAccraTime(email.received_at)}</p>
                  </div>
                  <ReadToggle id={email.id} unread={!email.read_at} />
                </li>
              ))}
            </ul>
          )}
          {pageCount > 1 ? (
            <nav className="mt-4 flex items-center justify-between text-sm" aria-label="Inbox pages">
              {page > 1 ? <Link className="underline underline-offset-4" href={href(page - 1)}>Previous</Link> : <span />}
              <span>Page {page} of {pageCount}</span>
              {page < pageCount ? <Link className="underline underline-offset-4" href={href(page + 1)}>Next</Link> : <span />}
            </nav>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
