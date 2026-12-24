import { ArrowLeft, ArrowRight, Mail, Smartphone } from 'lucide-react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { AppleIcon } from '@/components/icons/StoreBrandIcons'
import { Footer } from '@/components/layout/Footer'
import { useAuthSunsetPhase } from '@/hooks/useAuthSunsetPhase'
import { markdownAlternateLinks } from '@/lib/agent/twins'
import {
  getAuthSunsetPhase,
  isAuthSunsetReleaseEnabled,
} from '@/lib/authSunset'
import { SITE_URL, createPageHead, getOrganizationSchema } from '@/lib/seo'

const SUPPORT_MAILTO = 'mailto:joshua.ansah@cediwise.app?subject=CediWise%20account%20recovery'

const TITLE = 'Phone sign-in ends on 1 February 2027'

const description =
  'Phone sign-in ends on 1 February 2027. After that, only Google and Apple will work.'

const getAnnouncementSchema = () => ({
  '@context': 'https://schema.org',
  '@type': 'Article',
  headline: TITLE,
  description,
  datePublished: '2026-12-24',
  dateModified: '2026-12-24',
  inLanguage: 'en-GH',
  mainEntityOfPage: `${SITE_URL}/announcements`,
  author: { '@type': 'Organization', name: 'CediWise', url: SITE_URL },
  publisher: getOrganizationSchema(),
})

export const Route = createFileRoute('/announcements')({
  component: AnnouncementsPage,
  // Serialized with the page so server and browser first render the same phase.
  loader: () => ({ phase: getAuthSunsetPhase() }),
  head: () =>
    createPageHead({
      path: '/announcements',
      title: TITLE,
      extraLinks: markdownAlternateLinks('/announcements'),
      schemas: [{ generate: getAnnouncementSchema }],
      description,
    }),
})

function GoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="#4285F4" d="M23.04 12.26c0-.82-.07-1.6-.21-2.36H12v4.46h6.19a5.29 5.29 0 0 1-2.29 3.47v2.89h3.71c2.17-2 3.43-4.95 3.43-8.46Z" />
      <path fill="#34A853" d="M12 23.5c3.1 0 5.7-1.03 7.6-2.78l-3.71-2.89c-1.03.69-2.35 1.1-3.89 1.1-2.99 0-5.52-2.02-6.43-4.74H1.74v2.98A11.5 11.5 0 0 0 12 23.5Z" />
      <path fill="#FBBC05" d="M5.57 14.19a6.9 6.9 0 0 1 0-4.38V6.83H1.74a11.5 11.5 0 0 0 0 10.34l3.83-2.98Z" />
      <path fill="#EA4335" d="M12 5.07c1.69 0 3.2.58 4.39 1.72l3.29-3.29C17.7 1.66 15.1.5 12 .5A11.5 11.5 0 0 0 1.74 6.83l3.83 2.98C6.48 7.09 9.01 5.07 12 5.07Z" />
    </svg>
  )
}

const linkingSteps = [
  'Open the CediWise app and sign in.',
  'Go to Profile, then Account security.',
  'Add Google or Apple. Your account and data stay as they are.',
]

function AnnouncementsPage() {
  const ended = useAuthSunsetPhase(Route.useLoaderData().phase) === 'otp-retired'
  // Linking steps stay hidden until the app release that offers them is verified.
  const released = isAuthSunsetReleaseEnabled()
  const title = released && ended ? 'Phone sign-in has ended' : TITLE

  return (
    <>
      <main className="announcement-page relative isolate min-h-screen overflow-hidden px-4 pb-24 pt-28 text-zinc-50 sm:px-6 sm:pt-32">
        <div className="announcement-page__glow pointer-events-none absolute inset-0 -z-10" aria-hidden="true" />

        <div className="mx-auto max-w-4xl">
          <Link
            to="/"
            className="group inline-flex min-h-11 items-center gap-2 rounded-full text-sm text-zinc-400 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/70"
          >
            <ArrowLeft className="size-4 transition-transform group-hover:-translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
            Back to CediWise
          </Link>

          <header className="announcement-reveal mt-8 text-center sm:mt-10">
            <p className="inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-300/[0.08] px-3.5 py-1.5 text-sm text-emerald-200">
              <span className="size-1.5 rounded-full bg-emerald-300" aria-hidden="true" />
              Announcement
            </p>
            <h1 className="mx-auto mt-6 max-w-3xl text-balance text-[clamp(2.5rem,6.5vw,4.5rem)] font-medium leading-[1.04] tracking-[-0.04em]">
              {title}
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-balance text-lg leading-8 text-zinc-300 sm:text-xl">
              {ended ? 'Only Google and Apple sign-in work now.' : 'After that, only Google and Apple will work.'}
            </p>
          </header>

          <section
            aria-label="Phone sign-in is replaced by Google and Apple"
            className="announcement-hero announcement-reveal announcement-reveal--later relative mt-10 overflow-hidden rounded-[2rem] border border-emerald-200/15 bg-[#0a1912]/90 p-5 shadow-[0_32px_100px_rgba(0,0,0,0.32)] sm:mt-12 sm:p-10"
          >
            <div className="announcement-hero__grid pointer-events-none absolute inset-0" aria-hidden="true" />
            <div className="relative grid items-center gap-4 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.4fr)] md:gap-6">
              <div className="flex flex-col items-center rounded-3xl border border-dashed border-white/15 px-4 py-7 text-center">
                <Smartphone className="size-8 text-zinc-500" aria-hidden="true" />
                <p className="mt-3 text-lg font-medium text-zinc-400 line-through decoration-amber-300/70 decoration-2">Phone number</p>
                <p className="mt-1 text-sm text-amber-200">{ended ? 'Ended' : 'Ends'} 1 Feb 2027</p>
              </div>
              <ArrowRight className="size-6 rotate-90 justify-self-center text-emerald-300 md:rotate-0" aria-hidden="true" />
              <div className="grid gap-3 min-[420px]:grid-cols-2">
                <div className="flex flex-col items-center rounded-3xl bg-white px-4 py-7 text-zinc-950">
                  <GoogleMark className="size-8" />
                  <p className="mt-3 text-lg font-medium">Google</p>
                </div>
                <div className="flex flex-col items-center rounded-3xl border border-white/15 bg-black px-4 py-7 text-white">
                  <AppleIcon className="size-8" />
                  <p className="mt-3 text-lg font-medium">Apple</p>
                </div>
              </div>
            </div>
          </section>

          <section
            id="what-to-do"
            aria-labelledby="what-to-do-title"
            className="announcement-reveal mt-6 scroll-mt-28 rounded-[2rem] border border-white/10 bg-white/[0.035] p-6 sm:p-10"
          >
            <h2 id="what-to-do-title" className="text-2xl font-medium tracking-[-0.03em] sm:text-3xl">If you sign in with your phone</h2>
            {released && !ended ? (
              <ol className="mt-6 space-y-4">
                {linkingSteps.map((step, index) => (
                  <li key={step} className="flex gap-4 leading-7 text-zinc-300">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-emerald-300/15 text-sm font-medium text-emerald-200" aria-hidden="true">{index + 1}</span>
                    {step}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-4 max-w-xl leading-7 text-zinc-300">
                {ended
                  ? 'If Google or Apple is already connected to your account, sign in with it. Otherwise, email us for help with your account.'
                  : 'Email us before 1 February for help with your account.'}
              </p>
            )}
            <a
              href={SUPPORT_MAILTO}
              className="mt-7 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-emerald-400 px-6 text-sm font-semibold text-emerald-950 transition-colors hover:bg-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.98] motion-reduce:transition-none sm:w-auto"
            >
              <Mail className="size-4" aria-hidden="true" />
              Email support
            </a>
            <p className="mt-3 break-words text-sm text-zinc-500">joshua.ansah@cediwise.app</p>
          </section>
        </div>
      </main>
      <Footer />
    </>
  )
}
