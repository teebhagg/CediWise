import { afterEach, expect, it, vi } from 'vitest'
import { getMarkdownPage } from './markdown'
import { PHONE_OTP_SUNSET_AT } from '@/lib/authSunset'

afterEach(() => {
  vi.useRealTimers()
})

it('switches the announcement to recovery guidance at the cutoff', () => {
  vi.useFakeTimers()
  vi.setSystemTime(PHONE_OTP_SUNSET_AT - 1)
  expect(getMarkdownPage('/announcements')).toContain('Email us before 1 February')
  vi.setSystemTime(PHONE_OTP_SUNSET_AT)
  const after = getMarkdownPage('/announcements')
  expect(after).toContain('Phone sign-in has ended')
  expect(after).not.toContain('before 1 February')
})
