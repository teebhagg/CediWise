import { createServerFn } from '@tanstack/react-start'
import {
  newsletterSubscriptionSchema,
  subscribeToNewsletter,
} from '../../server/lib/newsletter'
import { safeFailure } from '../../server/lib/safeFailure'
import { PublicRateLimitError } from '../../server/lib/publicRateLimit'

export const subscribeNewsletter = createServerFn({ method: 'POST' })
  .inputValidator(newsletterSubscriptionSchema)
  .handler(async ({ data }) => {
    try {
      return await subscribeToNewsletter(data)
    } catch (error) {
      if (error instanceof PublicRateLimitError) {
        return { success: false as const, message: 'Too many signup attempts. Please try again later.' }
      }
      console.error('[newsletter] subscribe failed', safeFailure(error))
      return {
        success: false as const,
        message: 'Unable to subscribe right now. Please try again shortly.',
      }
    }
  })
