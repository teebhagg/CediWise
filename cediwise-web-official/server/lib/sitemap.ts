export interface SitemapEntry {
  path: string
  /** W3C date of the last content change. Update when the page changes. */
  lastmod: string
  priority: string
}

/**
 * Common gross monthly salaries (GHS) that get their own indexable page at
 * `/salary-calculator/{amount}`. Any other valid amount still works but is not
 * listed. Keep each value within the calculator cap and without commas.
 */
export const COMMON_SALARY_AMOUNTS: ReadonlyArray<number> = [
  2000, 3000, 4000, 5000, 6000, 8000, 10000,
]

const SALARY_AMOUNT_ENTRIES: ReadonlyArray<SitemapEntry> =
  COMMON_SALARY_AMOUNTS.map((amount) => ({
    path: `/salary-calculator/${amount}`,
    lastmod: '2026-12-02',
    priority: '0.6',
  }))

/**
 * Public pages in the sitemap. Dates come from the git history of each page
 * (last commit that changed its route or the components it renders).
 */
export const SITEMAP_ENTRIES: ReadonlyArray<SitemapEntry> = [
  { path: '/', lastmod: '2026-12-24', priority: '1.0' },
  { path: '/about', lastmod: '2026-06-16', priority: '0.8' },
  { path: '/contact', lastmod: '2026-06-16', priority: '0.8' },
  { path: '/pricing', lastmod: '2026-12-24', priority: '0.8' },
  { path: '/sign-in-changes', lastmod: '2026-12-24', priority: '0.5' },
  { path: '/privacy', lastmod: '2026-11-24', priority: '0.8' },
  { path: '/terms', lastmod: '2026-12-24', priority: '0.8' },
  { path: '/salary-calculator', lastmod: '2026-11-24', priority: '0.8' },
  { path: '/try-salary-calculator', lastmod: '2026-11-24', priority: '0.8' },
  { path: '/budgeting-tool', lastmod: '2026-06-16', priority: '0.8' },
  { path: '/sme-ledger', lastmod: '2026-06-16', priority: '0.8' },
  { path: '/financial-literacy', lastmod: '2026-06-16', priority: '0.8' },
  { path: '/debt-dashboard', lastmod: '2026-11-24', priority: '0.8' },
  { path: '/spending-insights', lastmod: '2026-11-24', priority: '0.8' },
  { path: '/changelog', lastmod: '2026-11-24', priority: '0.5' },
  ...SALARY_AMOUNT_ENTRIES,
]

/** Builds a sitemap XML document whose URLs are rooted at `base`. */
export function buildSitemapXml(
  base: string,
  entries: ReadonlyArray<SitemapEntry> = SITEMAP_ENTRIES,
): string {
  const urls = entries
    .map(
      (entry) => `  <url>
    <loc>${base}${entry.path}</loc>
    <lastmod>${entry.lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${entry.priority}</priority>
  </url>`,
    )
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`
}
