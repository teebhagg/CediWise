"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const SEGMENT_LABELS: Record<string, string> = {
  users: "Users",
  subscriptions: "Subscriptions",
  "learning-data": "Learning",
  "scam-game": "Real or Scam",
  lessons: "Lessons",
  new: "New",
  feedback: "App feedback",
  "app-updates": "App updates",
  "feature-flags": "Feature flags",
  "tax-config": "Tax rules",
  "literacy-content": "Quizzes and glossary",
  analytics: "Analytics",
  monitoring: "Monitoring",
  reports: "Website reports",
  emails: "Emails",
  inbox: "Inbox",
  sms: "SMS",
  "support-cases": "Support cases",
  progress: "Progress",
  "tbill-rates": "T-bill rates",
  notifications: "Needs review",
  announcements: "Push",
  settings: "Settings",
};

function getSegmentLabel(segment: string, _fullPath: string, index: number): string {
  const segments = _fullPath.split("/").filter(Boolean);
  const prevSegment = segments[index - 1];

  if (segment === "" || segment === "dashboard") return "Dashboard";
  if (prevSegment === "lessons" && segment === "new") return "New lesson";
  if (prevSegment === "lessons" && /^[a-f0-9-]{36}$/i.test(segment)) return "Edit lesson";
  if (prevSegment === "learning-data" && segment === "feedback") return "Lesson feedback";
  if (prevSegment === "announcements") return "Campaign report";
  if (prevSegment === "users") return "Customer";
  if (prevSegment === "emails") return "Email";
  if (prevSegment === "support-cases") return "Case";
  if (SEGMENT_LABELS[segment]) return SEGMENT_LABELS[segment];
  return segment;
}

export function PageBreadcrumbs() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);

  if (segments.length === 0) return null;

  const crumbs = segments.map((segment, i) => {
    const href = "/" + segments.slice(0, i + 1).join("/");
    const label = getSegmentLabel(segment, pathname, i);
    const isLast = i === segments.length - 1;
    return { href, label, isLast };
  });

  return (
    <nav
      aria-label="Breadcrumb"
      className="text-muted-foreground flex min-w-0 items-center gap-1.5 overflow-hidden text-sm whitespace-nowrap"
    >
      <Link
        href="/"
        className="hidden transition-colors hover:text-foreground sm:inline"
      >
        Home
      </Link>
      {crumbs.map(({ href, label, isLast }, index) => (
        <span key={href} className="flex min-w-0 items-center gap-1.5">
          <span aria-hidden className={index === 0 ? "hidden sm:inline" : undefined}>/</span>
          {isLast ? (
            <span className="truncate font-medium text-foreground" aria-current="page">{label}</span>
          ) : (
            <Link href={href} className="transition-colors hover:text-foreground">
              {label}
            </Link>
          )}
        </span>
      ))}
    </nav>
  );
}
