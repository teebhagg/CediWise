import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { PUBLIC_ROUTE_LIMITS, consumePublicRateLimit } from './publicRateLimit'
import type { SupabaseClient } from '@supabase/supabase-js'

const SECRET = 'public-rate-limit-test-secret'

function fakeAdmin(result: { data?: unknown; error?: unknown }) {
  let recorded: { name: string; args: Record<string, unknown> } | undefined
  const client = {
    rpc(name: string, args: Record<string, unknown>) {
      recorded = { name, args }
      return { abortSignal: () => Promise.resolve(result) }
    },
  }
  return { client: client as unknown as SupabaseClient, recorded: () => recorded }
}

afterEach(() => { delete process.env.SUPABASE_SERVICE_ROLE_KEY })

describe('public service rate limits', () => {
  it('uses the approved independent route policies', () => {
    expect(PUBLIC_ROUTE_LIMITS).toEqual({
      report: { windowSeconds: 600, perEmail: 3, overall: 50 },
      feedback: { windowSeconds: 600, perEmail: 3, overall: 50 },
      newsletter: { windowSeconds: 3600, perEmail: 3, overall: 25 },
      beta: { windowSeconds: 86400, perEmail: 3, overall: 25 },
    })
  })

  it('sends only a route-scoped HMAC of normalized email to the atomic RPC', async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = SECRET
    const { client, recorded } = fakeAdmin({ data: [{ allowed: true, retry_after_seconds: 0 }] })
    await consumePublicRateLimit('feedback', '  Person@Example.com ', client)
    const expected = createHmac('sha256', SECRET)
      .update('web-public-rate-limit:feedback:person@example.com')
      .digest('hex')
    expect(recorded()).toEqual({
      name: 'consume_web_service_rate_limit',
      args: { p_route: 'feedback', p_subject_hash: expected },
    })
  })

  it('rejects exhausted buckets with a bounded retry interval', async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = SECRET
    const { client } = fakeAdmin({ data: [{ allowed: false, retry_after_seconds: 42 }] })
    await expect(consumePublicRateLimit('report', 'person@example.com', client))
      .rejects.toMatchObject({ name: 'PublicRateLimitError', retryAfterSeconds: 42 })
  })

  it('fails closed on RPC errors and malformed results', async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = SECRET
    const dbError = fakeAdmin({ data: null, error: { code: '08000' } })
    await expect(consumePublicRateLimit('newsletter', 'person@example.com', dbError.client))
      .rejects.toThrow('Public rate limiting is unavailable.')
    const malformed = fakeAdmin({ data: [{ allowed: 'yes' }] })
    await expect(consumePublicRateLimit('beta', 'person@example.com', malformed.client))
      .rejects.toThrow('Public rate limiting returned an invalid response.')
  })
})
