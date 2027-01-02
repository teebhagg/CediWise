import { StatCard } from "@/components/dashboard/stat-card";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Suspense } from "react";
import {
  fetchSubscriptionMetrics,
  fetchSubscriptionActivityLog,
} from "@/lib/actions/subscriptions";
import { fetchSubscriptionJanitorStatus } from "@/lib/actions/subscription-janitor";
import type { SubscriptionJanitorStatus } from "@/lib/subscription-janitor-status";
import { ActivityTable } from "./activity-table";

export default async function SubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; perPage?: string; eventType?: string }>;
}) {
  const { page: pageStr, perPage: perPageStr, eventType } = await searchParams;
  const page = Math.max(1, parseInt(pageStr ?? "1", 10) || 1);
  const perPage = Math.max(1, parseInt(perPageStr ?? "20", 10) || 20);

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">
          Subscriptions
        </h1>
        <p className="mt-1 text-muted-foreground">
          Revenue, trials and plan changes.
        </p>
      </header>

      {/* Revenue Summary */}
      <section>
        <h2 className="mb-4 text-base font-semibold tracking-tight text-foreground">
          Revenue summary
        </h2>
        <Suspense fallback={<RevenueSummarySkeleton />}>
          <SubscriptionRevenueSummary />
        </Suspense>
      </section>

      <section>
        <Suspense fallback={<JanitorStatusFallback />}>
          <SubscriptionJanitorStatus />
        </Suspense>
      </section>

      {/* Activity Log */}
      <section>
        <Card className="overflow-hidden">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Plan changes</CardTitle>
            <CardDescription>
              Trials, upgrades, renewals and cancellations, newest first.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<TableSkeleton />}>
              <ActivityTableWrapper
                page={page}
                perPage={perPage}
                eventType={eventType}
              />
            </Suspense>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

async function SubscriptionJanitorStatus() {
  const status = await fetchSubscriptionJanitorStatus();
  const lastSuccessLabel = status.lastSuccessAt
    ? new Date(status.lastSuccessAt).toLocaleString("en-GH", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Africa/Accra",
      })
    : "No successful runs recorded";

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Daily subscription check</CardTitle>
        <CardDescription>
          Runs every day to end trials, cancellations and grace periods on time.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!status.available ? (
          <p className="text-sm text-muted-foreground" role="status">
            Run monitoring is unavailable. Confirm the heartbeat migration and service-role access.
          </p>
        ) : (
          <>
            <p className="text-sm">
              <span className="font-medium">Last successful run:</span> {lastSuccessLabel}
            </p>
            {status.latestRun ? (
              <p className="text-sm text-muted-foreground">
                Latest attempt: {status.latestRun.mode.replace("_", " ")} · {status.latestRun.status} ·{" "}
                {new Date(status.latestRun.started_at).toLocaleString("en-GH", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: "Africa/Accra",
                })}
              </p>
            ) : null}
            {status.stale ? (
              <p
                className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                No check has finished in the last 24 hours, so some plans may be out of date. Look at the Supabase schedule and function logs.
              </p>
            ) : null}
            {status.latestRun && ["failed", "incomplete", "running"].includes(status.latestRun.status) ? (
              <p
                className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                The latest check is {status.latestRun.status}. Failures: cadence {status.latestRun.cadence_failure_count}, cancellation {status.latestRun.cancellation_failure_count}, MoMo grace {status.latestRun.momo_grace_failure_count}, grace expiry {status.latestRun.grace_expiry_failure_count}, trial expiry {status.latestRun.trial_expiry_failure_count}. Trial payment reviews: {status.latestRun.trial_payment_review_count}. Review before enabling writes.
              </p>
            ) : null}
            {status.trialPaymentReviews.length > 0 ? (
              <div className="rounded-md border border-warning/30 bg-warning/10 px-3 py-3 text-sm" role="alert">
                <p className="font-medium">
                  {status.trialPaymentReviews.length} trial payment{status.trialPaymentReviews.length === 1 ? "" : "s"} need reconciliation.
                </p>
                <ul className="mt-2 space-y-1">
                  {status.trialPaymentReviews.map((review) => (
                    <li key={review.user_id}>
                      <a className="underline underline-offset-2" href={`/users/${encodeURIComponent(review.user_id)}`}>
                        Review subscriber {review.user_id}
                      </a>
                      {" · "}{review.pending_tier.toUpperCase()} {review.billing_cycle ?? "cycle unknown"}
                      {" · trial ended "}{new Date(review.trial_ends_at).toLocaleDateString("en-GH", { timeZone: "Africa/Accra" })}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function JanitorStatusFallback() {
  return (
    <Card>
      <CardContent className="py-6 text-sm text-muted-foreground">
        Loading the daily subscription check…
      </CardContent>
    </Card>
  );
}

async function SubscriptionRevenueSummary() {
  const metrics = await fetchSubscriptionMetrics();
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard
        title="Monthly recurring revenue"
        value={`GHS ${metrics.mrr.toLocaleString("en-GH", { minimumFractionDigits: 2 })}`}
        description={metrics.mrrIncomplete ? "Incomplete or estimated: revenue data could not be fully verified" : "From paid plans"}
        variant="primary"
      />
      <StatCard
        title="Paid active"
        value={metrics.paidActiveCount}
        description="Budget + SME"
        variant="primary"
      />
      <StatCard
        title="On trial"
        value={metrics.trialCount}
        description="Trial users"
      />
      <StatCard
        title="Trials ending soon"
        value={metrics.trialsExpiringSoonCount}
        description="Next 5 days"
      />
    </div>
  );
}

async function ActivityTableWrapper({
  page,
  perPage,
  eventType,
}: {
  page: number;
  perPage: number;
  eventType?: string;
}) {
  const { entries, total } = await fetchSubscriptionActivityLog(
    page,
    perPage,
    eventType
  );
  return (
    <ActivityTable
      entries={entries}
      total={total}
      page={page}
      perPage={perPage}
      eventTypeFilter={eventType}
    />
  );
}

function RevenueSummarySkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {[1, 2, 3, 4].map((i) => (
        <Card key={i}>
          <CardContent className="pt-6">
            <div className="h-4 w-24 animate-pulse rounded bg-muted" />
            <div className="mt-2 h-8 w-20 animate-pulse rounded bg-muted" />
            <div className="mt-1 h-3 w-28 animate-pulse rounded bg-muted" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function TableSkeleton() {
  return (
    <div className="space-y-3">
      <div className="h-9 w-[200px] animate-pulse rounded bg-muted" />
      <div className="rounded-lg border overflow-hidden">
        <div className="h-10 bg-muted/50" />
        {[1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className="flex h-14 items-center gap-4 border-t px-4"
          >
            <div className="h-4 w-32 animate-pulse rounded bg-muted" />
            <div className="h-4 w-20 animate-pulse rounded bg-muted" />
            <div className="h-4 w-16 animate-pulse rounded bg-muted" />
            <div className="h-4 w-24 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
