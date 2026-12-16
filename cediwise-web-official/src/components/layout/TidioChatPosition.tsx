'use client'

import { useRouterState } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'

declare global {
  interface Window {
    tidioChatApi?: {
      adjustStyles: (styles: string) => string
      on: (event: 'ready', callback: () => void) => void
      removeStyles: (styleHash: string) => void
    }
  }
}

export function TidioChatPosition() {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const pathnameRef = useRef(pathname)
  pathnameRef.current = pathname

  useEffect(() => {
    let styleHash: string | undefined
    let tidioReady = false

    const syncPosition = () => {
      const api = window.tidioChatApi
      if (!api || !tidioReady) return

      const shouldRaiseWidget =
        pathnameRef.current === '/' &&
        window.matchMedia('(max-width: 640px)').matches &&
        window.scrollY < 40

      if (shouldRaiseWidget && !styleHash) {
        // Keep the chat launcher at the viewport edge so its greeting clears
        // the full-width hero buttons on narrow screens.
        styleHash = api.adjustStyles('#tidio { bottom: 0px !important; }')
      } else if (!shouldRaiseWidget && styleHash) {
        api.removeStyles(styleHash)
        styleHash = undefined
      }
    }

    const onTidioReady = () => {
      tidioReady = true
      syncPosition()
    }
    const onTidioReadyEvent = () =>
      window.tidioChatApi?.on('ready', onTidioReady)
    const onRouteChange = () => syncPosition()

    if (window.tidioChatApi) {
      window.tidioChatApi.on('ready', onTidioReady)
    } else {
      document.addEventListener('tidioChat-ready', onTidioReadyEvent, {
        once: true,
      })
    }

    window.addEventListener('scroll', syncPosition, { passive: true })
    window.addEventListener('resize', syncPosition)
    window.addEventListener('cediwise:route-change', onRouteChange)

    return () => {
      document.removeEventListener('tidioChat-ready', onTidioReadyEvent)
      window.removeEventListener('scroll', syncPosition)
      window.removeEventListener('resize', syncPosition)
      window.removeEventListener('cediwise:route-change', onRouteChange)
      if (styleHash) window.tidioChatApi?.removeStyles(styleHash)
    }
  }, [])

  useEffect(() => {
    window.dispatchEvent(new Event('cediwise:route-change'))
  }, [pathname])

  return null
}
