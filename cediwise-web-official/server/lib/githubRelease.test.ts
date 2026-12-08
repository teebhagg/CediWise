import { describe, expect, it } from 'vitest'
import { latestApkDownload } from './githubRelease'

describe('latestApkDownload', () => {
  it('accepts only an APK release asset from the configured GitHub repository', () => {
    expect(latestApkDownload({
      assets: [{
        name: 'cediwise.apk',
        browser_download_url: 'https://github.com/teebhagg/CediWise/releases/download/v1/cediwise.apk',
      }],
    }, 'teebhagg/CediWise')).toEqual({
      kind: 'found',
      url: 'https://github.com/teebhagg/CediWise/releases/download/v1/cediwise.apk',
    })
  })

  it('distinguishes a valid release without an APK from malformed metadata', () => {
    expect(latestApkDownload({ assets: [] }, 'teebhagg/CediWise')).toEqual({ kind: 'not_found' })
    expect(latestApkDownload({ assets: 'invalid' }, 'teebhagg/CediWise')).toEqual({ kind: 'invalid_metadata' })
  })

  it('rejects external, credentialed, and wrong-repository download targets', () => {
    for (const browser_download_url of [
      'https://attacker.example/releases/file.apk',
      'https://user:password@github.com/teebhagg/CediWise/releases/download/v1/file.apk',
      'https://github.com/other/repo/releases/download/v1/file.apk',
    ]) {
      expect(latestApkDownload({ assets: [{ name: 'app.apk', browser_download_url }] }, 'teebhagg/CediWise')).toEqual({
        kind: 'invalid_metadata',
      })
    }
  })
})
