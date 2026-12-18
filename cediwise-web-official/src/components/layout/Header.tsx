'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { AppleIcon, GooglePlayIcon } from '@/components/icons/StoreBrandIcons'
import { MenuVertical } from '@/components/ui/menu-vertical'
import {
  CEDIWISE_ANDROID_PLAY_STORE_URL,
  CEDIWISE_IOS_APP_STORE_URL,
} from '@/lib/storeLinks'
import { cn } from '@/lib/utils'

const navItems = [
  { label: 'Pricing', to: '/pricing' },
  { label: 'Feedback', to: '/feedback' },
  { label: 'Changelog', to: '/changelog' },
  { label: 'About', to: '/about' },
  { label: 'Contact', to: '/contact' },
]

export function Header() {
  const [isOpen, setIsOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20)
    window.addEventListener('scroll', handleScroll)
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  // Lock scroll when mobile menu is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = 'unset'
    }
    return () => {
      document.body.style.overflow = 'unset'
    }
  }, [isOpen])

  return (
    <header
      className={cn(
        'fixed z-50 w-full transition-all duration-500 ease-in-out',
        'top-[calc(var(--pricing-announcement-height,0px)+1.25rem)]',
        scrolled ? 'py-3' : 'py-6',
      )}
    >
      <div className="mx-auto px-8 sm:px-14 lg:px-20">
        <nav className="relative flex items-center justify-between">
          {/* Desktop Left Nav */}
          <div className="hidden flex-1 items-center gap-10 lg:flex">
            {navItems.slice(0, 3).map((item) => (
              <Link
                key={item.label}
                to={item.to}
                className="group relative text-sm font-medium text-zinc-400 transition-colors hover:text-white"
              >
                {item.label}
                <span className="absolute -bottom-1 left-0 h-px w-0 bg-primary transition-all duration-300 group-hover:w-full" />
              </Link>
            ))}
          </div>

          <Link
            to="/"
            aria-label="CediWise home"
            className="absolute left-5 top-1/2 flex -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center gap-2 transition-transform duration-300 hover:scale-105 active:scale-95 lg:left-1/2"
          >
            <div className="flex items-center justify-center gap-2.5 backdrop-blur-md">
              <img
                data-brand-logo
                src="/cediwise-smooth-light-logo.png"
                alt="CediWise Logo"
                className="h-10 w-auto"
                loading="eager"
                fetchPriority="high"
              />
            </div>
          </Link>

          {/* Desktop Right Nav & CTA */}
          <div className="hidden flex-1 items-center justify-end gap-10 lg:flex">
            {navItems.slice(3).map((item) => (
              <Link
                key={item.label}
                to={item.to}
                className="group relative text-sm font-medium text-zinc-400 transition-colors hover:text-white"
              >
                {item.label}
                <span className="absolute -bottom-1 left-0 h-px w-0 bg-primary transition-all duration-300 group-hover:w-full" />
              </Link>
            ))}
            <div className="flex items-center gap-2">
              <a
                href={CEDIWISE_ANDROID_PLAY_STORE_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Get CediWise on Google Play"
                title="Google Play"
                className="inline-flex size-11 cursor-pointer items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white backdrop-blur-md transition-colors duration-200 hover:border-white/30 hover:bg-white/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                <GooglePlayIcon className="size-5" />
              </a>
              <a
                href={CEDIWISE_IOS_APP_STORE_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Download CediWise on the App Store"
                title="App Store"
                className="inline-flex size-11 cursor-pointer items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-600/25 text-white backdrop-blur-md transition-colors duration-200 hover:border-emerald-400/50 hover:bg-emerald-600/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/50"
              >
                <AppleIcon className="size-[1.35rem]" />
              </a>
            </div>
          </div>

          {/* Mobile Burger (Framer Component Style) */}
          <div className="lg:hidden ml-auto">
            <button
              type="button"
              onClick={() => setIsOpen(!isOpen)}
              aria-label={
                isOpen ? 'Close navigation menu' : 'Open navigation menu'
              }
              aria-expanded={isOpen}
              aria-controls="mobile-navigation-menu"
              className={cn(
                'group relative z-60 flex size-12 items-center justify-center rounded-2xl backdrop-blur-md transition-all',
                'bg-white/5 hover:bg-white/10',
              )}
            >
              <div className="flex flex-col gap-1.5 items-end justify-center">
                <motion.span
                  animate={
                    isOpen
                      ? { rotate: 45, y: 6, width: '24px' }
                      : { rotate: 0, y: 0, width: '24px' }
                  }
                  className="h-[2px] rounded-full bg-white"
                />
                <motion.span
                  animate={
                    isOpen
                      ? { opacity: 0, x: -10 }
                      : { opacity: 1, x: 0, width: '16px' }
                  }
                  className="h-[2px] rounded-full bg-white"
                />
                <motion.span
                  animate={
                    isOpen
                      ? { rotate: -45, y: -6, width: '24px' }
                      : { rotate: 0, y: 0, width: '24px' }
                  }
                  className="h-[2px] rounded-full bg-white"
                />
              </div>
            </button>
          </div>
        </nav>
      </div>

      {/* Floating Glass Container background (Aave inspired) */}
      <div
        className={cn(
          cn(
            'absolute inset-x-4 top-1 lg:top-0 -z-10 h-16 rounded-3xl backdrop-blur-2xl transition-all duration-700 ease-out sm:inset-x-10',
            'border border-white/5 bg-white/2',
          ),
          scrolled
            ? 'translate-y-0 opacity-100 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.5)]'
            : '-translate-y-full opacity-0',
        )}
      />

      {/* Mobile Menu Overlay (Berlix style) */}
      <AnimatePresence>
        {isOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4 }}
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xl"
            />
            <motion.div
              id="mobile-navigation-menu"
              initial={{ y: '-100%' }}
              animate={{ y: 0 }}
              exit={{ y: '-100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 200 }}
              className="fixed inset-0 z-55 flex flex-col justify-center bg-zinc-950 px-6 pt-24 pb-12"
            >
              <div
                className="absolute left-8"
                style={{
                  top: 'calc(var(--pricing-announcement-height, 0px) + 1.25rem)',
                }}
              >
                <div className="flex items-center gap-3">
                  <img
                    src="/cediwise-smooth-light-logo.png"
                    alt="CediWise"
                    className="h-10 w-auto"
                    loading="lazy"
                  />
                  <span className="text-2xl font-bold text-white tracking-tighter">
                    CediWise
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-8">
                <MenuVertical
                  menuItems={navItems.map(({ label, to }) => ({
                    label,
                    href: to,
                  }))}
                  skew={10}
                  onNavigate={() => setIsOpen(false)}
                />
              </div>

              <div className="mt-12 flex justify-center gap-4 px-10">
                <div onClick={() => setIsOpen(false)}>
                  <a
                    href={CEDIWISE_ANDROID_PLAY_STORE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Get CediWise on Google Play"
                    title="Google Play"
                    className={cn(
                      'inline-flex size-14 cursor-pointer items-center justify-center rounded-2xl border border-white/20 bg-white/10 text-white backdrop-blur-md transition-colors duration-200 hover:border-white/30 hover:bg-white/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40',
                    )}
                  >
                    <GooglePlayIcon className="size-7" />
                  </a>
                </div>
                <div onClick={() => setIsOpen(false)}>
                  <a
                    href={CEDIWISE_IOS_APP_STORE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Download CediWise on the App Store"
                    title="App Store"
                    className={cn(
                      'inline-flex size-14 cursor-pointer items-center justify-center rounded-2xl border border-emerald-400/35 bg-emerald-600/25 text-white backdrop-blur-md transition-colors duration-200 hover:border-emerald-400/50 hover:bg-emerald-600/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/50',
                    )}
                  >
                    <AppleIcon className="size-[1.65rem]" />
                  </a>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </header>
  )
}
