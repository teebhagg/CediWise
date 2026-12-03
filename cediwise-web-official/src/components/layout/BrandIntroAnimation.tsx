'use client'

import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, TransitionEvent } from 'react'

const WORDMARK_HOLD_MS = 650
const COLLAPSE_DURATION_MS = 1050
const MONOGRAM_HOLD_MS = 850
const LOGO_HOLD_MS = 600
const FLIGHT_DURATION_MS = 1850
const INTRO_LOGO_SIZE = 128
const LOGO_ARTWORK_SIZE = 520
const LOGO_ARTWORK_CENTER_X = 260
// Letter centers measured in cediwise-smooth-light-logo.png's 520px artwork.
const LOGO_C_CENTER_X = 155
const LOGO_W_CENTER_X = 357
const WORDMARK = 'CediWise'
const C_INDEX = 0
const W_INDEX = 4

type BrandIntro = {
  phase: 'wordmark' | 'collapse' | 'mark' | 'fly'
  targetX: number
  targetY: number
  targetScale: number
  glyphOffsets: Array<number>
}

export function BrandIntroAnimation() {
  const [intro, setIntro] = useState<BrandIntro | null>(null)
  const glyphRefs = useRef<Array<HTMLSpanElement>>([])
  const finishRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let startFrame = 0
    let measureFrame = 0
    let wordmarkTimer = 0
    let collapseTimer = 0
    let monogramTimer = 0
    let logoTimer = 0
    let fallbackTimer = 0
    let finished = false

    const start = () => {
      const mark = document.querySelector<HTMLElement>('[data-brand-logo]')
      if (!mark) return

      const measureTarget = () => {
        const rect = mark.getBoundingClientRect()
        if (!rect.width || !rect.height) return null

        return {
          targetX: rect.left + rect.width / 2 - window.innerWidth / 2,
          targetY: rect.top + rect.height / 2 - window.innerHeight / 2,
          targetScale: rect.width / INTRO_LOGO_SIZE,
        }
      }
      const target = measureTarget()
      if (!target) return

      document.documentElement.dataset.brandIntro = 'wordmark'
      setIntro({
        phase: 'wordmark',
        ...target,
        glyphOffsets: Array.from({ length: WORDMARK.length }, () => 0),
      })

      const finish = () => {
        if (finished) return
        finished = true
        window.clearTimeout(wordmarkTimer)
        window.clearTimeout(collapseTimer)
        window.clearTimeout(monogramTimer)
        window.clearTimeout(logoTimer)
        window.clearTimeout(fallbackTimer)
        delete document.documentElement.dataset.brandIntro
        setIntro(null)
      }
      finishRef.current = finish
      fallbackTimer = window.setTimeout(
        finish,
        WORDMARK_HOLD_MS +
          COLLAPSE_DURATION_MS +
          MONOGRAM_HOLD_MS +
          LOGO_HOLD_MS +
          FLIGHT_DURATION_MS +
          200,
      )

      // Let the wordmark paint before its glyphs fold together.
      measureFrame = window.requestAnimationFrame(() => {
        measureFrame = window.requestAnimationFrame(() => {
          const glyphs = glyphRefs.current.slice(0, WORDMARK.length)
          const c = glyphs[C_INDEX]?.getBoundingClientRect()
          const w = glyphs[W_INDEX]?.getBoundingClientRect()
          if (!c || !w) return finish()

          const logoCenterX = window.innerWidth / 2
          const logoScale = INTRO_LOGO_SIZE / LOGO_ARTWORK_SIZE
          const anchors: [number, number] = [
            logoCenterX + (LOGO_C_CENTER_X - LOGO_ARTWORK_CENTER_X) * logoScale,
            logoCenterX + (LOGO_W_CENTER_X - LOGO_ARTWORK_CENTER_X) * logoScale,
          ]
          const offsets = glyphs.map((glyph, index) => {
            const bounds = glyph.getBoundingClientRect()
            const anchor = index < W_INDEX ? anchors[0] : anchors[1]
            return anchor - (bounds.left + bounds.width / 2)
          })

          wordmarkTimer = window.setTimeout(() => {
            document.documentElement.dataset.brandIntro = 'collapse'
            setIntro((current) =>
              current
                ? { ...current, phase: 'collapse', glyphOffsets: offsets }
                : current,
            )
            collapseTimer = window.setTimeout(() => {
              monogramTimer = window.setTimeout(() => {
                const latestTarget = measureTarget()
                document.documentElement.dataset.brandIntro = 'mark'
                setIntro((current) =>
                  current ? { ...current, phase: 'mark' } : current,
                )
                logoTimer = window.setTimeout(() => {
                  const flightTarget = measureTarget() ?? latestTarget ?? target
                  document.documentElement.dataset.brandIntro = 'fly'
                  setIntro((current) =>
                    current
                      ? { ...current, ...flightTarget, phase: 'fly' }
                      : current,
                  )
                }, LOGO_HOLD_MS)
              }, MONOGRAM_HOLD_MS)
            }, COLLAPSE_DURATION_MS)
          }, WORDMARK_HOLD_MS)
        })
      })
    }

    // Let the announcement banner and fixed header settle before measuring the destination.
    startFrame = window.requestAnimationFrame(() => {
      startFrame = window.requestAnimationFrame(start)
    })

    return () => {
      window.cancelAnimationFrame(startFrame)
      window.cancelAnimationFrame(measureFrame)
      window.clearTimeout(wordmarkTimer)
      window.clearTimeout(collapseTimer)
      window.clearTimeout(monogramTimer)
      window.clearTimeout(logoTimer)
      window.clearTimeout(fallbackTimer)
      delete document.documentElement.dataset.brandIntro
      finishRef.current = null
    }
  }, [])

  if (!intro) return null

  const style = {
    '--brand-intro-size': `${INTRO_LOGO_SIZE}px`,
    '--brand-intro-x': `${intro.targetX}px`,
    '--brand-intro-y': `${intro.targetY}px`,
    '--brand-intro-scale': intro.targetScale,
  } as CSSProperties

  const finishOnArrival = (event: TransitionEvent<HTMLImageElement>) => {
    if (intro.phase === 'fly' && event.propertyName === 'transform') {
      finishRef.current?.()
    }
  }

  return (
    <div
      className="brand-intro"
      data-phase={intro.phase}
      style={style}
      aria-hidden="true"
    >
      <div className="brand-intro__wordmark" aria-hidden="true">
        {Array.from(WORDMARK).map((letter, index) => {
          const keep = index === C_INDEX || index === W_INDEX
          const fadeOrder = keep
            ? 0
            : index < W_INDEX
              ? W_INDEX - index - 1
              : index - W_INDEX

          return (
            <span
              key={`${letter}-${index}`}
              ref={(node) => {
                if (node) glyphRefs.current[index] = node
              }}
              className="brand-intro__glyph"
              data-keep={keep ? 'true' : 'false'}
              style={
                {
                  '--brand-glyph-collapse-x': `${intro.glyphOffsets[index] ?? 0}px`,
                  '--brand-glyph-fade-delay': `${fadeOrder * 45}ms`,
                } as CSSProperties
              }
            >
              {letter}
            </span>
          )
        })}
      </div>
      <img
        className="brand-intro__logo"
        src="/cediwise-smooth-light-logo.png"
        alt=""
        width={520}
        height={520}
        fetchPriority="high"
        onTransitionEnd={finishOnArrival}
      />
    </div>
  )
}
