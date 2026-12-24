import type { CSSProperties } from 'react'

// Rendered on the server and driven by an inline script, so the intro is the
// first thing painted and never waits for the app bundle to load.
const WORDMARK = 'CediWise'
const W_INDEX = 4

const INTRO_SCRIPT = `(function () {
  var overlay = document.querySelector('.brand-intro')
  var mark = document.querySelector('[data-brand-logo]')
  var root = document.documentElement
  var done = false
  function finish() {
    if (done) return
    done = true
    delete root.dataset.brandIntro
    if (overlay) overlay.style.display = 'none'
  }
  if (!overlay || !mark || matchMedia('(prefers-reduced-motion: reduce)').matches) return finish()

  var INTRO_LOGO_SIZE = 128
  // Letter centres measured in cediwise-smooth-light-logo.png's 520px artwork.
  var anchor = function (artworkX) { return innerWidth / 2 + (artworkX - 260) * INTRO_LOGO_SIZE / 520 }
  function step(phase) {
    root.dataset.brandIntro = phase
    overlay.dataset.phase = phase
  }
  function aim() {
    var rect = mark.getBoundingClientRect()
    if (!rect.width) return
    overlay.style.setProperty('--brand-intro-x', rect.left + rect.width / 2 - innerWidth / 2 + 'px')
    overlay.style.setProperty('--brand-intro-y', rect.top + rect.height / 2 - innerHeight / 2 + 'px')
    overlay.style.setProperty('--brand-intro-scale', rect.width / INTRO_LOGO_SIZE)
  }
  step('wordmark')
  setTimeout(finish, 1070)
  overlay.querySelector('.brand-intro__logo').addEventListener('transitionend', function (event) {
    if (overlay.dataset.phase === 'fly' && event.propertyName === 'transform') finish()
  })
  setTimeout(function () {
    overlay.querySelectorAll('.brand-intro__glyph').forEach(function (glyph, index) {
      var bounds = glyph.getBoundingClientRect()
      var offset = anchor(index < 4 ? 155 : 357) - (bounds.left + bounds.width / 2)
      glyph.style.setProperty('--brand-glyph-collapse-x', offset + 'px')
    })
    step('collapse')
    setTimeout(function () { aim(); step('mark') }, 350)
    setTimeout(function () { aim(); step('fly') }, 450)
  }, 120)
})()`

export function BrandIntroAnimation() {
  return (
    <>
      <div className="brand-intro" data-phase="wordmark" aria-hidden="true" suppressHydrationWarning>
        <div className="brand-intro__wordmark">
          {Array.from(WORDMARK).map((letter, index) => {
            const keep = index === 0 || index === W_INDEX
            const fadeOrder = keep ? 0 : index < W_INDEX ? W_INDEX - index - 1 : index - W_INDEX

            return (
              <span
                key={`${letter}-${index}`}
                className="brand-intro__glyph"
                data-keep={keep ? 'true' : 'false'}
                style={{ '--brand-glyph-fade-delay': `${fadeOrder * 45}ms` } as CSSProperties}
                suppressHydrationWarning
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
        />
      </div>
      <noscript>
        <style>{'.brand-intro{display:none}'}</style>
      </noscript>
      <script dangerouslySetInnerHTML={{ __html: INTRO_SCRIPT }} />
    </>
  )
}
