/** Center hero phone — likely LCP candidate on the homepage. */
export const HERO_LCP_IMAGE_SRC = '/assets/ios/img-13.webp'

/** Rendered width of the center phone; the preload must use the same value. */
export const HERO_PRIMARY_PHONE_SIZES =
  '(min-width: 1536px) clamp(255px, 29vh, 401px), (min-width: 1024px) 17vw, 35vw'

/** 480/720/1080px wide copies of an app screenshot; the browser picks by `sizes`. */
export function screenshotSrcSet(src: string): string {
  const base = src.replace(/\.webp$/, '')
  return `${base}-480.webp 480w, ${src} 720w, ${base}-1080.webp 1080w`
}
