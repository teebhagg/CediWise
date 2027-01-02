import { Card, CardContent } from "@/components/ui/card";
import { LinkTabs } from "@/components/ui/link-tabs";
import {
  listUsersWithProfiles,
  type UsersListCursor,
  type UsersListDirection,
  type UsersListFilters,
} from "@/lib/actions/users";
import { targetedPushMinimumVersion } from "@/lib/announcements/targeting";
import { sanitizeInactiveDays } from "@/lib/utils/user-filters";
import { UserSearch01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Suspense } from "react";
import { UsersTable } from "./users-table";

const GROUPS: { label: string; filters: Record<string, string> }[] = [
  { label: "Everyone", filters: {} },
  { label: "On a trial", filters: { subscriptionStatus: "trial" } },
  { label: "Trial ended", filters: { subscriptionStatus: "trial_ended" } },
  { label: "No profile", filters: { profileStatus: "missing" } },
  { label: "Setup not finished", filters: { profileStatus: "incomplete" } },
  { label: "Quiet for 30 days", filters: { inactiveDays: "30" } },
  { label: "On an old version", filters: { versionStatus: "outdated" } },
];

function sameFilters(filters: UsersListFilters, group: Record<string, string>) {
  const active = Object.entries(filters).filter(([, value]) => value !== undefined);
  return active.length === Object.keys(group).length && active.every(([key, value]) => group[key] === String(value));
}

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const { page: pageStr, perPage: perPageStr } = params;
  const cursor = parseCursor(params.cursorCreatedAt, params.cursorId);
  const page = cursor ? Math.max(1, parseInt(pageStr ?? "2", 10) || 2) : 1;
  const requestedPerPage = parseInt(perPageStr ?? "20", 10) || 20;
  const perPage = [10, 20, 50, 100].includes(requestedPerPage) ? requestedPerPage : 20;
  const direction: UsersListDirection = cursor && params.direction === "previous" ? "previous" : "next";
  const filters = parseUsersFilters(params);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Users</h1>
        <p className="text-muted-foreground">
          Find a customer, see how they are doing and get in touch.
        </p>
      </div>
      <Card className="gap-5 pt-0">
        <LinkTabs
          label="Customer groups"
          tabs={GROUPS.map(({ label, filters: group }) => ({
            label,
            href: `/users${Object.keys(group).length ? `?${new URLSearchParams(group)}` : ""}`,
            active: sameFilters(filters, group),
          }))}
        />
        <CardContent>
          <Suspense fallback={<UsersTableSkeleton />}>
            <UsersTableWrapper page={page} perPage={perPage} filters={filters} cursor={cursor} direction={direction} />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  );
}

async function UsersTableWrapper({
  page,
  perPage,
  filters,
  cursor,
  direction,
}: {
  page: number;
  perPage: number;
  filters: UsersListFilters;
  cursor: UsersListCursor | null;
  direction: UsersListDirection;
}) {
  const result = await listUsersWithProfiles(perPage, filters, cursor, direction);
  return (
    <UsersTable
      key={JSON.stringify({ page, perPage, cursor, direction, ...filters })}
      users={result.users}
      total={result.total}
      hasPrevious={result.hasPrevious}
      hasNext={result.hasNext}
      previousCursor={result.previousCursor}
      nextCursor={result.nextCursor}
      page={result.cursorRecovered ? 1 : page}
      cursorRecovered={result.cursorRecovered ?? false}
      perPage={perPage}
      filters={filters}
      pushEnabled={process.env.ENABLE_ADMIN_ANNOUNCEMENTS !== "false" && targetedPushMinimumVersion() !== null}
    />
  );
}

function parseCursor(createdAt: string | undefined, id: string | undefined): UsersListCursor | null {
  if (!createdAt || !id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return null;
  }
  if (!Number.isFinite(Date.parse(createdAt))) return null;
  return { createdAt, id };
}

function parseUsersFilters(
  searchParams: Record<string, string | undefined>
): UsersListFilters {
  const profileStatus = searchParams.profileStatus;
  const tier = searchParams.tier;
  const subscriptionStatus = searchParams.subscriptionStatus;
  const versionStatus = searchParams.versionStatus;

  return {
    search: searchParams.search?.trim() || undefined,
    profileStatus:
      profileStatus === "complete" ||
      profileStatus === "incomplete" ||
      profileStatus === "missing"
        ? profileStatus
        : undefined,
    tier:
      tier === "free" || tier === "budget" || tier === "sme"
        ? tier
        : undefined,
    subscriptionStatus:
      subscriptionStatus === "active" ||
      subscriptionStatus === "trial" ||
      subscriptionStatus === "trial_ended" ||
      subscriptionStatus === "expired" ||
      subscriptionStatus === "canceled"
        ? subscriptionStatus
        : undefined,
    inactiveDays: sanitizeInactiveDays(searchParams.inactiveDays),
    versionStatus:
      versionStatus === "outdated" ||
      versionStatus === "current" ||
      versionStatus === "unknown"
        ? versionStatus
        : undefined,
  };
}

function UsersTableSkeleton() {
  return (
    <div className="space-y-2">
      <div className="flex h-10 items-center gap-2 rounded-lg bg-muted/50 px-3">
        <HugeiconsIcon icon={UserSearch01Icon} strokeWidth={2} className="size-4 text-muted-foreground" />
        <div className="h-4 w-48 animate-pulse rounded bg-muted" />
      </div>
      <div className="rounded-lg border">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex h-12 items-center gap-4 border-b px-4 last:border-0">
            <div className="h-4 w-48 animate-pulse rounded bg-muted" />
            <div className="h-4 w-16 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
