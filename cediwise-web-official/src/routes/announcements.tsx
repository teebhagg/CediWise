import { ArrowLeft, ArrowRight, CalendarDays, Check, Sparkles } from 'lucide-react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import type { AuthSunsetPhase } from '@/lib/authSunset'
import { Footer } from '@/components/layout/Footer'
import { markdownAlternateLinks } from '@/lib/agent/twins'
import {
  AUTH_TRANSITION_ANNOUNCEMENT_START,
  PHONE_OTP_SUNSET_AT,
  getAuthSunsetPhase,
  isAuthSunsetReleaseEnabled,
} from '@/lib/authSunset'
import { SITE_URL, createPageHead, getOrganizationSchema } from '@/lib/seo'

const getAnnouncementSchema = () => ({
  '@context': 'https://schema.org',
  '@type': 'Article',
  headline: 'New prices and app updates from 20 December 2026',
  description:
    'New Smart Budget and SME Ledger prices, a yearly plan, a shorter free trial, and app updates starting 20 December 2026.',
  datePublished: '2026-12-02',
  dateModified: '2026-12-02',
  inLanguage: 'en-GH',
  mainEntityOfPage: `${SITE_URL}/announcements`,
  author: { '@type': 'Organization', name: 'CediWise', url: SITE_URL },
  publisher: getOrganizationSchema(),
})

export const Route = createFileRoute('/announcements')({
  component: AnnouncementsPage,
  head: () =>
    createPageHead({
      path: '/announcements',
      title: 'New prices and app updates from 20 December 2026',
      extraLinks: markdownAlternateLinks('/announcements'),
      schemas: [{ generate: getAnnouncementSchema }],
      description:
        'From 20 December 2026: new Smart Budget and SME Ledger prices, a yearly plan, a 15-day trial for new subscribers, and app updates.',
    }),
})

const plans = [
  {
    name: 'Smart Budget',
    audience: 'For your personal money',
    current: { monthly: 'GH¢15', quarterly: 'GH¢39' },
    upcoming: { monthly: 'GH¢19', quarterly: 'GH¢49', yearly: 'GH¢190', saving: 'GH¢38' },
    detail: 'Set spending limits, track debt, and keep an eye on recurring bills.',
  },
  {
    name: 'SME Ledger',
    audience: 'For your business records',
    current: { monthly: 'GH¢25', quarterly: 'GH¢65' },
    upcoming: { monthly: 'GH¢29', quarterly: 'GH¢75', yearly: 'GH¢290', saving: 'GH¢58' },
    detail: 'Record sales and expenses, review totals, and track VAT estimates.',
  },
]

const improvements = [
  'Add several expenses at once and review them before saving',
  'Filter your expense history by category',
  'Offline changes sync when you reconnect',
]

const bugFixes =
  'Bug fixes: text no longer gets cut off at larger font sizes on Home and Expenses, and the batch expense sheet keeps Save All in view as you scroll.'

function AnnouncementsPage() {
  const [authSunsetPhase, setAuthSunsetPhase] = useState<AuthSunsetPhase>(() => getAuthSunsetPhase())
  const authSunsetReleased = isAuthSunsetReleaseEnabled()

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      if (timer) clearTimeout(timer)
      const now = Date.now()
      const phase = getAuthSunsetPhase(now)
      const boundary = phase === 'before-announcement'
        ? AUTH_TRANSITION_ANNOUNCEMENT_START
        : phase === 'transition' ? PHONE_OTP_SUNSET_AT : null
      if (boundary !== null) {
        timer = setTimeout(update, Math.min(boundary - now, 2_147_000_000))
      }
    }
    const update = () => {
      setAuthSunsetPhase(getAuthSunsetPhase())
      schedule()
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') update()
    }
    schedule()
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])

  return (
    <>
      <main className="announcement-page relative isolate min-h-screen overflow-hidden px-4 pb-20 pt-32 text-zinc-50 sm:px-6 sm:pt-36">
        <div className="announcement-page__glow pointer-events-none absolute inset-0 -z-10" aria-hidden="true" />

        <div className="mx-auto max-w-6xl">
          <Link
            to="/"
            className="announcement-back group inline-flex min-h-11 items-center gap-2 rounded-full border border-white/10 bg-white/[0.035] px-4 text-sm text-zinc-300 transition-colors hover:border-white/20 hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/70"
          >
            <ArrowLeft className="size-4 transition-transform group-hover:-translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
            Back to CediWise
          </Link>

          <section className="announcement-hero relative mt-6 overflow-hidden rounded-[2rem] border border-emerald-200/15 bg-[#0a1912]/90 px-5 py-8 shadow-[0_32px_100px_rgba(0,0,0,0.32)] sm:mt-8 sm:px-10 sm:py-12 lg:px-14 lg:py-16">
            <div className="announcement-hero__grid pointer-events-none absolute inset-0" aria-hidden="true" />
            <div className="relative grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_260px] lg:gap-16">
              <div className="announcement-reveal min-w-0">
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-300/[0.08] px-3.5 py-2 text-xs font-medium uppercase tracking-[0.14em] text-emerald-200 sm:text-sm">
                  <span className="size-1.5 rounded-full bg-emerald-300 shadow-[0_0_12px_rgba(110,231,183,0.8)]" />
                  Announcement
                </div>
                <p className="mt-8 text-sm font-medium text-emerald-200/75">Starts 20 December 2026</p>
                <h1 className="mt-3 max-w-3xl text-[clamp(2.75rem,8vw,6.25rem)] font-medium leading-[0.96] tracking-[-0.065em]">
                  New prices and app updates from 20 December 2026
                </h1>
                <p className="mt-6 max-w-2xl text-base leading-7 text-zinc-300 sm:text-lg sm:leading-8">
                  The app gets faster expense entry and better offline sync. Smart Budget and SME Ledger prices go up, a yearly plan is added, and the free trial for new subscribers drops from 30 days to 15.
                </p>
                <div className="mt-8 flex flex-col gap-3 min-[420px]:flex-row">
                  <a
                    href="#plan-prices"
                    className="announcement-primary-action group inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-emerald-400 px-6 text-sm font-semibold text-emerald-950 transition-colors hover:bg-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a1912] active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100"
                  >
                    See the new prices
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </a>
                  <Link
                    to="/pricing"
                    className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/15 px-6 text-sm font-medium text-white transition-colors hover:border-white/30 hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/70 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100"
                  >
                    Pricing page
                  </Link>
                </div>
              </div>

              <div className="announcement-date-card announcement-reveal announcement-reveal--later relative overflow-hidden rounded-3xl border border-white/10 bg-black/25 p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm text-zinc-400">Starts</span>
                  <span className="flex size-10 items-center justify-center rounded-2xl bg-emerald-300/10 text-emerald-200">
                    <CalendarDays className="size-5" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-7 text-3xl font-medium tracking-[-0.045em]">20 Dec</p>
                <p className="mt-1 text-lg text-zinc-300">2026</p>
                <div className="mt-5 h-px bg-gradient-to-r from-emerald-300/50 via-white/10 to-transparent" />
                <p className="mt-4 text-sm leading-6 text-zinc-400">
                  New prices apply from this date. If you already subscribe, your price stays the same while you keep the same plan and billing cycle.
                </p>
              </div>
            </div>
          </section>

          <section className="announcement-info-card announcement-reveal mt-12 rounded-[1.75rem] border border-emerald-300/15 bg-emerald-300/[0.035] p-5 sm:mt-16 sm:p-8">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-2xl bg-emerald-300/10 text-emerald-200"><Sparkles className="size-5" aria-hidden="true" /></span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.15em] text-emerald-200">App updates</p>
                <h2 className="mt-1 text-xl font-medium tracking-[-0.025em]">What is new in the app</h2>
              </div>
            </div>
            <ul className="mt-6 space-y-3">
              {improvements.map((item) => (
                <li key={item} className="flex gap-3 text-sm leading-6 text-zinc-300">
                  <Check className="mt-1 size-4 shrink-0 text-emerald-300" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <p className="mt-5 text-sm leading-6 text-zinc-400">{bugFixes}</p>
          </section>

          {authSunsetPhase !== 'before-announcement' ? (
            <section
              aria-labelledby="phone-sign-in-sunset-title"
              className="announcement-info-card announcement-reveal mt-6 rounded-[1.75rem] border border-amber-300/20 bg-amber-300/[0.045] p-5 sm:p-8"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.15em] text-amber-200">Account recovery</p>
              <h2 id="phone-sign-in-sunset-title" className="mt-2 text-2xl font-medium tracking-[-0.035em]">
                {authSunsetReleased
                  ? authSunsetPhase === 'transition' ? 'Phone sign-in ends 1 February 2027' : 'Phone sign-in ended 1 February 2027'
                  : authSunsetPhase === 'transition' ? 'Phone sign-in is scheduled to end 1 February 2027' : 'Account recovery guidance'}
              </h2>
              {!authSunsetReleased ? (
                <>
                  <p className="mt-3 max-w-3xl text-sm leading-6 text-zinc-300">
                    {authSunsetPhase === 'transition'
                      ? 'CediWise is preparing the change to phone sign-in and recovery options. The announced date is 1 February 2027. Contact support for guidance on your account.'
                      : 'The announced phone sign-in change date was 1 February 2027. Contact CediWise support for current account recovery guidance.'}
                  </p>
                  <p className="mt-3 max-w-3xl text-sm leading-6 text-zinc-400">
                    <a className="text-emerald-300 underline underline-offset-4" href="mailto:joshua.ansah@cediwise.app?subject=CediWise%20account%20recovery">Contact CediWise support at joshua.ansah@cediwise.app</a>.
                  </p>
                </>
              ) : authSunsetPhase === 'transition' ? (
                <>
                  <p className="mt-3 max-w-3xl text-sm leading-6 text-zinc-300">
                    If you use phone sign-in, add Google or Apple in the CediWise mobile app before 1 February. Sign in, open Profile, then Account security. Google is available on supported iPhone and Android builds; Apple is available on supported iOS devices. Linking keeps your existing CediWise account and data.
                  </p>
                  <p className="mt-3 max-w-3xl text-sm leading-6 text-zinc-400">
                    If Account security in your installed app does not show provider linking, email{' '}
                    <a className="text-emerald-300 underline underline-offset-4" href="mailto:joshua.ansah@cediwise.app?subject=CediWise%20account%20recovery">CediWise support at joshua.ansah@cediwise.app</a>.
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-3 max-w-3xl text-sm leading-6 text-zinc-300">
                    Phone codes can no longer be used to sign in. If you are still signed in, open Account security in the mobile app and connect Google or Apple to this same account. If you are signed out, use a provider already connected to your account.
                  </p>
                  <p className="mt-3 max-w-3xl text-sm leading-6 text-zinc-400">
                    If you cannot access a connected provider, email{' '}
                    <a className="text-emerald-300 underline underline-offset-4" href="mailto:joshua.ansah@cediwise.app?subject=CediWise%20account%20recovery">CediWise support at joshua.ansah@cediwise.app</a>.
                  </p>
                </>
              )}
            </section>
          ) : null}

          <section id="plan-prices" className="scroll-mt-28 pt-16 sm:pt-20">
            <div className="announcement-reveal mb-7 flex flex-col gap-3 sm:mb-9 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">Plan prices</p>
                <h2 className="mt-3 text-3xl font-medium tracking-[-0.045em] sm:text-4xl">Monthly, quarterly, or yearly</h2>
              </div>
              <p className="max-w-md text-sm leading-6 text-zinc-400">
                The yearly plan is new. It costs ten monthly payments instead of twelve.
              </p>
            </div>

            <div className="grid gap-4 lg:grid-cols-2 lg:gap-5">
              {plans.map((plan, index) => (
                <article
                  key={plan.name}
                  className={`announcement-plan-card announcement-reveal ${index === 1 ? 'announcement-reveal--later' : ''} group relative overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#0b1110] p-5 sm:p-7`}
                >
                  <div className="announcement-plan-card__shine pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" aria-hidden="true" />
                  <div className="relative">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <p className="text-sm text-zinc-400">{plan.audience}</p>
                        <h3 className="mt-1 text-2xl font-medium tracking-[-0.035em]">{plan.name}</h3>
                      </div>
                  <div className="rounded-full border border-emerald-300/15 bg-emerald-300/[0.07] px-3 py-1.5 text-xs font-medium text-emerald-200">
                        Free trial: 30 days, then 15 from 20 Dec
                      </div>
                    </div>
                    <p className="mt-4 max-w-xl text-sm leading-6 text-zinc-400">{plan.detail}</p>

                    <div className="mt-7 grid overflow-hidden rounded-2xl border border-white/10 sm:grid-cols-2">
                      <div className="p-4 sm:p-5">
                        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500">Until 19 December</p>
                        <p className="mt-4 text-3xl font-medium tracking-[-0.045em]">{plan.current.monthly}<span className="ml-1 text-sm font-normal tracking-normal text-zinc-400">/month</span></p>
                        <p className="mt-2 text-sm text-zinc-400">{plan.current.quarterly} / quarter</p>
                      </div>
                      <div className="relative border-t border-emerald-300/15 bg-emerald-300/[0.055] p-4 sm:border-l sm:border-t-0 sm:p-5">
                        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-200/70">From 20 December</p>
                        <p className="mt-4 text-3xl font-medium tracking-[-0.045em] text-emerald-200">{plan.upcoming.monthly}<span className="ml-1 text-sm font-normal tracking-normal text-zinc-400">/month</span></p>
                        <p className="mt-2 text-sm text-zinc-300">{plan.upcoming.quarterly} / quarter</p>
                      </div>
                    </div>
                    <div className="mt-3 rounded-2xl border border-white/[0.08] bg-white/[0.025] px-4 py-3.5 sm:px-5">
                      <p className="text-xs font-medium uppercase tracking-[0.12em] text-zinc-400">Yearly plan · from 20 December</p>
                      <p className="mt-1 text-xl font-medium text-white">{plan.upcoming.yearly}<span className="ml-1 text-xs font-normal text-zinc-400">/year</span></p>
                      <p className="mt-1 text-xs text-emerald-200">Saves {plan.upcoming.saving} a year compared with paying monthly</p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
            <p className="announcement-reveal mt-4 text-xs leading-5 text-zinc-500">
              Prices are in Ghana cedis. The price you see when you subscribe is the price you pay for that plan and billing cycle.
            </p>
          </section>

          <section className="pt-14 sm:pt-16">
            <article className="announcement-info-card announcement-reveal rounded-[1.75rem] border border-white/10 bg-white/[0.035] p-5 sm:p-7">
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-2xl bg-white/[0.07] text-zinc-200"><CalendarDays className="size-5" aria-hidden="true" /></span>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.15em] text-zinc-400">Free trial</p>
                  <h2 className="mt-1 text-xl font-medium tracking-[-0.025em]">How the trial changes</h2>
                </div>
              </div>
              <div className="mt-5 divide-y divide-white/[0.08]">
                <p className="py-3 text-sm leading-6 text-zinc-300">New subscribers who start a trial through 19 December 2026 get 30 days. From 20 December, new trials last 15 days.</p>
                <p className="py-3 text-sm leading-6 text-zinc-300">A trial that has already started keeps its end date.</p>
                <p className="py-3 text-sm leading-6 text-zinc-300">The web salary calculator and the money lessons stay free.</p>
              </div>
            </article>
          </section>

          <section className="announcement-bottom-cta announcement-reveal mt-14 flex flex-col gap-5 rounded-[1.75rem] border border-emerald-300/15 bg-gradient-to-br from-emerald-300/[0.1] via-[#0d1813] to-[#101211] p-5 sm:mt-16 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.15em] text-emerald-200">Ready when you are</p>
              <h2 className="mt-2 text-2xl font-medium tracking-[-0.04em] sm:text-3xl">Compare the plans before 20 December.</h2>
              <p className="mt-2 max-w-xl text-sm leading-6 text-zinc-400">Pricing, the trial rules, and what each plan includes are on one page.</p>
            </div>
            <Link
              to="/pricing"
              className="group inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100"
            >
              See pricing
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
            </Link>
          </section>
        </div>
      </main>
      <Footer />
    </>
  )
}
