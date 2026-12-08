import { createServerFn } from '@tanstack/react-start'
import { google } from 'googleapis'
import { betaJoinSchema, isDuplicateGoogleGroupMember } from '../../server/lib/beta'
import { safeFailure } from '../../server/lib/safeFailure'
import { PublicRateLimitError, consumePublicRateLimit } from '../../server/lib/publicRateLimit'
import { createAdminClient } from '../../server/lib/supabase/admin'

const GROUP_EMAIL = 'cediwise-test@googlegroups.com' // Fix if @googlegroups.com

export const joinBetaGroup = createServerFn({ method: 'POST' })
  .inputValidator(betaJoinSchema)
  .handler(async ({ data }) => {
    try {
      await consumePublicRateLimit('beta', data.email, createAdminClient())
      // Auth with service account (server-only secret)
      const auth = new google.auth.GoogleAuth({
        credentials: JSON.parse(process.env.GOOGLE_SERVICE_KEY || '{}'),
        scopes: ['https://www.googleapis.com/auth/admin.directory.group'],
      })
      const admin = google.admin({ version: 'directory_v1', auth })

      // Add member
      await admin.members.insert({
        groupKey: GROUP_EMAIL,
        requestBody: { email: data.email, role: 'MEMBER' },
      }, { timeout: 8_000 })

      return { success: true }
    } catch (err: unknown) {
      if (err instanceof PublicRateLimitError) {
        return { success: false as const, message: 'Too many requests. Please try again later.' }
      }
      // Check for "Member already exists" error
      if (isDuplicateGoogleGroupMember(err)) {
        return { success: true }
      }
      console.error('[beta] group add failed', safeFailure(err))
      throw new Error('Failed to add to beta group — please try again later.')
    }
  })
