"use client";

import { useQuickActions } from "@/components/quick-actions/store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { RecentUser } from "@/lib/types/dashboard";
import { formatAge } from "@/lib/utils/format-age";
import { getEmailContact, getPrimaryContact } from "@/lib/utils/users";
import Link from "next/link";

export function RecentUsersTable({ users }: { users: RecentUser[] }) {
  const start = useQuickActions((state) => state.start);
  if (users.length === 0) {
    return <p className="px-5 py-10 text-center text-sm text-muted-foreground">No customers to show.</p>;
  }
  return (
    <ul className="divide-y">
      {users.map((user) => {
        const { primary } = getPrimaryContact(user.email, user.phone);
        const email = getEmailContact(user);
        const title = user.name ?? primary;
        const customer = { id: user.id, name: user.name, contact: primary, email, phone: user.phone, plan: "" };
        return (
          <li key={user.id} className="relative flex items-center gap-3 px-5 py-3 transition-colors hover:bg-muted/60">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-foreground" aria-hidden="true">
              {title.slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <Link
                href={`/users/${user.id}`}
                className="block truncate font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
              >
                {title}
              </Link>
              <p className="truncate text-sm text-muted-foreground">
                {user.name ? `${primary} · ` : ""}joined <span suppressHydrationWarning>{formatAge(user.createdAt)}</span>
              </p>
            </div>
            <span className="hidden sm:inline">
              {user.setupCompleted ? <Badge variant="success">Setup finished</Badge>
                : user.hasProfile ? <Badge variant="warning">Setup not finished</Badge>
                : <Badge variant="outline">No profile</Badge>}
            </span>
            {email || user.phone ? (
              <Button
                size="sm"
                variant="outline"
                className="relative z-10 w-16"
                onClick={() => start(email ? "email" : "sms", { customer })}
                aria-label={`${email ? "Email" : "Text"} ${title}`}
              >
                {email ? "Email" : "Text"}
              </Button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
