"use client";

import { PageBreadcrumbs } from "@/components/dashboard/page-breadcrumbs";
import { SearchCommand } from "@/components/dashboard/search-command";
import { ThemeToggle } from "@/components/dashboard/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  Analytics01Icon,
  ArrowDown01Icon,
  BookOpen01Icon,
  DashboardSquare01Icon,
  Logout01Icon,
  MessageQuestionIcon,
  Notification01Icon,
  SearchIcon,
  Settings01Icon,
  InboxIcon,
  Mail01Icon,
  SmartPhone01Icon,
  UserGroupIcon,
  Invoice01Icon,
  AlertCircleIcon,
  Flag01Icon,
  Download01Icon,
  ToggleOnIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const navGroups = [
  {
    id: "overview",
    label: "Overview",
    items: [
      { href: "/", label: "Dashboard", icon: DashboardSquare01Icon },
      { href: "/analytics", label: "Analytics", icon: Analytics01Icon },
      { href: "/monitoring", label: "Monitoring", icon: AlertCircleIcon },
    ],
  },
  {
    id: "people",
    label: "People & support",
    items: [
      { href: "/inbox", label: "Inbox", icon: InboxIcon },
      { href: "/users", label: "Users", icon: UserGroupIcon },
      { href: "/subscriptions", label: "Subscriptions", icon: Invoice01Icon },
      { href: "/feedback", label: "App Feedback", icon: MessageQuestionIcon },
      { href: "/reports", label: "Reports", icon: Flag01Icon },
      {
        href: "/support-cases",
        label: "Support Cases",
        icon: MessageQuestionIcon,
      },
    ],
  },
  {
    id: "learning",
    label: "Learning & tax",
    items: [
      {
        href: "/learning-data",
        label: "Learning Data",
        icon: BookOpen01Icon,
      },
      { href: "/tax-config", label: "Tax Configuration", icon: Invoice01Icon },
    ],
  },
  {
    id: "communications",
    label: "Communications",
    items: [
      { href: "/emails", label: "Emails", icon: Mail01Icon },
      { href: "/sms", label: "SMS", icon: SmartPhone01Icon },
      {
        href: "/notifications",
        label: "Notifications",
        icon: Notification01Icon,
      },
      {
        href: "/announcements",
        label: "Announcements",
        icon: Notification01Icon,
      },
    ],
  },
  {
    id: "platform",
    label: "App & settings",
    items: [
      { href: "/app-updates", label: "App Updates", icon: Download01Icon },
      { href: "/feature-flags", label: "Feature Flags", icon: ToggleOnIcon },
      { href: "/settings", label: "Settings", icon: Settings01Icon },
    ],
  },
] as const;

function getActiveGroup(pathname: string) {
  return (
    navGroups.find((group) =>
      group.items.some(({ href }) =>
        href === "/"
          ? pathname === "/"
          : pathname === href || pathname.startsWith(`${href}/`),
      ),
    )?.id ?? "overview"
  );
}

function SidebarNavigation({ pathname, unreadCount }: { pathname: string; unreadCount: number }) {
  const { state } = useSidebar();
  const activeGroup = getActiveGroup(pathname);
  const [expandedGroup, setExpandedGroup] = useState<string>(activeGroup);

  useEffect(() => {
    setExpandedGroup(activeGroup);
  }, [activeGroup]);

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader className="border-b border-sidebar-border">
        <Link
          href="/"
          className="flex items-center gap-2 rounded-md p-2 text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          title="CediWise Admin"
        >
          <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground font-semibold">
            C
          </div>
          <span className="truncate font-semibold group-data-[collapsible=icon]:hidden">
            CediWise Admin
          </span>
        </Link>
      </SidebarHeader>
      <nav aria-label="Admin navigation">
        <SidebarContent>
          {navGroups.map((group) => {
            const isExpanded =
              state === "collapsed" || expandedGroup === group.id;
            const contentId = `sidebar-navigation-${group.id}`;

            return (
              <SidebarGroup key={group.id} className="gap-1 px-2 py-1">
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-controls={contentId}
                  onClick={() => setExpandedGroup(isExpanded ? "" : group.id)}
                  className="flex min-h-11 w-full cursor-pointer items-center justify-between rounded-md px-2 text-left text-xs font-semibold text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:hidden"
                >
                  <span className="flex items-center gap-2">
                    {group.label}
                    {group.id === "people" && !isExpanded ? <UnreadBadge count={unreadCount} /> : null}
                  </span>
                  <HugeiconsIcon
                    icon={ArrowDown01Icon}
                    strokeWidth={2}
                    className={cn(
                      "size-4 transition-transform duration-200",
                      isExpanded && "rotate-180",
                    )}
                    aria-hidden="true"
                  />
                </button>
                <SidebarGroupContent id={contentId} hidden={!isExpanded}>
                  <SidebarMenu className="gap-1">
                    {group.items.map(({ href, label, icon: Icon }) => {
                      const isActive =
                        href === "/"
                          ? pathname === "/"
                          : pathname === href ||
                            pathname.startsWith(`${href}/`);
                      return (
                        <SidebarMenuItem key={href}>
                          <Link
                            href={href}
                            title={label}
                            aria-current={isActive ? "page" : undefined}
                            className={cn(
                              "ring-sidebar-ring flex h-11 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-sm outline-hidden transition-colors focus-visible:ring-2 group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0 [&>svg]:size-4 [&>svg]:shrink-0",
                              isActive
                                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                                : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                            )}
                          >
                            <HugeiconsIcon icon={Icon} strokeWidth={2} />
                            <span className="truncate group-data-[collapsible=icon]:hidden">
                              {label}
                            </span>
                            {href === "/inbox" ? <UnreadBadge count={unreadCount} /> : null}
                          </Link>
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            );
          })}
        </SidebarContent>
      </nav>
    </Sidebar>
  );
}

function UnreadBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="ml-auto rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground tabular-nums group-data-[collapsible=icon]:hidden">
      {count > 99 ? "99+" : count}<span className="sr-only"> unread</span>
    </span>
  );
}

interface AppShellProps {
  userEmail: string | undefined;
  displayName?: string | null;
  unreadCount?: number;
  children: React.ReactNode;
}

export function AppShell({ userEmail, displayName, unreadCount = 0, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.refresh();
    router.push("/login");
  }

  return (
    <SidebarProvider>
      <SearchCommand open={searchOpen} onOpenChange={setSearchOpen} />
      <SidebarNavigation pathname={pathname} unreadCount={unreadCount} />
      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center justify-between border-b rounded-t-2xl bg-background px-4">
          <div className="flex items-center gap-2">
            <SidebarTrigger className="-ml-1" />
            <span className="font-semibold">CediWise Admin</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSearchOpen(true)}
              className="shrink-0"
              aria-label="Search pages (⌘K)"
              title="Search pages (⌘K)"
            >
              <HugeiconsIcon
                icon={SearchIcon}
                strokeWidth={2}
                className="size-4"
              />
            </Button>
            <ThemeToggle />
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="ghost" size="sm" className="gap-2">
                    <span className="hidden max-w-32 truncate text-sm sm:inline">
                      {displayName || userEmail || "Account"}
                    </span>
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      Admin
                    </span>
                  </Button>
                }
              />
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>Account</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => router.push("/settings")}>
                  Settings
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={handleSignOut}>
                  <HugeiconsIcon icon={Logout01Icon} strokeWidth={2} />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-auto p-4 md:p-6">
          <PageBreadcrumbs />
          {children}
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
