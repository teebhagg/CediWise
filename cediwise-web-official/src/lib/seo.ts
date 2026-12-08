import {
  CEDIWISE_ANDROID_PLAY_STORE_URL,
  CEDIWISE_IOS_APP_STORE_URL,
} from '@/lib/storeLinks'

/**
 * SEO base URL. Override via PUBLIC_SITE_URL env var at build time.
 *
 * The default is the host that serves pages directly. `cediwise.app` answers
 * with a 307 redirect to `www`, so canonical tags, Organization `url`, and
 * Open Graph URLs must use `www` to match the final URL.
 * @example PUBLIC_SITE_URL=https://www.cediwise.app
 */
export const SITE_URL =
  (typeof process !== 'undefined' && process.env?.PUBLIC_SITE_URL) ||
  (typeof import.meta !== 'undefined' &&
    (import.meta as any).env?.PUBLIC_SITE_URL) ||
  'https://www.cediwise.app'

/** Public contact address already listed on /contact. */
export const CONTACT_EMAIL = 'joshua.ansah@cediwise.app'

/** Official social profiles already linked in the site footer. */
export const SOCIAL_PROFILE_URLS = [
  'https://x.com/cediwiseapp',
  'https://www.instagram.com/cediwiseapp/',
  'https://www.tiktok.com/@cediwiseapp',
] as const

export const OG_IMAGE = `${SITE_URL}/banner.webp`

/**
 * Organization entity used by every page. Agents use contactPoint, address,
 * logo, and sameAs to confirm who runs the service and how to reach them.
 * `address` only carries the country; add a street address once the business
 * address is confirmed.
 */
export const getOrganizationSchema = (): Record<string, unknown> => ({
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'CediWise',
  url: SITE_URL,
  logo: {
    '@type': 'ImageObject',
    url: `${SITE_URL}/cediwise-smooth-light-logo.png`,
  },
  description:
    'CediWise helps people in Ghana estimate take-home pay, plan a budget, track debt, and keep small-business records.',
  areaServed: { '@type': 'Country', name: 'Ghana' },
  address: {
    '@type': 'PostalAddress',
    addressCountry: 'GH',
  },
  contactPoint: {
    '@type': 'ContactPoint',
    contactType: 'customer support',
    email: CONTACT_EMAIL,
    areaServed: 'GH',
    availableLanguage: 'English',
  },
  sameAs: [...SOCIAL_PROFILE_URLS],
})

export function absoluteUrl(path: string) {
  const clean = path.startsWith('/') ? path : `/${path}`
  return `${SITE_URL}${clean}`
}

export interface SchemaGenerator {
  generate: () => Record<string, any>
}

/**
 * App schema. The free `Offer` (price 0) describes the free app and calculator.
 * Pass `{ freeOffer: false }` on pages about a paid plan so the markup does not
 * advertise it as free.
 */
export const getAppSchema = (
  options: { freeOffer?: boolean } = {},
): SchemaGenerator => ({
  generate: () => ({
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'CediWise',
    operatingSystem: 'Android, iOS',
    applicationCategory: 'FinanceApplication',
    ...(options.freeOffer === false
      ? {}
      : {
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'GHS',
          },
        }),
    downloadUrl: CEDIWISE_ANDROID_PLAY_STORE_URL,
    installUrl: CEDIWISE_IOS_APP_STORE_URL,
    featureList: [
      'GRA 2026 PAYE and SSNIT salary check',
      'Budgeting with safe-to-spend',
      'SME ledger and VAT tracking',
      'Debt payoff planner',
      'Ghana financial literacy lessons',
    ],
  }),
})

export const getFAQSchema = (
  faqs: { question: string; answer: string }[],
): SchemaGenerator => ({
  generate: () => ({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  }),
})

export function createPageHead(options: {
  path: string
  title: string
  description: string
  schemas?: SchemaGenerator[]
  /** Extra `<link>` tags, such as a Markdown alternate or a discovery manifest. */
  extraLinks?: Array<{ rel: string; href: string; type?: string }>
}) {
  const { path, title, description, schemas = [], extraLinks = [] } = options
  const url = absoluteUrl(path)
  const pageTitle = `${title} | CediWise`
  return {
    meta: [
      { title: pageTitle },
      { name: 'description', content: description },
      { property: 'og:url', content: url },
      { property: 'og:title', content: pageTitle },
      { property: 'og:description', content: description },
      { property: 'og:image', content: OG_IMAGE },
      { name: 'twitter:title', content: pageTitle },
      { name: 'twitter:description', content: description },
      { name: 'twitter:image', content: OG_IMAGE },
    ],
    links: [{ rel: 'canonical', href: url }, ...extraLinks],
    scripts: schemas.map((schema) => ({
      type: 'application/ld+json',
      children: JSON.stringify(schema.generate()),
    })),
  }
}
