"use client";

import { EXTRA_PAGES, NAV_GROUPS } from "@/components/dashboard/navigation";
import {
  Command,
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import { Skeleton } from "@/components/ui/skeleton";
import { findCustomers, type CustomerMatch } from "@/lib/actions/customers";
import { toggleTheme } from "@/lib/theme";
import {
  Copy01Icon,
  CustomerSupportIcon,
  Mail01Icon,
  Megaphone01Icon,
  Moon02Icon,
  PencilEdit02Icon,
  SmartPhone01Icon,
  UserIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useQuickActions, type QuickAction } from "./store";

const MIN_SEARCH = 3;
const PICK_TITLES: Record<QuickAction, string> = {
  case: "Who is the case for?",
  email: "Who do you want to email?",
  sms: "Who do you want to text?",
};
const PAGES = [...NAV_GROUPS.flatMap((group) => [...group.items]), ...EXTRA_PAGES];

type Results = { query: string; customers: CustomerMatch[]; failed: boolean };

export function CommandCenter() {
  const menuOpen = useQuickActions((state) => state.menuOpen);
  const pickFor = useQuickActions((state) => state.pickFor);
  const openMenu = useQuickActions((state) => state.openMenu);
  const closeMenu = useQuickActions((state) => state.closeMenu);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      if (useQuickActions.getState().menuOpen) closeMenu();
      else openMenu();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [closeMenu, openMenu]);

  return (
    <CommandDialog
      open={menuOpen}
      onOpenChange={(open) => (open ? openMenu() : closeMenu())}
      title="Search and quick actions"
      description="Find a customer or page, or start an action"
      className="sm:max-w-xl"
    >
      <Menu key={pickFor ?? "all"} pickFor={pickFor} />
    </CommandDialog>
  );
}

function Menu({ pickFor }: { pickFor: QuickAction | null }) {
  const router = useRouter();
  const { openMenu, closeMenu, start } = useQuickActions.getState();
  const [search, setSearch] = useState("");
  const [customer, setCustomer] = useState<CustomerMatch | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const latest = useRef("");
  const query = search.trim();
  const searching = !customer && query.length >= MIN_SEARCH;

  useEffect(() => {
    latest.current = searching ? query : "";
    if (!searching) return;
    const timer = setTimeout(async () => {
      const found = await findCustomers(query).then(
        (customers) => ({ query, customers, failed: false }),
        () => ({ query, customers: [], failed: true }),
      );
      // A slow answer to an earlier search must not replace a newer one.
      if (latest.current === query) setResults(found);
    }, 250);
    return () => clearTimeout(timer);
  }, [query, searching]);

  const go = (href: string) => {
    closeMenu();
    router.push(href);
  };
  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    closeMenu();
  };
  const matches = (text: string) => text.toLowerCase().includes(query.toLowerCase());

  if (customer) {
    const actions = [
      { label: "Open profile", icon: UserIcon, run: () => go(`/users/${customer.id}`) },
      { label: "Open a support case", icon: CustomerSupportIcon, run: () => start("case", { customer }) },
      { label: "Send an email", icon: Mail01Icon, run: () => start("email", { customer }), missing: customer.email ? null : "No email" },
      { label: "Send an SMS", icon: SmartPhone01Icon, run: () => start("sms", { customer }), missing: customer.phone ? null : "No phone" },
      { label: "Send a push notification", icon: Megaphone01Icon, run: () => go(`/users/${customer.id}#push`) },
      { label: "Copy contact", icon: Copy01Icon, run: () => copy(customer.contact) },
      { label: "Copy customer ID", icon: Copy01Icon, run: () => copy(customer.id) },
    ].filter((action) => matches(action.label));
    return (
      <Command shouldFilter={false} label="Customer actions">
        <CommandInput
          autoFocus
          placeholder={`What do you want to do for ${customer.name ?? customer.contact}?`}
          value={search}
          onValueChange={setSearch}
          onKeyDown={(event) => {
            if (event.key === "Backspace" && !search) setCustomer(null);
          }}
        />
        <CommandList className="max-h-96">
          <CommandGroup heading={`${customer.name ?? "Customer"} · ${customer.contact}`}>
            {actions.map(({ label, icon, run, missing }) => (
              <CommandItem key={label} value={label} disabled={!!missing} onSelect={run}>
                <HugeiconsIcon icon={icon} strokeWidth={2} />
                {label}
                {missing ? <CommandShortcut className="tracking-normal">{missing}</CommandShortcut> : null}
              </CommandItem>
            ))}
            {actions.length === 0 ? <Hint>No action matches. Press Backspace to go back.</Hint> : null}
          </CommandGroup>
        </CommandList>
      </Command>
    );
  }

  const actions = pickFor ? [] : [
    { label: "Open a support case", keywords: "ticket help new", icon: CustomerSupportIcon, run: () => openMenu("case") },
    { label: "Email a customer", keywords: "message send write", icon: Mail01Icon, run: () => openMenu("email") },
    { label: "Text a customer", keywords: "sms message send", icon: SmartPhone01Icon, run: () => openMenu("sms") },
    { label: "See cases nobody has taken", keywords: "unassigned queue support", icon: CustomerSupportIcon, run: () => go("/support-cases?assignee=none") },
    { label: "Switch light or dark mode", keywords: "theme", icon: Moon02Icon, run: () => { toggleTheme(); closeMenu(); } },
  ].filter((action) => matches(`${action.label} ${action.keywords}`));
  const pages = pickFor ? [] : PAGES.filter((page) => matches(`${page.label} ${page.keywords}`));
  const current = results?.query === query ? results : null;

  function choose(match: CustomerMatch) {
    if (pickFor) start(pickFor, { customer: match });
    else {
      setCustomer(match);
      setSearch("");
    }
  }

  return (
    <Command shouldFilter={false} label="Search and quick actions">
      <CommandInput
        autoFocus
        placeholder={pickFor ? `${PICK_TITLES[pickFor]} Name, email or phone` : "Find a customer or page, or type what you want to do"}
        value={search}
        onValueChange={setSearch}
        onKeyDown={(event) => {
          if (event.key === "Backspace" && !search && pickFor) openMenu();
        }}
      />
      <CommandList className="max-h-96">
        {searching ? (
          <CommandGroup heading="Customers">
            {!current ? (
              <div className="space-y-2 px-2 py-1.5" role="status" aria-label="Searching customers">
                <Skeleton className="h-8" />
                <Skeleton className="h-8" />
              </div>
            ) : current.failed ? <Hint>The search didn&apos;t work. Change a letter to try again.</Hint>
              : current.customers.length === 0 ? <Hint>No customer matches “{query}”.</Hint>
              : current.customers.map((match) => {
                const missing = pickFor === "email" && !match.email ? "No email" : pickFor === "sms" && !match.phone ? "No phone" : null;
                return (
                  <CommandItem key={match.id} value={match.id} disabled={!!missing} onSelect={() => choose(match)}>
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground" aria-hidden="true">
                      {(match.name ?? match.contact).slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{match.name ?? "No name"}</span>
                      <span className="block truncate text-xs text-muted-foreground">{match.contact}</span>
                    </span>
                    <CommandShortcut className="tracking-normal capitalize">{missing ?? (match.plan === "sme" ? "SME" : match.plan)}</CommandShortcut>
                  </CommandItem>
                );
              })}
          </CommandGroup>
        ) : pickFor ? <Hint>Type at least {MIN_SEARCH} letters or numbers.</Hint> : null}
        {pickFor === "email" ? (
          <CommandGroup>
            <CommandItem value="manual-address" onSelect={() => start("email", {})}>
              <HugeiconsIcon icon={PencilEdit02Icon} strokeWidth={2} /> Type an email address instead
            </CommandItem>
          </CommandGroup>
        ) : null}
        {actions.length > 0 ? (
          <CommandGroup heading="Quick actions">
            {actions.map(({ label, icon, run }) => (
              <CommandItem key={label} value={label} onSelect={run}>
                <HugeiconsIcon icon={icon} strokeWidth={2} /> {label}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {pages.length > 0 ? (
          <CommandGroup heading="Pages">
            {pages.map(({ href, label, icon }) => (
              <CommandItem key={href} value={href} onSelect={() => go(href)}>
                <HugeiconsIcon icon={icon} strokeWidth={2} /> {label}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {!pickFor && !searching && actions.length + pages.length === 0 ? (
          <Hint>Nothing matches. Type at least {MIN_SEARCH} letters to search customers.</Hint>
        ) : null}
      </CommandList>
    </Command>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="px-3 py-3 text-sm text-muted-foreground">{children}</p>;
}
