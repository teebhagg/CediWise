"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { RecentUser } from "@/lib/types/dashboard";
import { getPrimaryContact } from "@/lib/utils/users";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";

interface RecentUsersTableProps {
  users: RecentUser[];
}

function formatRelativeDate(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffMins = Math.floor(diffMs / (1000 * 60));

  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

export function RecentUsersTable({ users }: RecentUsersTableProps) {
  return (
    <div className="space-y-3">
      <ul
        className="list-none space-y-2 p-0 xl:hidden"
        aria-label="Recent users"
      >
        {users.length === 0 ? (
          <li className="rounded-lg border px-4 py-8 text-center text-sm text-muted-foreground">
            No users yet
          </li>
        ) : (
          users.map((u) => {
            const { primary, secondary } = getPrimaryContact(u.email, u.phone);
            const displayName = u.name ?? primary;

            return (
              <li key={u.id}>
                <article className="rounded-lg border p-3">
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {u.name ?? "—"}
                      </p>
                      <p className="mt-1 break-all text-sm">{primary}</p>
                      {secondary && (
                        <p className="mt-0.5 break-all text-xs text-muted-foreground">
                          {secondary}
                        </p>
                      )}
                    </div>
                    <Link
                      href={`/users/${u.id}`}
                      aria-label={`View ${displayName}`}
                      className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-md border border-border px-3 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      View
                      <HugeiconsIcon
                        icon={ArrowRight01Icon}
                        strokeWidth={2}
                        className="size-4"
                        aria-hidden="true"
                      />
                    </Link>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t pt-3 text-sm">
                    <div>
                      <dt className="text-xs text-muted-foreground">Profile</dt>
                      <dd className="mt-1">
                        {u.hasProfile ? (
                          <Badge variant="secondary">With profile</Badge>
                        ) : (
                          <span className="text-muted-foreground">
                            No profile
                          </span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Setup</dt>
                      <dd className="mt-1">
                        {u.hasProfile ? (
                          <Badge
                            variant={u.setupCompleted ? "default" : "outline"}
                          >
                            {u.setupCompleted ? "Done" : "Incomplete"}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Registered
                      </dt>
                      <dd className="mt-1 text-muted-foreground">
                        {formatRelativeDate(u.createdAt)}
                      </dd>
                    </div>
                  </dl>
                </article>
              </li>
            );
          })
        )}
      </ul>

      <div
        className="hidden overflow-x-auto rounded-lg border xl:block"
        role="region"
        aria-label="Recent user registrations"
        tabIndex={0}
      >
        <table className="w-full min-w-[820px] text-sm">
          <thead>
            <tr className="border-b bg-muted/50">
              <th scope="col" className="h-10 px-4 text-left font-medium">
                Name
              </th>
              <th scope="col" className="h-10 px-4 text-left font-medium">
                Email / Phone
              </th>
              <th scope="col" className="h-10 px-4 text-left font-medium">
                Profile
              </th>
              <th scope="col" className="h-10 px-4 text-left font-medium">
                Setup
              </th>
              <th scope="col" className="h-10 px-4 text-left font-medium">
                Registered
              </th>
              <th scope="col" className="h-10 px-4 w-12">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {users.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="h-24 px-4 text-center text-muted-foreground"
                >
                  No users yet
                </td>
              </tr>
            ) : (
              users.map((u) => {
                const { primary, secondary } = getPrimaryContact(
                  u.email,
                  u.phone,
                );
                return (
                  <tr
                    key={u.id}
                    className="border-b last:border-0 transition-colors hover:bg-muted/30"
                  >
                    <td className="px-4 py-3 font-medium">{u.name ?? "—"}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-medium">{primary}</span>
                        {secondary && (
                          <span className="text-muted-foreground text-xs">
                            {secondary}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {u.hasProfile ? (
                        <Badge variant="secondary">With profile</Badge>
                      ) : (
                        <span className="text-muted-foreground">
                          No profile
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {u.hasProfile ? (
                        <Badge
                          variant={u.setupCompleted ? "default" : "outline"}
                        >
                          {u.setupCompleted ? "Done" : "Incomplete"}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {formatRelativeDate(u.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/users/${u.id}`}>
                        <Button variant="ghost" size="sm">
                          View
                          <HugeiconsIcon
                            icon={ArrowRight01Icon}
                            strokeWidth={2}
                            className="ml-1 size-4"
                          />
                        </Button>
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <div className="flex justify-end">
        <Link href="/users">
          <Button variant="outline" size="sm">
            View all users
            <HugeiconsIcon
              icon={ArrowRight01Icon}
              strokeWidth={2}
              className="ml-1 size-4"
            />
          </Button>
        </Link>
      </div>
    </div>
  );
}
