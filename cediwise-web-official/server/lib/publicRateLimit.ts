import { createHmac } from 'node:crypto'
import { createAdminClient } from './supabase/admin'
import type { SupabaseClient } from '@supabase/supabase-js'

export const PUBLIC_ROUTE_LIMITS = {
  report: { windowSeconds: 600, perEmail: 3, overall: 50 },
  feedback: { windowSeconds: 600, perEmail: 3, overall: 50 },
  newsletter: { windowSeconds: 3600, perEmail: 3, overall: 25 },
  beta: { windowSeconds: 86400, perEmail: 3, overall: 25 },
} as const

export type PublicRoute = keyof typeof PUBLIC_ROUTE_LIMITS

export class PublicRateLimitError extends Error {
  constructor(readonly retryAfterSeconds = 60) {
    super('Too many requests. Please try again later.')
    this.name = 'PublicRateLimitError'
  }
}

function emailHash(route: PublicRoute, email: string) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!secret) throw new Error('Public rate limiting is not configured.')
  return createHmac('sha256', secret)
    .update(`web-public-rate-limit:${route}:${email.trim().toLowerCase()}`, 'utf8')
    .digest('hex')
}

export async function consumePublicRateLimit(
  route: PublicRoute,
  email: string,
  admin: SupabaseClient = createAdminClient(),
) {
  const limit = PUBLIC_ROUTE_LIMITS[route]
  const query = admin.rpc('consume_web_service_rate_limit', {
    p_route: route,
    p_subject_hash: emailHash(route, email),
  })
  const { data, error } = await query.abortSignal(AbortSignal.timeout(5_000))
  if (error) throw new Error('Public rate limiting is unavailable.')
  const result = Array.isArray(data) ? data[0] : data
  if (!result || typeof result.allowed !== 'boolean') {
    throw new Error('Public rate limiting returned an invalid response.')
  }
  if (!result.allowed) {
    throw new PublicRateLimitError(Number(result.retry_after_seconds) || limit.windowSeconds)
  }
}
