import { defineEventHandler, setResponseHeader } from 'nitro/h3'
import { SITE_URL } from '../../src/lib/seo'
import { buildSitemapXml } from '../lib/sitemap'

/**
 * URLs are always rooted at the canonical site URL (`PUBLIC_SITE_URL`, default
 * `https://www.cediwise.app`), not at the request host, so the sitemap matches
 * each page's canonical tag whichever host or preview URL served it.
 */
export default defineEventHandler((event) => {
  setResponseHeader(event, 'Content-Type', 'application/xml')
  setResponseHeader(
    event,
    'Cache-Control',
    'public, max-age=3600, s-maxage=3600',
  )
  return buildSitemapXml(SITE_URL)
})
