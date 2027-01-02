import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { TimelineItem } from "@/lib/data/customer-timeline";
import { formatAccraTime } from "@/lib/emails/labels";
import Link from "next/link";

export function CustomerTimeline({ timeline }: { timeline: { items: TimelineItem[]; hasMore: boolean } | null }) {
  const { items, hasMore } = timeline ?? { items: [], hasMore: false };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Customer history</CardTitle>
        <CardDescription>
          Emails, SMS and push messages sent to this customer, plus their app updates, feedback, website reports and support cases.
          {hasMore ? " Showing the latest 50." : ""}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!timeline ? (
          <p role="alert" className="text-sm text-destructive">The history could not be loaded. Refresh the page to try again.</p>
        ) : items.length === 0 ? <p className="text-sm text-muted-foreground">Nothing recorded for this customer yet.</p> : (
          <ol className="max-h-96 space-y-3 overflow-y-auto" tabIndex={0} aria-label="Customer history">
            {items.map((item) => (
              <li key={item.key} className="flex flex-wrap items-start gap-x-3 gap-y-1 border-b pb-3 last:border-0">
                <Badge variant="outline" className="shrink-0">{item.kind}</Badge>
                <div className="min-w-0 flex-1">
                  {item.href
                    ? <Link href={item.href} className="line-clamp-2 break-words text-sm font-medium underline underline-offset-4">{item.title}</Link>
                    : <p className="line-clamp-2 break-words text-sm font-medium">{item.title}</p>}
                  <p className="text-xs text-muted-foreground">{item.detail} · {formatAccraTime(item.at)}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
