"use client";

import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RECENT_DAYS, type AppVersionUsage } from "@/lib/app-version-usage";
import Link from "next/link";

export function VersionUsage({ usage }: { usage: AppVersionUsage }) {
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <CardTitle>Versions in use</CardTitle>
          <CardDescription>
            {usage.outdated} of {usage.total} active devices are on an older version. {usage.outdatedSeenRecently} of
            those opened the app in the last {RECENT_DAYS} days.
          </CardDescription>
        </div>
        {usage.outdated > 0 ? (
          <Link href="/announcements?audience=outdated" className={buttonVariants()}>Send update reminder</Link>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        {usage.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No active devices registered yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="py-2 pr-4 font-medium">Version</th>
                  <th scope="col" className="py-2 pr-4 font-medium">iOS</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Android</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Opened in {RECENT_DAYS} days</th>
                  <th scope="col" className="py-2 font-medium">Needs update</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {usage.rows.map((row) => (
                  <tr key={row.version} className="border-b last:border-0">
                    <th scope="row" className="py-2 pr-4 text-left font-medium">{row.version}</th>
                    <td className="py-2 pr-4">{row.ios}</td>
                    <td className="py-2 pr-4">{row.android}</td>
                    <td className="py-2 pr-4">{row.seenRecently}</td>
                    <td className="py-2">{row.outdated || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Counts devices registered for push notifications, so people who never allowed notifications are not included.
          A device can stay here after the app is removed, until the result of a push to it is collected.
        </p>
      </CardContent>
    </Card>
  );
}
