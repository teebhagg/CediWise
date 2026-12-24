'use client'

import { Link, useRouterState } from '@tanstack/react-router'
import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAuthSunsetPhase } from '@/hooks/useAuthSunsetPhase'
import { isAuthSunsetReleaseEnabled } from '@/lib/authSunset'

const DISMISS_STORAGE_KEY = 'cediwise:sign-in-notice-dismissed'

export function SignInNoticeBanner() {
  const bannerRef = useRef<HTMLDivElement>(null)
  // Hidden until mounted: the date and dismissal are only known in the browser.
  const phase = useAuthSunsetPhase()
  const [dismissed, setDismissed] = useState(true)
  const onNoticePage = useRouterState({
    select: (state) => state.location.pathname === '/sign-in-changes',
  })
  const visible = !dismissed && phase === 'transition' && !onNoticePage

  useEffect(() => {
    try {
      if (localStorage.getItem(DISMISS_STORAGE_KEY) === '1') return
    } catch {
      // Storage unavailable: show the notice.
    }
    setDismissed(false)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    const banner = bannerRef.current
    if (!visible || !banner) {
      root.style.setProperty('--pricing-announcement-height', '0px')
      return
    }

    const syncHeight = () => {
      root.style.setProperty('--pricing-announcement-height', `${banner.offsetHeight}px`)
    }
    syncHeight()
    const observer = new ResizeObserver(syncHeight)
    observer.observe(banner)
    return () => {
      observer.disconnect()
      root.style.setProperty('--pricing-announcement-height', '0px')
    }
  }, [visible])

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, '1')
    } catch {
      // Keep dismissal available when browser storage is unavailable.
    }
    setDismissed(true)
  }

  if (!visible) return null

  return (
    <div ref={bannerRef} className="fixed inset-x-0 top-0 z-[60] border-b border-emerald-500/25 bg-emerald-950/95 backdrop-blur-md" role="region" aria-label="CediWise sign-in notice">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5 text-center text-sm text-emerald-50 sm:px-6 sm:py-3">
        <span className="min-w-0 flex-1">
          {isAuthSunsetReleaseEnabled()
            ? 'Phone sign-in ends 1 February 2027. Use Google or Apple.'
            : 'Phone sign-in is changing from 1 February 2027.'}
        </span>
        <Link
          to="/sign-in-changes"
          className="shrink-0 font-medium text-white underline decoration-emerald-400/70 underline-offset-2 hover:text-emerald-100"
        >
          What to do
        </Link>
        <button type="button" onClick={dismiss} className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-emerald-200/90 transition-colors hover:bg-emerald-800/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/50" aria-label="Dismiss sign-in notice">
          <X className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  )
}
