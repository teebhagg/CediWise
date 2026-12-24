import { createFileRoute } from '@tanstack/react-router'
import { Footer } from '@/components/layout/Footer'
import { getAuthSunsetPhase } from '@/lib/authSunset'
import { createPageHead } from '@/lib/seo'

export const Route = createFileRoute('/sign-in-changes')({
  component: SignInChangesPage,
  head: () =>
    createPageHead({
      path: '/sign-in-changes',
      title: 'Phone sign-in is ending',
      description:
        'Phone sign-in ends on 1 February 2027. CediWise will use Google and Apple sign-in only.',
    }),
})

function SignInChangesPage() {
  const ended = getAuthSunsetPhase() === 'otp-retired'

  return (
    <>
      <main className="min-h-screen px-4 pb-20 pt-32 text-zinc-50 sm:px-6 sm:pt-36">
        <div className="mx-auto max-w-2xl">
          <h1 className="text-4xl font-medium tracking-[-0.035em]">
            {ended ? 'Phone sign-in has ended' : 'Phone sign-in ends on 1 February 2027'}
          </h1>
          <p className="mt-5 leading-7 text-zinc-300">
            {ended
              ? 'CediWise now uses Google and Apple sign-in only.'
              : 'From that date, CediWise will use Google and Apple sign-in only. Add one of them to your account before then.'}
          </p>
          <p className="mt-4 leading-7 text-zinc-300">
            In the CediWise mobile app, open Profile, then Account security. Google works on iPhone and Android; Apple works on supported iPhones and iPads. Linking keeps your existing account and data.
          </p>
          <p className="mt-4 leading-7 text-zinc-400">
            If you cannot see that option or cannot get into your account, email{' '}
            <a className="text-emerald-300 underline underline-offset-4" href="mailto:joshua.ansah@cediwise.app?subject=CediWise%20account%20recovery">
              joshua.ansah@cediwise.app
            </a>
            .
          </p>
        </div>
      </main>
      <Footer />
    </>
  )
}
