import { DashboardAlertsBanner } from "@/components/dashboard/dashboard-alerts-banner";
import { RangeToggle } from "@/components/dashboard/range-toggle";
import { RecentUsersTable } from "@/components/dashboard/recent-users-table";
import {
  CompletionsChart,
  ProfileBreakdownChart,
  RegistrationsChart,
  SubscriptionActivityChart,
} from "@/components/dashboard/simple-charts";
import { StatCard } from "@/components/dashboard/stat-card";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  fetchCompletionsByDay,
  fetchCompletionsWeekOverWeek,
  fetchRecentUsers,
  fetchRegistrationsByDay,
} from "@/lib/actions/dashboard";
import { getDashboardUserStatsOrNull } from "@/lib/data/dashboard-user-stats";
import {
  fetchTierDistribution,
  fetchSubscriptionActivityByDay,
} from "@/lib/actions/subscriptions";
import { cache, Suspense } from "react";
import {
  getCachedDashboardKpis,
  getCachedSubscriptionMetrics,
  getCachedUserMetrics,
} from "@/lib/data/dashboard-metrics";

const RANGE_DAYS = { week: 7, month: 30, year: 365 } as const;

// React cache deduplicates these reads within a single server render while
// keeping results isolated between dashboard requests.
const getSubscriptionActivity = cache(fetchSubscriptionActivityByDay);
const getTierDistribution = cache(fetchTierDistribution);
const getCompletionsByDay = cache(fetchCompletionsByDay);
const getRegistrationsByDay = cache(fetchRegistrationsByDay);
const getCompletionsWeekOverWeek = cache(fetchCompletionsWeekOverWeek);

export default function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  return (
    <div className="space-y-8">
      {/* Page header */}
      <header>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
          Dashboard
        </h1>
        <p className="mt-1 text-muted-foreground">
          Overview of CediWise admin data and metrics.
        </p>
      </header>

      <Suspense fallback={null}>
        <DashboardAlertsBanner />
      </Suspense>

      {/* Section 1: Key metrics (primary KPIs) */}
      <section>
        <h2 className="mb-4 text-base font-semibold tracking-tight text-foreground">
          Key metrics
        </h2>
        <Suspense fallback={<PrimaryKpisSkeleton />}>
          <PrimaryKpisCards />
        </Suspense>
      </section>

      {/* Section 1.5: Subscription overview */}
      <section>
        <h2 className="mb-4 text-base font-semibold tracking-tight text-foreground">
          Subscription overview
        </h2>
        <Suspense fallback={<SubscriptionKpisSkeleton />}>
          <SubscriptionKpisCards />
        </Suspense>
      </section>

      {/* Section 1.6: Revenue */}
      <section>
        <h2 className="mb-4 text-base font-semibold tracking-tight text-foreground">
          Revenue
        </h2>
        <Suspense fallback={<RevenueSkeleton />}>
          <RevenueCards />
        </Suspense>
      </section>

      <Separator />

      {/* Section 2: User health & learning */}
      <section>
        <h2 className="mb-4 text-base font-semibold tracking-tight text-foreground">
          User health & learning
        </h2>
        <Suspense fallback={<SecondaryMetricsSkeleton />}>
          <SecondaryMetricsCards />
        </Suspense>
      </section>

      <Separator />

      {/* Section 3: Engagement charts */}
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            Engagement
          </h2>
          <Suspense fallback={<div className="h-8 w-32 rounded-lg bg-muted/50" />}>
            <RangeToggle />
          </Suspense>
        </div>
        <div className="grid gap-6 sm:grid-cols-1 lg:grid-cols-3">
          <Card className="overflow-hidden transition-shadow hover:shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Registrations</CardTitle>
              <CardDescription>
                <EngagementDescription searchParams={searchParams} type="registrations" />
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Suspense fallback={<ChartSkeleton />}>
                <RegistrationsChartWrapper searchParams={searchParams} />
              </Suspense>
            </CardContent>
          </Card>
          <Card className="overflow-hidden transition-shadow hover:shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Profile breakdown</CardTitle>
              <CardDescription>Setup status across users</CardDescription>
            </CardHeader>
            <CardContent>
              <Suspense fallback={<ChartSkeleton height={220} />}>
                <ProfileBreakdownChartWrapper />
              </Suspense>
            </CardContent>
          </Card>
          <Card className="overflow-hidden transition-shadow hover:shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Lesson completions</CardTitle>
              <CardDescription>
                <EngagementDescription searchParams={searchParams} type="completions" />
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Suspense fallback={<ChartSkeleton />}>
                <CompletionsChartWrapper searchParams={searchParams} />
              </Suspense>
            </CardContent>
          </Card>
        </div>
      </section>

      <Separator />

      {/* Section 3.5: Subscription charts */}
      <section>
        <h2 className="mb-4 text-base font-semibold tracking-tight text-foreground">
          Subscription insights
        </h2>
        <div className="grid gap-6 sm:grid-cols-1 lg:grid-cols-2">
          <Card className="overflow-hidden transition-shadow hover:shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Tier distribution</CardTitle>
              <CardDescription>Users by subscription tier</CardDescription>
            </CardHeader>
            <CardContent>
              <Suspense fallback={<ChartSkeleton height={220} />}>
                <TierDistributionChartWrapper />
              </Suspense>
            </CardContent>
          </Card>
          <Card className="overflow-hidden transition-shadow hover:shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Subscription activity</CardTitle>
              <CardDescription>Changes per day (last 30 days)</CardDescription>
            </CardHeader>
            <CardContent>
              <Suspense fallback={<ChartSkeleton />}>
                <SubscriptionActivityChartWrapper />
              </Suspense>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Section 4: Recent activity */}
      <section>
        <h2 className="mb-4 text-base font-semibold tracking-tight text-foreground">
          Recent activity
        </h2>
        <div className="grid gap-6">
          <Card className="overflow-hidden transition-shadow hover:shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Recent users</CardTitle>
              <CardDescription>Latest registrations</CardDescription>
            </CardHeader>
            <CardContent>
              <Suspense fallback={<TableSkeleton />}>
                <RecentUsersTableWrapper />
              </Suspense>
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  );
}

async function PrimaryKpisCards() {
  const [metrics, kpis, stats] = await Promise.all([
    getCachedUserMetrics(),
    getCachedDashboardKpis(),
    getDashboardUserStatsOrNull(),
  ]);
  const newWeekTrend = stats
    ? {
        change: stats.newUsersThisWeek - stats.newUsersPreviousWeek,
        periodLabel: "vs prior week",
        polarity: "higher_is_better" as const,
      }
    : undefined;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard
        title="Total users"
        {...userStat(stats, metrics.totalUsers, "Registered accounts")}
        href="/users"
        variant="primary"
      />
      <StatCard
        title="New this week"
        {...userStat(stats, metrics.newUsersThisWeek, "Last 7 days")}
        variant="primary"
        trend={newWeekTrend}
      />
      <StatCard
        title="Lessons"
        value={kpis.lessonsCount}
        description="In catalog"
        href="/learning-data/lessons"
        variant="primary"
      />
      <StatCard
        title="Pending feedback"
        value={kpis.pendingFeedback}
        description="Unresolved"
        href="/learning-data/feedback"
        variant="primary"
      />
    </div>
  );
}

async function SecondaryMetricsCards() {
  const [metrics, kpis, stats, completionsWow] = await Promise.all([
    getCachedUserMetrics(),
    getCachedDashboardKpis(),
    getDashboardUserStatsOrNull(),
    getCompletionsWeekOverWeek(),
  ]);
  const monthTrend = stats
    ? {
        change: stats.newUsersThisMonth - stats.newUsersPreviousMonth,
        periodLabel: "vs prior 30 days",
        polarity: "higher_is_better" as const,
      }
    : undefined;
  const completionsTrend = {
    change: completionsWow.current - completionsWow.previous,
    periodLabel: "vs prior week",
    polarity: "higher_is_better" as const,
  };
  return (
    <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
      <StatCard
        title="With profile"
        {...userStat(stats, metrics.usersWithProfiles, "Has profile record")}
      />
      <StatCard
        title="Setup completed"
        {...userStat(stats, metrics.setupCompletedCount, "Finished onboarding")}
      />
      <StatCard
        title="Without profile"
        {...userStat(stats, metrics.usersWithoutProfiles, "No profile yet")}
      />
      <StatCard
        title="New this month"
        {...userStat(stats, metrics.newUsersThisMonth, "Last 30 days")}
        trend={monthTrend}
      />
      <StatCard
        title="Completions this week"
        value={kpis.completionsThisWeek}
        description="Lesson completions"
        trend={completionsTrend}
      />
    </div>
  );
}

const UNAVAILABLE = "Unavailable right now";

/** A failed stats read must not look like a real zero. */
function userStat(stats: object | null, value: number, description: string) {
  return stats ? { value, description } : { value: "—", description: UNAVAILABLE };
}

function ChartUnavailable({ height }: { height: number }) {
  return (
    <div className="flex items-center justify-center text-sm text-muted-foreground" style={{ height }}>
      {UNAVAILABLE}
    </div>
  );
}

const RANGE_LABELS = {
  week: "last 7 days",
  month: "last 30 days",
  year: "last 365 days",
} as const;

async function EngagementDescription({
  searchParams,
  type,
}: {
  searchParams: Promise<{ range?: string }>;
  type: "registrations" | "completions";
}) {
  const params = await searchParams;
  const range = (params.range as "week" | "month" | "year") || "month";
  const label = RANGE_LABELS[range];
  return type === "registrations" ? (
    <>New signups per day ({label})</>
  ) : (
    <>Completions per day ({label})</>
  );
}

async function RegistrationsChartWrapper({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const params = await searchParams;
  const range = (params.range as "week" | "month" | "year") || "month";
  const days = RANGE_DAYS[range];
  const data = await getRegistrationsByDay(days);
  // A successful read has one entry per day, so empty means the read failed.
  if (data.length === 0) return <ChartUnavailable height={260} />;
  return <RegistrationsChart data={data} />;
}

async function ProfileBreakdownChartWrapper() {
  const [metrics, stats] = await Promise.all([
    getCachedUserMetrics(),
    getDashboardUserStatsOrNull(),
  ]);
  if (!stats) return <ChartUnavailable height={220} />;
  const colors = [
    "var(--chart-1)",
    "var(--chart-2)",
    "var(--chart-3)",
  ];
  const data = metrics.totalUsers === 0 ? [] : [
    { name: "Setup completed", value: metrics.setupCompletedCount, fill: colors[0] },
    { name: "Profile incomplete", value: metrics.usersWithProfiles - metrics.setupCompletedCount, fill: colors[1] },
    { name: "No profile", value: metrics.usersWithoutProfiles, fill: colors[2] },
  ].filter((row) => row.value > 0);
  return <ProfileBreakdownChart data={data} />;
}

async function CompletionsChartWrapper({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const params = await searchParams;
  const range = (params.range as "week" | "month" | "year") || "month";
  const days = RANGE_DAYS[range];
  const data = await getCompletionsByDay(days);
  return <CompletionsChart data={data} />;
}

async function RecentUsersTableWrapper() {
  const users = await fetchRecentUsers(10);
  return <RecentUsersTable users={users} />;
}

// ─── Subscription Components ────────────────────────────────────────────

async function SubscriptionKpisCards() {
  const metrics = await getCachedSubscriptionMetrics();
  return (
    <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
      <StatCard
        title="Free tier"
        value={metrics.freeCount}
        description="Free users"
        href="/users"
      />
      <StatCard
        title="Budget tier"
        value={metrics.budgetCount}
        description="Budget subscribers"
        href="/subscriptions"
      />
      <StatCard
        title="SME tier"
        value={metrics.smeCount}
        description="SME subscribers"
        href="/subscriptions"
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

async function RevenueCards() {
  const metrics = await getCachedSubscriptionMetrics();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <StatCard
        title="MRR"
        value={`GHS ${metrics.mrr.toLocaleString("en-GH", { minimumFractionDigits: 2 })}`}
        description={metrics.mrrIncomplete ? "Incomplete or estimated: revenue data could not be fully verified" : "Monthly Recurring Revenue"}
        variant="primary"
      />
      <StatCard
        title="Projected ARR"
        value={`GHS ${metrics.projectedArr.toLocaleString("en-GH", { minimumFractionDigits: 2 })}`}
        description={metrics.mrrIncomplete ? "Incomplete or estimated: projected from partially verified revenue data" : "Annual projection (MRR × 12)"}
        variant="primary"
      />
    </div>
  );
}

async function TierDistributionChartWrapper() {
  const data = await getTierDistribution();
  return <ProfileBreakdownChart data={data} />;
}

async function SubscriptionActivityChartWrapper() {
  const data = await getSubscriptionActivity(30);
  return <SubscriptionActivityChart data={data} />;
}

// ─── Skeletons ──────────────────────────────────────────────────────────

function PrimaryKpisSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {[1, 2, 3, 4].map((i) => (
        <Card key={i} className="border-primary/20 bg-primary/5">
          <CardHeader className="pb-2">
            <div className="h-4 w-24 animate-pulse rounded bg-muted" />
          </CardHeader>
          <CardContent>
            <div className="h-9 w-14 animate-pulse rounded bg-muted" />
            <div className="mt-2 h-3 w-28 animate-pulse rounded bg-muted" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function SecondaryMetricsSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Card key={i}>
          <CardHeader className="pb-2">
            <div className="h-4 w-24 animate-pulse rounded bg-muted" />
          </CardHeader>
          <CardContent>
            <div className="h-8 w-12 animate-pulse rounded bg-muted" />
            <div className="mt-1 h-3 w-28 animate-pulse rounded bg-muted" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function ChartSkeleton({ height = 260 }: { height?: number }) {
  return (
    <div
      className="w-full animate-pulse rounded-lg bg-muted/50"
      style={{ height }}
    />
  );
}

function TableSkeleton() {
  return (
    <div className="space-y-3">
      <div className="rounded-lg border overflow-hidden">
        <div className="space-y-0">
          <div className="h-10 bg-muted/50" />
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="flex h-14 items-center gap-4 border-t px-4"
            >
              <div className="h-4 w-32 animate-pulse rounded bg-muted" />
              <div className="h-4 w-20 animate-pulse rounded bg-muted" />
              <div className="h-4 w-16 animate-pulse rounded bg-muted" />
            </div>
          ))}
        </div>
      </div>
      <div className="flex justify-end">
        <div className="h-9 w-28 animate-pulse rounded bg-muted" />
      </div>
    </div>
  );
}

function SubscriptionKpisSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Card key={i}>
          <CardHeader className="pb-2">
            <div className="h-4 w-24 animate-pulse rounded bg-muted" />
          </CardHeader>
          <CardContent>
            <div className="h-8 w-12 animate-pulse rounded bg-muted" />
            <div className="mt-1 h-3 w-28 animate-pulse rounded bg-muted" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function RevenueSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {[1, 2].map((i) => (
        <Card key={i} className="border-primary/20 bg-primary/5">
          <CardHeader className="pb-2">
            <div className="h-4 w-24 animate-pulse rounded bg-muted" />
          </CardHeader>
          <CardContent>
            <div className="h-9 w-28 animate-pulse rounded bg-muted" />
            <div className="mt-2 h-3 w-32 animate-pulse rounded bg-muted" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
