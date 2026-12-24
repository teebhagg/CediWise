import { HeadContent, Scripts, createRootRoute } from '@tanstack/react-router'

import figtreeLatin from '@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2?url'
import appCss from '../styles.css?url'
import { WebMcpRegistrar } from '@/components/agent/WebMcpRegistrar'
import { Header } from '@/components/layout/Header'
import { BrandIntroAnimation } from '@/components/layout/BrandIntroAnimation'
import { SignInNoticeBanner } from '@/components/layout/SignInNoticeBanner'
import { TidioChatPosition } from '@/components/layout/TidioChatPosition'
import { OG_IMAGE, SITE_URL, getOrganizationSchema } from '@/lib/seo'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1, viewport-fit=cover',
      },
      {
        title: 'CediWise | Finance app and salary calculator for Ghana',
      },
      {
        name: 'description',
        content:
          'Estimate your Ghana take-home pay with a free PAYE and SSNIT calculator. The CediWise app adds budgeting, debt tracking, and small-business records.',
      },
      { property: 'og:url', content: SITE_URL },
      { property: 'og:site_name', content: 'CediWise' },
      { property: 'og:locale', content: 'en_GH' },
      {
        property: 'og:title',
        content: 'CediWise | Finance app and salary calculator for Ghana',
      },
      {
        property: 'og:description',
        content:
          'Estimate your Ghana take-home pay with a free PAYE and SSNIT calculator. Use the app to plan a budget, track debt, and keep business records.',
      },
      { property: 'og:image', content: OG_IMAGE },
      {
        property: 'og:type',
        content: 'website',
      },
      {
        name: 'twitter:card',
        content: 'summary_large_image',
      },
      {
        name: 'twitter:title',
        content: 'CediWise | Finance app and salary calculator for Ghana',
      },
      {
        name: 'twitter:description',
        content:
          'Free Ghana salary calculator for PAYE and SSNIT, plus budgeting and small-business tools in the app.',
      },
      { name: 'twitter:image', content: OG_IMAGE },
      {
        name: 'author',
        content: 'Joshua Ansah',
      },
      {
        name: 'publisher',
        content: 'CediWise',
      },
      {
        name: 'copyright',
        content: 'CediWise',
      },
    ],
    // Canonical tags are set per page in createPageHead, so the root does not
    // add a second one.
    links: [
      {
        rel: 'preload',
        as: 'font',
        type: 'font/woff2',
        href: figtreeLatin,
        crossOrigin: 'anonymous',
      },
      {
        rel: 'stylesheet',
        href: appCss,
      },
      {
        rel: 'icon',
        type: 'image/png',
        href: '/cediwise-smooth-light-logo.png',
      },
      {
        rel: 'apple-touch-icon',
        href: '/cediwise-smooth-light-logo.png',
      },
    ],
  }),

  shellComponent: RootDocument,
})

const ORGANIZATION_JSON_LD = getOrganizationSchema()

const CHAT_LOADER = `addEventListener('load', function () {
  setTimeout(function () {
    var s = document.createElement('script')
    s.src = 'https://code.tidio.co/m4zgi8lwubbj3tbwxk6ketesara9be0m.js'
    s.async = true
    document.body.appendChild(s)
  }, 2500)
})`

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(ORGANIZATION_JSON_LD),
          }}
        />
      </head>
      <body>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-white focus:px-4 focus:py-3 focus:font-semibold focus:text-zinc-950 focus:shadow-lg"
        >
          Skip to main content
        </a>
        <WebMcpRegistrar />
        <SignInNoticeBanner />
        <Header />
        <BrandIntroAnimation />
        <div
          id="main-content"
          tabIndex={-1}
          className="scroll-mt-8 outline-none"
        >
          {children}
        </div>
        <Scripts />
        <TidioChatPosition />
        {/* Chat loads after the page is usable so it never competes with it. */}
        <script dangerouslySetInnerHTML={{ __html: CHAT_LOADER }} />
      </body>
    </html>
  )
}
