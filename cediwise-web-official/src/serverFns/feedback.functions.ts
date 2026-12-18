import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { safeFailure } from '../../server/lib/safeFailure'
import { createAdminClient } from '../../server/lib/supabase/admin'
import { PublicRateLimitError, consumePublicRateLimit } from '../../server/lib/publicRateLimit'

const FeedbackCategorySchema = z.enum([
  'bug_report',
  'feature_request',
  'general_comment',
])

const FeedbackSubmissionSchema = z.object({
  category: FeedbackCategorySchema,
  rating: z
    .number()
    .int()
    .min(1, 'Rating is required')
    .max(5, 'Rating must be between 1 and 5'),
  feedback_text: z
    .string()
    .trim()
    .min(10, 'Feedback must be at least 10 characters')
    .max(2000, 'Feedback must be at most 2000 characters'),
  email: z
    .string()
    .trim()
    .email('Please enter a valid email address')
    .max(255, 'Email is too long'),
  client_submission_id: z.string().uuid(),
})

export type FeedbackSubmissionInput = z.infer<typeof FeedbackSubmissionSchema>
export type FeedbackCategory = z.infer<typeof FeedbackCategorySchema>

function getSupabaseConfig() {
  const supabaseUrl =
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Supabase is not configured for feedback submission.')
  }

  return { supabaseUrl, serviceRoleKey }
}

async function supabaseRest<T>(
  path: string,
  init: RequestInit & { searchParams?: Record<string, string> } = {},
): Promise<T> {
  const { supabaseUrl, serviceRoleKey } = getSupabaseConfig()

  const url = new URL(`/rest/v1/${path}`, supabaseUrl)
  if (init.searchParams) {
    for (const [key, value] of Object.entries(init.searchParams)) {
      url.searchParams.set(key, value)
    }
  }

  const response = await fetch(url.toString(), {
    ...init,
    signal: AbortSignal.timeout(8_000),
    headers: {
      'Content-Type': 'application/json',
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      ...(init.headers || {}),
    },
  })

  if (!response.ok) {
    const error = new Error('Supabase request failed')
    Object.assign(error, { status: response.status })
    throw error
  }

  if (response.status === 204) return undefined as T

  return (await response.json()) as T
}

export async function getLatestMobileVersion(): Promise<string> {
  const rows = await supabaseRest<Array<{ version: string }>>('app_versions', {
    method: 'GET',
    headers: { Prefer: 'count=exact' },
    searchParams: {
      platform: 'eq.android',
      is_active: 'eq.true',
      order: 'updated_at.desc',
      limit: '1',
      select: 'version',
    },
  })

  const version = rows[0]?.version
  if (!version) {
    throw new Error('Version unavailable, try again shortly.')
  }

  return version
}

export const submitFeedback = createServerFn({ method: 'POST' })
  .inputValidator(FeedbackSubmissionSchema)
  .handler(async ({ data }) => {
    try {
      const admin = createAdminClient()
      const requestId = data.client_submission_id
      const normalizedEmail = data.email.trim().toLowerCase()
      const existing = await admin.from('feedback').select('id').eq('client_submission_id', requestId).eq('email', normalizedEmail).eq('source', 'website_feedback_page').maybeSingle<{id: string}>()
      if (existing.error) throw existing.error
      if (existing.data) return { success: true as const, feedbackId: existing.data.id }
      await consumePublicRateLimit('feedback', data.email, admin)
      const version = await getLatestMobileVersion()
      const insertPayload = {
        category: data.category,
        rating: data.rating,
        feedback_text: data.feedback_text.trim(),
        email: normalizedEmail,
        is_beta: true,
        version,
        source: 'website_feedback_page',
        client_submission_id: requestId,
      }

      const rows = await supabaseRest<Array<{ id: string }>>('feedback', {
        method: 'POST',
        body: JSON.stringify(insertPayload),
        headers: {
          Prefer: 'resolution=ignore-duplicates,return=representation',
        },
        searchParams: {
          select: 'id',
          on_conflict: 'client_submission_id',
        },
      })
      if (rows[0]?.id) return { success: true as const, feedbackId: rows[0].id }
      const duplicate = await admin.from('feedback').select('id').eq('client_submission_id', requestId).eq('email', normalizedEmail).eq('source', 'website_feedback_page').single<{id: string}>()
      if (duplicate.error) throw duplicate.error
      return { success: true as const, feedbackId: duplicate.data.id }
    } catch (error) {
      if (error instanceof PublicRateLimitError) {
        return { success: false as const, message: 'Too many submissions. Please try again later.' }
      }
      console.error('[feedback] submit failed', safeFailure(error))

      return {
        success: false as const,
        message: 'Unable to submit feedback right now. Please try again shortly.',
      }
    }
  })
