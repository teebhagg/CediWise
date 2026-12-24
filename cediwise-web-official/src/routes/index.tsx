import { createFileRoute } from '@tanstack/react-router'
import { LandingPage } from '@/components/landing/LandingPage'
import {
  HERO_LCP_IMAGE_SRC,
  HERO_PRIMARY_PHONE_SIZES,
  screenshotSrcSet,
} from '@/lib/heroAssets'
import { createPageHead, getAppSchema, getFAQSchema } from '@/lib/seo'
import { HOME_FAQ } from '@/components/landing/HomeFaq'

export const Route = createFileRoute('/')({
  component: App,
  head: () => {
    const pageHead = createPageHead({
      path: '/',
      title: 'Ghana PAYE calculator and budgeting app',
      description:
        'Estimate your take-home pay with a free Ghana PAYE and SSNIT calculator. The CediWise app adds budgeting, debt tracking, and small-business records.',
      schemas: [getAppSchema(), getFAQSchema(HOME_FAQ)],
      extraLinks: [
        { rel: 'alternate', type: 'text/markdown', href: '/index.md' },
        { rel: 'ard', href: '/.well-known/ard.json' },
      ],
    })

    return {
      ...pageHead,
      links: [
        ...pageHead.links,
        {
          rel: 'preload',
          href: HERO_LCP_IMAGE_SRC,
          as: 'image',
          type: 'image/webp',
          imageSrcSet: screenshotSrcSet(HERO_LCP_IMAGE_SRC),
          imageSizes: HERO_PRIMARY_PHONE_SIZES,
          fetchPriority: 'high',
        },
      ],
    }
  },
})

function App() {
  return <LandingPage />
}
