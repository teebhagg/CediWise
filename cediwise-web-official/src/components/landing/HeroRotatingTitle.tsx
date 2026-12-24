'use client'

import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { TextAnimate } from '@/components/ui/text-animate'
import { cn } from '@/lib/utils'

const HERO_HEADLINES = [
  'Check your pay before payday',
  "Plan this month's spending",
  'Track your debt payments',
] as const

const ROTATE_MS = 4500

export function HeroRotatingTitle({ className }: { className?: string }) {
  const [tick, setTick] = useState(0)
  const [reduceMotion, setReduceMotion] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduceMotion(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (reduceMotion) return
    const id = window.setInterval(() => {
      setTick((t) => t + 1)
    }, ROTATE_MS)
    return () => clearInterval(id)
  }, [reduceMotion])

  const headline = HERO_HEADLINES[tick % HERO_HEADLINES.length] ?? HERO_HEADLINES[0]

  // The first headline is plain text so it is readable before JavaScript loads.
  if (reduceMotion || tick === 0) {
    return (
      <span className={cn('relative block min-h-[2.6em] sm:min-h-[2.2em]', className)}>
        {HERO_HEADLINES[0]}
      </span>
    )
  }

  return (
    <span className={cn('relative block min-h-[2.6em] sm:min-h-[2.2em]', className)} aria-live="polite">
      <AnimatePresence mode="wait">
        <motion.span
          key={headline}
          className="block"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
        >
          <TextAnimate
            as="span"
            animation="blurInUp"
            by="word"
            startOnView={false}
            duration={0.5}
            delay={0.05}
            accessible={false}
            className="inline"
            children={headline}
          />
        </motion.span>
      </AnimatePresence>
    </span>
  )
}
