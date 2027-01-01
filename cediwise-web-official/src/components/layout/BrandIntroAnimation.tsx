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

  // Play once per visit. sessionStorage lasts until the tab closes.
  var SEEN_KEY = 'cediwise:brand-intro-seen'
  try {
    if (sessionStorage.getItem(SEEN_KEY)) return finish()
  } catch (error) {
    // Storage unavailable: play the intro.
  }

  var logo = overlay.querySelector('.brand-intro__logo')
  var INTRO_LOGO_SIZE = 128
  // Lands a letter exactly on its twin in the logo, so the badge can grow over it.
  // artworkX: letter centre in cediwise-smooth-light-logo.png's 520px artwork.
  // ink: how far (in em) the drawn letter sits right of its box centre, at its final scale.
  function offsetTo(bounds, artworkX, ink) {
    var target = innerWidth / 2 + (artworkX - 260) * INTRO_LOGO_SIZE / 520
    return target - ink * bounds.height - (bounds.left + bounds.width / 2)
  }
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
  // The sign-in notice can push the header down mid-flight; move the target with it.
  function follow(startTop) {
    if (done) return
    logo.style.translate = '0 ' + (mark.getBoundingClientRect().top - startTop) + 'px'
    requestAnimationFrame(function () { follow(startTop) })
  }
  step('wordmark')
  // Fallback for background tabs, where requestAnimationFrame does not run.
  setTimeout(finish, 3800)
  logo.addEventListener('transitionend', function (event) {
    // The flight is the only time the badge's transform animates.
    if (event.propertyName === 'transform') finish()
  })
  // Time the wordmark hold from the first painted frame, not from parsing.
  requestAnimationFrame(function () {
    if (done) return
    // Marked here so a tab opened in the background still gets its intro.
    try { sessionStorage.setItem(SEEN_KEY, '1') } catch (error) { /* Plays again next load. */ }
    setTimeout(function () {
      overlay.querySelectorAll('.brand-intro__glyph').forEach(function (glyph, index) {
        var bounds = glyph.getBoundingClientRect()
        var offset = index < 4 ? offsetTo(bounds, 154, 0.142) : offsetTo(bounds, 356.5, 0.215)
        glyph.style.setProperty('--brand-glyph-collapse-x', offset + 'px')
      })
      step('collapse')
      setTimeout(function () { step('mark') }, 620)
      setTimeout(function () { aim(); step('fly'); follow(mark.getBoundingClientRect().top) }, 1360)
    }, 500)
  })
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
                style={{ '--brand-glyph-fade-delay': `${fadeOrder * 40}ms` } as CSSProperties}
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
