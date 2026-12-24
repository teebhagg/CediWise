import { createFileRoute } from '@tanstack/react-router'
import { Footer } from '@/components/layout/Footer'
import { useAuthSunsetPhase } from '@/hooks/useAuthSunsetPhase'
import { getAuthSunsetPhase, isAuthSunsetReleaseEnabled } from '@/lib/authSunset'
import { createPageHead } from '@/lib/seo'

export const Route = createFileRoute('/sign-in-changes')({
  component: SignInChangesPage,
  // Serialized with the page so server and browser first render the same phase.
  loader: () => ({ phase: getAuthSunsetPhase() }),
  head: () =>
    createPageHead({
      path: '/sign-in-changes',
      title: 'Phone sign-in changes',
      description: isAuthSunsetReleaseEnabled()
        ? 'Phone sign-in ends on 1 February 2027. CediWise will use Google and Apple sign-in only.'
        : 'Phone sign-in is changing. The announced date is 1 February 2027.',
    }),
})

function SignInChangesPage() {
  const ended = useAuthSunsetPhase(Route.useLoaderData().phase) === 'otp-retired'
  // Linking steps stay hidden until the app release that offers them is verified.
  const released = isAuthSunsetReleaseEnabled()

  return (
    <>
      <main className="min-h-screen px-4 pb-20 pt-32 text-zinc-50 sm:px-6 sm:pt-36">
        <div className="mx-auto max-w-2xl">
          <h1 className="text-4xl font-medium tracking-[-0.035em]">
            {!released
              ? 'Phone sign-in is changing'
              : ended
                ? 'Phone sign-in has ended'
                : 'Phone sign-in ends on 1 February 2027'}
          </h1>
          {released ? (
            <>
              <p className="mt-5 leading-7 text-zinc-300">
                {ended
                  ? 'CediWise now uses Google and Apple sign-in only.'
                  : 'From that date, CediWise will use Google and Apple sign-in only. Add one of them to your account before then.'}
              </p>
              <p className="mt-4 leading-7 text-zinc-300">
                In the CediWise mobile app, open Profile, then Account security. Google works on iPhone and Android; Apple works on supported iPhones and iPads. Linking keeps your existing account and data.
              </p>
            </>
          ) : (
            <p className="mt-5 leading-7 text-zinc-300">
              {ended
                ? 'The announced phone sign-in change date was 1 February 2027. Contact support for current account recovery guidance.'
                : 'CediWise is preparing to move from phone sign-in to Google and Apple. The announced date is 1 February 2027. Contact support for guidance on your account.'}
            </p>
          )}
          <p className="mt-4 leading-7 text-zinc-400">
            {released ? 'If you cannot see that option or cannot get into your account, email' : 'Email'}{' '}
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
