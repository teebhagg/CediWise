import { InboundAttachments, InboundWarnings } from "@/components/support/inbound-message";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button-variants";
import { LinkTabs } from "@/components/ui/link-tabs";
import { PageLinks } from "@/components/ui/page-links";
import { listInboundEmails } from "@/lib/actions/inbox";
import { formatAccraTime } from "@/lib/emails/labels";
import { cn } from "@/lib/utils";
import { formatAge } from "@/lib/utils/format-age";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MarkAllRead, ReadToggle } from "./read-toggle";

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
  const unreadIds = data.filter((email) => !email.read_at).map((email) => email.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Inbox</h1>
          <p className="text-muted-foreground">Emails from customers. Each one is filed under a support case.</p>
        </div>
        {unreadIds.length > 0 ? <MarkAllRead ids={unreadIds} /> : null}
      </div>
      <Card className="gap-0 py-0">
        <LinkTabs
          label="Inbox views"
          tabs={[
            { label: "All", href: href(1, false), active: !unreadOnly },
            { label: "Unread", href: href(1, true), active: unreadOnly },
          ]}
        />
        {data.length === 0 ? (
          <p className="px-5 py-16 text-center text-sm text-muted-foreground">{unreadOnly ? "You have read everything." : "No customer emails yet."}</p>
        ) : (
          <ul className="divide-y">
            {data.map((email) => {
              const sender = email.from_name || email.from_email;
              return (
                <li key={email.id} className={cn("flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-4", !email.read_at && "bg-accent/40")}>
                  <span className={cn("grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold", email.read_at ? "bg-muted text-muted-foreground" : "bg-primary text-primary-foreground")} aria-hidden="true">
                    {sender.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1 basis-60">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className={cn("text-sm", !email.read_at && "font-semibold")}>{sender}</span>
                      {!email.read_at ? <span className="sr-only">Unread</span> : null}
                      <span className="text-xs text-muted-foreground" title={formatAccraTime(email.received_at)}>{formatAge(email.received_at)}</span>
                      <InboundWarnings email={email} />
                    </div>
                    <p className={cn("mt-0.5 break-words text-sm", !email.read_at && "font-medium")}>{email.subject}</p>
                    <p className="mt-0.5 line-clamp-2 max-w-3xl break-words text-sm text-muted-foreground">{email.body_text || "(No text)"}</p>
                    <InboundAttachments email={email} />
                    {email.from_name ? <p className="mt-1 text-xs break-all text-muted-foreground">{email.from_email}</p> : null}
                  </div>
                  <div className="flex items-start gap-1.5">
                    <ReadToggle id={email.id} unread={!email.read_at} />
                    {email.case_id ? (
                      <Link href={`/support-cases/${email.case_id}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))} aria-label={`Read and reply: ${sender}, ${email.subject}`}>Read and reply</Link>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <PageLinks page={page} pageCount={pageCount} href={href} label="Inbox pages" />
      </Card>
    </div>
  );
}
