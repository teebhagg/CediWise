/** Center hero phone — likely LCP candidate on the homepage. */
export const HERO_LCP_IMAGE_SRC = '/assets/ios/img-13.webp'

/** 480/720/1080px wide copies of an app screenshot; the browser picks by `sizes`. */
export function screenshotSrcSet(src: string): string {
  const base = src.replace(/\.webp$/, '')
  return `${base}-480.webp 480w, ${src} 720w, ${base}-1080.webp 1080w`
}
