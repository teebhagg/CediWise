import type { ContentSource } from "@/types/literacy";

/**
 * Lessons and glossary terms can come from the database, where some addresses
 * have since moved or closed. They are corrected here so every copy of a lesson
 * opens the right page. Each address was opened and checked on 2026-12-31.
 */
const MOVED: Record<string, string> = {
  "egra.ghana.gov.gh": "https://taxpayersportal.com",
  "gra.gov.gh/registration": "https://gra.gov.gh/domestic-tax/tax-registration/",
  "ssnit.org.gh/self-service": "https://portal.ssnit.org.gh",
  "gdpc.gov.gh/deposit-insurance/deposit-coverage": "https://www.gdpc.gov.gh/site/deposit-insurance/deposit-coverage",
  "nicgh.org": "https://nic.gov.gh",
  "nhia.gov.gh": "https://www.nhis.gov.gh",
  "dpca.gov.gh": "https://dpc.gov.gh",
  "rcd.gov.gh": "https://rentcontrol.gov.gh",
  "moc.gov.gh": "https://moc.gov.gh",
  "laws.ghanalegal.com": "https://repository.parliament.gh/handle/123456789/2457",
};

/** Sites that phones warn people away from (closed, or a faulty security certificate). They are named but not linked. */
const NOT_SAFE_TO_OPEN = new Set(["gea.org.gh", "gea.gov.gh"]);

/** Exact pages for sources that only named an organisation's home page. The first match wins. */
const PAGES: { site: string; label: RegExp; url: string }[] = [
  { site: "moc.gov.gh", label: /Act 772/, url: "https://csa.gov.gh/resources/Electronic%20Transactions%20Act.pdf" },
  { site: "bog.gov.gh", label: /T-?bill/i, url: "https://www.bog.gov.gh/treasury-and-the-markets/treasury-bill-rates/" },
  { site: "bog.gov.gh", label: /forex|exchange rate/i, url: "https://www.bog.gov.gh/treasury-and-the-markets/daily-interbank-fx-rates/" },
  { site: "bog.gov.gh", label: /MPC/, url: "https://www.bog.gov.gh/monetary-policy/policy-rate-trends/" },
  { site: "bog.gov.gh", label: /consumer protection/i, url: "https://www.bog.gov.gh/supervision-regulation/consumer-rights-and-responsibilities/" },
  { site: "bog.gov.gh", label: /financial literacy/i, url: "https://www.bog.gov.gh/financial-literacy/" },
  { site: "bog.gov.gh", label: /payment systems/i, url: "https://www.bog.gov.gh/banking-and-payments-system/overview-of-payment-systems-in-ghana/" },
  { site: "sec.gov.gh", label: /Act 929/, url: "https://sec.gov.gh/securities-industry-laws/" },
  { site: "sec.gov.gh", label: /annual report/i, url: "https://sec.gov.gh/sec-annual-reports/" },
  { site: "gra.gov.gh", label: /relief/i, url: "https://gra.gov.gh/domestic-tax/personal-tax-relief/" },
];

const bare = (url: string) => url.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "");

/** The page a web address should open, or null when it should not be opened. */
export function resolveWebUrl(url: string, label = ""): string | null {
  if (!/^https?:\/\//i.test(url.trim())) return null;
  const key = bare(url);
  if (NOT_SAFE_TO_OPEN.has(key)) return null;
  return PAGES.find((page) => page.site === key && page.label.test(label))?.url ?? MOVED[key] ?? url.trim();
}

/** Where a source opens, or null when it only names a publication. */
export function getSourceUrl(source: ContentSource | null | undefined): string | null {
  return source?.url ? resolveWebUrl(source.url, source.label) : null;
}
