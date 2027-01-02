"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/learning-data", label: "Overview" },
  { href: "/learning-data/lessons", label: "Lessons" },
  { href: "/learning-data/literacy-content", label: "Quizzes and glossary" },
  { href: "/learning-data/progress", label: "Progress" },
  { href: "/learning-data/feedback", label: "Feedback" },
  { href: "/learning-data/scam-game", label: "Real or scam" },
  { href: "/learning-data/tbill-rates", label: "T-bill rates" },
] as const;

export function LearningDataNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Learning" className="no-scrollbar -mx-1 flex items-center gap-1 overflow-x-auto border-b px-1 pb-3">
      {items.map(({ href, label }) => {
        const isActive =
          href === "/learning-data"
            ? pathname === href
            : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            data-active={isActive}
            aria-current={isActive ? "page" : undefined}
            className="shrink-0 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground data-[active=true]:bg-muted data-[active=true]:text-foreground"
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
