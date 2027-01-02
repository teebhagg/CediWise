import { RangeToggle } from "@/components/dashboard/range-toggle";
import { RecentUsersTable } from "@/components/dashboard/recent-users-table";
import { DailyChart } from "@/components/dashboard/simple-charts";
import { SplitBar } from "@/components/dashboard/split-bar";
import { QuickStart } from "@/components/quick-actions/quick-start";
import { CaseList } from "@/components/support/case-list";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchCompletionsByDay, fetchRecentUsers, fetchRegistrationsByDay } from "@/lib/actions/dashboard";
import { listInboundEmails } from "@/lib/actions/inbox";
import { fetchSubscriptionActivityByDay } from "@/lib/actions/subscriptions";
import { listSupportQueue } from "@/lib/actions/support-cases";
import { requireAdminActionUser } from "@/lib/admin-action-auth";
import { getCachedSubscriptionMetrics } from "@/lib/data/dashboard-metrics";
import { getDashboardUserStatsOrNull } from "@/lib/data/dashboard-user-stats";
import { getWorkload } from "@/lib/data/workload";
import { cn } from "@/lib/utils";
import { formatAge } from "@/lib/utils/format-age";
import Link from "next/link";
import { Suspense } from "react";

const RANGES = {
  week: { days: 7, label: "last 7 days" },
  month: { days: 30, label: "last 30 days" },
  year: { days: 365, label: "last 365 days" },
} as const;

const number = (value: number) => value.toLocaleString("en-GB");
const cedis = (value: number) => `GHS ${value.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { range: requested } = await searchParams;
  const range = requested === "week" || requested === "year" ? requested : "month";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Suspense fallback={<Skeleton className="h-14 w-72" />}>
          <Greeting />
        </Suspense>
        <QuickStart />
      </div>

      <Suspense fallback={<Skeleton className="h-24 rounded-xl" />}>
        <WaitingWork />
      </Suspense>

      <div className="grid items-start gap-6 xl:grid-cols-5">
        <Card className="gap-0 py-0 xl:col-span-3">
          <PanelHeader title="Next to handle" description="Most urgent first, then the longest waiting" href="/support-cases" link="All cases" />
          <Suspense fallback={<ListSkeleton rows={4} />}>
            <SupportQueue />
          </Suspense>
        </Card>
        <Card className="gap-0 py-0 xl:col-span-2">
          <PanelHeader title="Unread emails" description="Customers waiting for an answer" href="/inbox" link="Inbox" />
          <Suspense fallback={<ListSkeleton rows={3} />}>
            <UnreadEmails />
          </Suspense>
        </Card>
      </div>

      <section aria-labelledby="growth-heading" className="grid overflow-hidden rounded-xl bg-card ring-1 ring-border lg:grid-cols-3">
        <div className="bg-hero p-6 text-hero-foreground">
          <Suspense fallback={<HeroSkeleton />}>
            <Revenue />
          </Suspense>
        </div>
        <div className="min-w-0 p-6 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 id="growth-heading" className="text-base font-semibold">Customers</h2>
            <Suspense fallback={<Skeleton className="h-9 w-52" />}><RangeToggle /></Suspense>
          </div>
          <Suspense fallback={<Skeleton className="mt-4 h-80" />}>
            <CustomerGrowth days={RANGES[range].days} label={RANGES[range].label} />
          </Suspense>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Account setup</CardTitle>
            <CardDescription>How far customers got after signing up</CardDescription>
          </CardHeader>
          <CardContent><Suspense fallback={<Skeleton className="h-40" />}><SetupProgress /></Suspense></CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Lessons completed</CardTitle>
            <CardDescription>Per day, {RANGES[range].label}</CardDescription>
          </CardHeader>
          <CardContent><Suspense fallback={<Skeleton className="h-40" />}><Completions days={RANGES[range].days} /></Suspense></CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Plan changes</CardTitle>
            <CardDescription>Trials, upgrades and cancellations per day, last 30 days</CardDescription>
          </CardHeader>
          <CardContent><Suspense fallback={<Skeleton className="h-40" />}><PlanChanges /></Suspense></CardContent>
        </Card>
      </div>

      <Card className="gap-0 py-0">
        <PanelHeader title="Newest customers" description="Say hello, or help them finish setting up" href="/users" link="All users" />
        <Suspense fallback={<ListSkeleton rows={5} />}>
          <NewestCustomers />
        </Suspense>
      </Card>
    </div>
  );
}

async function Greeting() {
  const user = await requireAdminActionUser();
  const name = [user.user_metadata?.full_name, user.user_metadata?.name].find((value): value is string => typeof value === "string" && !!value.trim());
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Africa/Accra" }).format(now));
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{greeting}{name ? `, ${name.trim().split(/\s+/)[0]}` : ""}</h1>
      <p className="text-muted-foreground">
        {now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Accra" })}
      </p>
    </div>
  );
}

async function WaitingWork() {
  const user = await requireAdminActionUser();
  const [work, subscriptions] = await Promise.all([getWorkload(user.id), getCachedSubscriptionMetrics()]);
  const items = [
    { label: "Unread emails", value: work.unreadEmails, href: "/inbox?show=unread" },
    { label: "Cases to take", value: work.unassignedCases, href: "/support-cases?assignee=none" },
    { label: "Your open cases", value: work.myCases, href: "/support-cases?assignee=me" },
    { label: "New website reports", value: work.openReports, href: "/reports?status=open" },
    { label: "Lesson feedback", value: work.lessonFeedback, href: "/learning-data/feedback" },
    { label: "Trials ending in 5 days", value: subscriptionsUnavailable(subscriptions) ? null : subscriptions.trialsExpiringSoonCount, href: "/users?subscriptionStatus=trial" },
  ];
  return (
    <nav aria-label="Work waiting" className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border ring-1 ring-border sm:grid-cols-3 xl:grid-cols-6">
      {items.map(({ label, value, href }) => (
        <Link key={label} href={href} className="bg-card px-5 py-4 outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
          <span className={cn("block text-2xl font-semibold tabular-nums", !value && "text-muted-foreground")}>
            {value === null ? "–" : number(value)}
          </span>
          <span className="mt-0.5 block text-sm text-muted-foreground">{value === null ? `${label}: not available` : label}</span>
        </Link>
      ))}
    </nav>
  );
}

async function SupportQueue() {
  const queue = await listSupportQueue().catch((error) => {
    console.error("Could not load the support queue", error);
    return null;
  });
  if (!queue) return <PanelMessage>The cases could not be loaded. Refresh the page to try again.</PanelMessage>;
  if (queue.data.length === 0) return <PanelMessage>No open cases. New customer emails open one automatically.</PanelMessage>;
  return <CaseList cases={queue.data} viewerId={queue.viewerId} />;
}

async function UnreadEmails() {
  const emails = await listInboundEmails(1, 4, true).catch((error) => {
    console.error("Could not load unread emails", error);
    return null;
  });
  if (!emails) return <PanelMessage>The emails could not be loaded. Refresh the page to try again.</PanelMessage>;
  if (emails.data.length === 0) return <PanelMessage>You have read everything.</PanelMessage>;
  return (
    <ul className="divide-y">
      {emails.data.map((email) => (
        <li key={email.id}>
          <Link
            href={email.case_id ? `/support-cases/${email.case_id}` : "/inbox"}
            className="block px-5 py-3.5 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <span className="flex items-baseline gap-3">
              <span className="truncate font-medium">{email.from_name || email.from_email}</span>
              <span className="ml-auto shrink-0 text-xs text-muted-foreground">{formatAge(email.received_at)}</span>
            </span>
            <span className="block truncate text-sm">{email.subject}</span>
            <span className="line-clamp-2 text-sm text-muted-foreground">{email.body_text || "(No text)"}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The metrics action answers a failed read with zeros and this flag, which must not look like real zeros. */
const subscriptionsUnavailable = (metrics: { totalSubscriptions: number; mrrIncomplete: boolean }) =>
  metrics.totalSubscriptions === 0 && metrics.mrrIncomplete;

async function Revenue() {
  const metrics = await getCachedSubscriptionMetrics();
  if (subscriptionsUnavailable(metrics)) {
    return <p className="text-sm text-hero-muted">Subscription figures are not available right now.</p>;
  }
  const unpriced = metrics.mrrIncomplete && metrics.mrr === 0;
  return (
    <div className="flex h-full flex-col gap-8">
      <div>
        <h2 className="text-sm text-hero-muted">Monthly recurring revenue</h2>
        <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums">{unpriced ? "Not available" : cedis(metrics.mrr)}</p>
        <p className="mt-2 text-sm text-hero-muted">
          {metrics.mrrIncomplete
            ? unpriced ? "The plan prices could not be loaded." : "Incomplete: some prices could not be checked."
            : `${cedis(metrics.projectedArr)} a year at this rate`}
        </p>
      </div>
      <div className="mt-auto">
        <p className="mb-3 text-sm text-hero-muted">
          {number(metrics.paidActiveCount)} paying, {number(metrics.trialCount)} on a trial
        </p>
        <SplitBar
          trackClassName="bg-hero-track"
          parts={[
            { name: "Free", value: metrics.freeCount, color: "oklch(0.78 0.03 165)" },
            { name: "Budget", value: metrics.budgetCount, color: "oklch(0.8 0.15 162)" },
            { name: "SME", value: metrics.smeCount, color: "oklch(0.83 0.14 85)" },
          ]}
        />
        <Link href="/subscriptions" className="mt-5 inline-block text-sm font-medium underline underline-offset-4">See subscriptions</Link>
      </div>
    </div>
  );
}

async function CustomerGrowth({ days, label }: { days: number; label: string }) {
  const [stats, data] = await Promise.all([getDashboardUserStatsOrNull(), fetchRegistrationsByDay(days)]);
  // A successful read has one entry per day, so empty means the read failed.
  if (!stats || data.length === 0) return <p className="py-24 text-center text-sm text-muted-foreground">Customer figures are not available right now.</p>;
  return (
    <>
      <dl className="mt-2 mb-5 flex flex-wrap gap-x-10 gap-y-3">
        <Figure label="Total" value={stats.totalUsers} />
        <Figure label="New this week" value={stats.newUsersThisWeek} previous={stats.newUsersPreviousWeek} period="the week before" />
        <Figure label="New in 30 days" value={stats.newUsersThisMonth} previous={stats.newUsersPreviousMonth} period="the 30 days before" />
      </dl>
      <p className="mb-2 text-sm text-muted-foreground">Sign-ups per day, {label}</p>
      <DailyChart data={data} label="Sign-ups" height={220} />
    </>
  );
}

function Figure({ label, value, previous, period }: { label: string; value: number; previous?: number; period?: string }) {
  const change = previous === undefined ? null : value - previous;
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{number(value)}</dd>
      {change !== null ? (
        <dd className={cn("text-xs", change > 0 ? "text-success" : change < 0 ? "text-warning" : "text-muted-foreground")}>
          {change === 0 ? `Same as ${period}` : `${number(Math.abs(change))} ${change > 0 ? "more" : "fewer"} than ${period}`}
        </dd>
      ) : null}
    </div>
  );
}

async function SetupProgress() {
  const stats = await getDashboardUserStatsOrNull();
  if (!stats) return <p className="text-sm text-muted-foreground">Not available right now.</p>;
  return (
    <>
      <SplitBar
        parts={[
          { name: "Finished setup", value: stats.setupCompletedCount, color: "var(--chart-1)" },
          { name: "Started, not finished", value: stats.usersWithProfiles - stats.setupCompletedCount, color: "var(--chart-2)" },
          { name: "No profile yet", value: stats.totalUsers - stats.usersWithProfiles, color: "var(--chart-3)" },
        ]}
      />
      <Link href="/users?profileStatus=incomplete" className="mt-5 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
        See who is stuck
      </Link>
    </>
  );
}

async function Completions({ days }: { days: number }) {
  const data = await fetchCompletionsByDay(days);
  if (data.length === 0) return <p className="text-sm text-muted-foreground">Not available right now.</p>;
  return <DailyChart data={data} label="Lessons completed" color="var(--chart-3)" height={170} />;
}

async function PlanChanges() {
  const data = await fetchSubscriptionActivityByDay(30);
  if (data.length === 0) return <p className="text-sm text-muted-foreground">Not available right now.</p>;
  return <DailyChart data={data} label="Plan changes" color="var(--chart-5)" height={170} />;
}

async function NewestCustomers() {
  return <RecentUsersTable users={await fetchRecentUsers(8)} />;
}

function PanelHeader({ title, description, href, link }: { title: string; description: string; href: string; link: string }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b px-5 py-4">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <Link href={href} className="shrink-0 text-sm font-medium text-primary underline-offset-4 hover:underline">{link}</Link>
    </div>
  );
}

function PanelMessage({ children }: { children: React.ReactNode }) {
  return <p className="px-5 py-10 text-center text-sm text-muted-foreground">{children}</p>;
}

function ListSkeleton({ rows }: { rows: number }) {
  return (
    <div className="divide-y" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="space-y-2 px-5 py-4">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-64 max-w-full" />
        </div>
      ))}
    </div>
  );
}

function HeroSkeleton() {
  return (
    <div className="space-y-4" aria-hidden="true">
      <div className="h-4 w-40 animate-pulse rounded bg-hero-track" />
      <div className="h-10 w-48 animate-pulse rounded bg-hero-track" />
      <div className="h-32 animate-pulse rounded bg-hero-track" />
    </div>
  );
}
