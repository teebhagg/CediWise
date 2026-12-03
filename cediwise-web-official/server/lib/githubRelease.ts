import { z } from 'zod'

const latestReleaseSchema = z.object({
  assets: z.array(z.object({
    name: z.string(),
    browser_download_url: z.string().url(),
  })).max(100).optional(),
})

export type LatestApkResult =
  | { kind: 'found'; url: string }
  | { kind: 'not_found' }
  | { kind: 'invalid_metadata' }

export function latestApkDownload(value: unknown, repository: string): LatestApkResult {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) return { kind: 'invalid_metadata' }

  const parsed = latestReleaseSchema.safeParse(value)
  if (!parsed.success) return { kind: 'invalid_metadata' }

  const asset = parsed.data.assets?.find(({ name }) => name.toLowerCase().endsWith('.apk'))
  if (!asset) return { kind: 'not_found' }

  const url = new URL(asset.browser_download_url)
  const expectedPath = `/${repository}/releases/download/`
  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'github.com' ||
    url.port !== '' ||
    url.username ||
    url.password ||
    !url.pathname.startsWith(expectedPath)
  ) {
    return { kind: 'invalid_metadata' }
  }

  return { kind: 'found', url: url.toString() }
}
