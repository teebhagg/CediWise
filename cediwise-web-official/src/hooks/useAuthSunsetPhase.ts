import { useEffect, useState } from 'react'
import type { AuthSunsetPhase } from '@/lib/authSunset'
import { getAuthSunsetPhase, msUntilNextAuthSunsetPhase } from '@/lib/authSunset'

// Longer timeouts overflow and fire at once.
const MAX_TIMEOUT_MS = 2 ** 31 - 1

/**
 * Current phone sign-in phase, updated when a date boundary passes and when the
 * tab becomes visible. `initial` is what the first render shows, so it matches
 * the server.
 */
export function useAuthSunsetPhase(initial?: AuthSunsetPhase) {
  const [phase, setPhase] = useState(initial)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const update = () => {
      clearTimeout(timer)
      const now = Date.now()
      setPhase(getAuthSunsetPhase(now))
      const delay = msUntilNextAuthSunsetPhase(now)
      if (delay !== undefined) timer = setTimeout(update, Math.min(delay, MAX_TIMEOUT_MS))
    }
    update()
    document.addEventListener('visibilitychange', update)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  return phase
}
