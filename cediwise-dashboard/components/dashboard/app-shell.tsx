"use client";

import { isActivePage, NAV_GROUPS } from "@/components/dashboard/navigation";
import { PageBreadcrumbs } from "@/components/dashboard/page-breadcrumbs";
import { ThemeToggle } from "@/components/dashboard/theme-toggle";
import { QuickActionHost } from "@/components/quick-actions/quick-action-host";
import { useQuickActions } from "@/components/quick-actions/store";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  CustomerSupportIcon,
  Logout01Icon,
  Mail01Icon,
  PlusSignIcon,
  SearchIcon,
  Settings01Icon,
  SmartPhone01Icon,
  UnfoldMoreIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

interface AppShellProps {
  userEmail: string | undefined;
  displayName?: string | null;
  unreadCount?: number;
  children: React.ReactNode;
}

export function AppShell({ userEmail, displayName, unreadCount = 0, children }: AppShellProps) {
  return (
    <SidebarProvider>
      <QuickActionHost />
      <AppSidebar unreadCount={unreadCount} name={displayName || userEmail || "Account"} email={userEmail} />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4 md:px-6">
          <SidebarTrigger className="-ml-1.5" />
          <PageBreadcrumbs />
          <div className="ml-auto flex items-center gap-1.5">
            <SearchButton />
            <NewMenu />
            <ThemeToggle />
          </div>
        </header>
        <div className="mx-auto w-full max-w-[1400px] flex-1 p-4 md:p-6 lg:p-8">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}

function SearchButton() {
  const openMenu = useQuickActions((state) => state.openMenu);
  return (
    <Button
      variant="outline"
      onClick={() => openMenu()}
      className="w-9 px-0 text-muted-foreground md:w-64 md:justify-start md:px-3"
      aria-label="Search customers and actions"
      aria-keyshortcuts="Meta+K Control+K"
    >
      <HugeiconsIcon icon={SearchIcon} strokeWidth={2} />
      <span className="hidden font-normal md:inline">Search customers, actions</span>
      <kbd className="ml-auto hidden font-sans text-xs md:inline" aria-hidden="true">⌘K</kbd>
    </Button>
  );
}

function NewMenu() {
  const openMenu = useQuickActions((state) => state.openMenu);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button className="max-sm:w-9 max-sm:px-0" aria-label="New" />}>
        <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} />
        <span className="hidden sm:inline">New</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onClick={() => openMenu("case")}>
          <HugeiconsIcon icon={CustomerSupportIcon} strokeWidth={2} /> Support case
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => openMenu("email")}>
          <HugeiconsIcon icon={Mail01Icon} strokeWidth={2} /> Email
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => openMenu("sms")}>
          <HugeiconsIcon icon={SmartPhone01Icon} strokeWidth={2} /> SMS
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AppSidebar({ unreadCount, name, email }: { unreadCount: number; name: string; email: string | undefined }) {
  const pathname = usePathname();
  const router = useRouter();
  const { setOpenMobile } = useSidebar();

  async function signOut() {
    await createClient().auth.signOut();
    router.refresh();
    router.push("/login");
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="px-3 pt-4 pb-2 group-data-[collapsible=icon]:px-2">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring" onClick={() => setOpenMobile(false)}>
          <Image src="/cediwise-logo.png" alt="" width={32} height={32} className="size-8 shrink-0" priority />
          <span className="truncate text-base font-semibold text-sidebar-accent-foreground group-data-[collapsible=icon]:hidden">CediWise Admin</span>
        </Link>
      </SidebarHeader>
      <SidebarContent className="group-data-[collapsible=icon]:overflow-y-auto">
        <nav aria-label="Admin navigation" className="space-y-4 px-3 py-2 group-data-[collapsible=icon]:px-2">
          {NAV_GROUPS.map((group) => (
            <div key={group.id} role="group" aria-label={group.label ?? undefined}>
              {group.label ? (
                <p className="mb-1 px-2.5 text-xs font-medium text-sidebar-foreground/70 group-data-[collapsible=icon]:hidden">{group.label}</p>
              ) : null}
              <ul className="space-y-0.5">
                {group.items.map(({ href, label, icon }) => {
                  const active = isActivePage(pathname, href);
                  const unread = href === "/inbox" ? unreadCount : 0;
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        title={label}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setOpenMobile(false)}
                        className={cn(
                          "relative flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-sidebar-ring max-md:h-11 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0",
                          active
                            ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground [&_svg]:text-sidebar-primary"
                            : "hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                        )}
                      >
                        <HugeiconsIcon icon={icon} strokeWidth={2} className="size-4 shrink-0" />
                        <span className="truncate group-data-[collapsible=icon]:sr-only">{label}</span>
                        {unread > 0 ? (
                          <span className="ml-auto rounded-full bg-sidebar-primary px-1.5 text-xs font-semibold text-sidebar-primary-foreground tabular-nums group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:top-1 group-data-[collapsible=icon]:right-1 group-data-[collapsible=icon]:size-2 group-data-[collapsible=icon]:overflow-hidden group-data-[collapsible=icon]:p-0 group-data-[collapsible=icon]:text-transparent">
                            {unread > 99 ? "99+" : unread}<span className="sr-only"> unread</span>
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border p-3 group-data-[collapsible=icon]:p-2">
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Account: ${name}`}
            className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left outline-none transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sidebar-primary text-sm font-semibold text-sidebar-primary-foreground" aria-hidden="true">
              {name.slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
              <span className="block truncate text-sm font-medium text-sidebar-accent-foreground">{name}</span>
              {email && email !== name ? <span className="block truncate text-xs">{email}</span> : null}
            </span>
            <HugeiconsIcon icon={UnfoldMoreIcon} strokeWidth={2} className="size-4 shrink-0 group-data-[collapsible=icon]:hidden" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top" className="w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Signed in as an administrator</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => router.push("/settings")}>
                <HugeiconsIcon icon={Settings01Icon} strokeWidth={2} /> Settings
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={signOut}>
              <HugeiconsIcon icon={Logout01Icon} strokeWidth={2} /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
