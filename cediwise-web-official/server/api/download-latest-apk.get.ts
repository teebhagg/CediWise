import { defineEventHandler, sendRedirect, setResponseHeaders, setResponseStatus } from "nitro/h3"
import { latestApkDownload } from "../lib/githubRelease"
import { safeFailure } from "../lib/safeFailure"

const GITHUB_REPO = process.env.GITHUB_REPO ?? 'teebhagg/CediWise'
const API_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`

// Cache for 5 minutes
const CACHE_MAX_AGE = 300
const GITHUB_TIMEOUT_MS = 8_000

export default defineEventHandler(async (event) => {
  try {
    const res = await fetch(API_URL, {
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(process.env.GITHUB_TOKEN && {
          Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        }),
      },
    })

    if (!res.ok) {
      const error = new Error('GitHub release lookup failed')
      Object.assign(error, { status: res.status })
      throw error
    }

    const release = latestApkDownload(await res.json(), GITHUB_REPO)
    if (release.kind === 'invalid_metadata') {
      setResponseStatus(event, 502)
      return { error: 'Invalid release metadata' }
    }

    if (release.kind === 'not_found') {
      setResponseStatus(event, 404)
      return { error: 'No APK asset found' }
    }

    setResponseHeaders(event, {
      'Cache-Control': `public, s-maxage=${CACHE_MAX_AGE}, stale-while-revalidate`,
    })

    return sendRedirect(event, release.url, 302)
  } catch (error) {
    console.error('[apk-download] release lookup failed', safeFailure(error))
    setResponseStatus(event, 500)
    return { error: 'Download temporarily unavailable' }
  }
})
