'use client'

import { GooglePlayIcon, AppleIcon } from '@/components/icons/StoreBrandIcons'
import {
  CEDIWISE_ANDROID_PLAY_STORE_URL,
  CEDIWISE_IOS_APP_STORE_URL,
} from '@/lib/storeLinks'
import { Link } from '@tanstack/react-router'
import { motion, useReducedMotion } from 'framer-motion'

export function BottomCTA() {
  const shouldReduceMotion = useReducedMotion()

  return (
    <section className="relative overflow-hidden py-24 lg:py-40">
      <div className="container mx-auto px-6">
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 40 }}
          whileInView={shouldReduceMotion ? undefined : { opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          className="relative overflow-hidden rounded-[3rem] border border-white/10 bg-zinc-900/50 p-12 text-center backdrop-blur-2xl lg:p-24"
        >
          {/* Decorative Elements */}
          <div className="absolute -left-10 -top-10 size-40 rounded-full bg-primary/10 blur-3xl" />
          <div className="absolute -right-10 -bottom-10 size-40 rounded-full bg-primary/10 blur-3xl" />

          <div className="relative z-10 mx-auto flex max-w-3xl flex-col items-center gap-6 text-center">
            <h2 className="text-4xl font-bold tracking-tight text-white sm:text-6xl">
              Don&apos;t guess your take-home
            </h2>

            <p className="mx-auto max-w-xl text-lg text-zinc-400">
              Check your estimated take-home pay online. Use the app to plan spending or record business transactions.
            </p>

            <div className="flex flex-col items-center justify-center gap-4 sm:flex-row">
              <Link
                to="/try-salary-calculator"
                className="inline-flex h-14 items-center justify-center rounded-full bg-emerald-600 px-8 text-lg font-bold text-white transition-colors hover:bg-emerald-500"
              >
                Check my pay
              </Link>
            </div>

            <div className="flex flex-col items-center justify-center gap-4 sm:flex-row">
              <a
                href={CEDIWISE_ANDROID_PLAY_STORE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex cursor-pointer items-center justify-center gap-2 h-16 rounded-full border border-white/20 bg-white/10 px-8 text-lg font-bold text-white backdrop-blur-md transition-colors duration-200 hover:border-white/30 hover:bg-white/[0.14] motion-safe:hover:scale-[1.02] motion-reduce:hover:scale-100"
              >
                <GooglePlayIcon className="size-6 shrink-0" />
                Android App
              </a>
              <a
                href={CEDIWISE_IOS_APP_STORE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex cursor-pointer items-center justify-center gap-2 h-16 rounded-full border border-emerald-300/60 bg-emerald-600/70 px-8 text-lg font-bold text-white backdrop-blur-md transition-colors duration-200 hover:border-emerald-400/60 hover:bg-emerald-600/80 motion-safe:hover:scale-[1.02] motion-reduce:hover:scale-100"
              >
                <AppleIcon className="size-[1.35rem] shrink-0" />
                iOS App
              </a>
              {/* <motion.a
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                href="/api/download-latest-apk"
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  buttonVariants({ variant: 'outline', size: 'lg' }),
                  'h-16 gap-3 rounded-2xl border-white/10 bg-white/5 px-8 text-lg font-bold text-white backdrop-blur-sm transition-all hover:bg-white/10',
                )}
              >
                <HugeiconsIcon icon={SmartPhone01Icon} className="size-6" />
                Download APK
                <HugeiconsIcon icon={ArrowRight01Icon} className="size-5" />
              </motion.a> */}
            </div>
          </div>

        </motion.div>
      </div>
    </section>
  )
}
