import {
  Alert02Icon,
  Analytics01Icon,
  BookOpen01Icon,
  CreditCardIcon,
  CustomerSupportIcon,
  DashboardSquare01Icon,
  Download01Icon,
  Flag01Icon,
  InboxIcon,
  Mail01Icon,
  Megaphone01Icon,
  MessageQuestionIcon,
  Notification01Icon,
  PercentIcon,
  Settings01Icon,
  SmartPhone01Icon,
  ToggleOnIcon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";

/** One list for the sidebar and the command menu, so they cannot drift apart. */
export const NAV_GROUPS = [
  {
    id: "home",
    label: null,
    items: [{ href: "/", label: "Home", icon: DashboardSquare01Icon, keywords: "dashboard overview" }],
  },
  {
    id: "support",
    label: "Support",
    items: [
      { href: "/inbox", label: "Inbox", icon: InboxIcon, keywords: "replies customer email" },
      { href: "/support-cases", label: "Support cases", icon: CustomerSupportIcon, keywords: "tickets help queue" },
      { href: "/feedback", label: "App feedback", icon: MessageQuestionIcon, keywords: "beta reply bug idea" },
      { href: "/reports", label: "Website reports", icon: Flag01Icon, keywords: "issue problem" },
      { href: "/notifications", label: "Needs review", icon: Notification01Icon, keywords: "notifications alerts pending feedback" },
    ],
  },
  {
    id: "customers",
    label: "Customers",
    items: [
      { href: "/users", label: "Users", icon: UserGroupIcon, keywords: "people customers accounts" },
      { href: "/subscriptions", label: "Subscriptions", icon: CreditCardIcon, keywords: "billing revenue mrr trial" },
    ],
  },
  {
    id: "messages",
    label: "Messages",
    items: [
      { href: "/emails", label: "Emails", icon: Mail01Icon, keywords: "campaign newsletter" },
      { href: "/sms", label: "SMS", icon: SmartPhone01Icon, keywords: "text campaign" },
      { href: "/announcements", label: "Push", icon: Megaphone01Icon, keywords: "announcements broadcast notification" },
    ],
  },
  {
    id: "content",
    label: "Content & app",
    items: [
      { href: "/learning-data", label: "Learning", icon: BookOpen01Icon, keywords: "lessons quizzes content" },
      { href: "/tax-config", label: "Tax rules", icon: PercentIcon, keywords: "paye ssnit bands configuration" },
      { href: "/app-updates", label: "App updates", icon: Download01Icon, keywords: "versions upgrade release" },
      { href: "/feature-flags", label: "Feature flags", icon: ToggleOnIcon, keywords: "switch toggle" },
    ],
  },
  {
    id: "insights",
    label: "Insights",
    items: [
      { href: "/analytics", label: "Analytics", icon: Analytics01Icon, keywords: "usage events posthog" },
      { href: "/monitoring", label: "Monitoring", icon: Alert02Icon, keywords: "errors crashes sentry" },
    ],
  },
] as const;

/** Pages that are not in the sidebar but should be findable. Settings is in the account menu. */
export const EXTRA_PAGES = [
  { href: "/settings", label: "Settings", icon: Settings01Icon, keywords: "profile password preferences" },
  { href: "/learning-data/lessons", label: "Lessons", icon: BookOpen01Icon, keywords: "learning content" },
  { href: "/learning-data/lessons/new", label: "New lesson", icon: BookOpen01Icon, keywords: "create add" },
  { href: "/learning-data/feedback", label: "Lesson feedback", icon: BookOpen01Icon, keywords: "comments reviews" },
  { href: "/learning-data/literacy-content", label: "Quizzes and glossary", icon: BookOpen01Icon, keywords: "literacy" },
  { href: "/learning-data/progress", label: "Lesson progress", icon: BookOpen01Icon, keywords: "stats tracking" },
  { href: "/learning-data/tbill-rates", label: "T-bill rates", icon: BookOpen01Icon, keywords: "treasury rates" },
  { href: "/learning-data/scam-game", label: "Real or Scam results", icon: BookOpen01Icon, keywords: "game fraud" },
] as const;

export function isActivePage(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
