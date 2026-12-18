import { z } from 'zod'

export const betaJoinSchema = z.object({
  name: z.string().trim().min(1, 'Name required').max(120, 'Name is too long'),
  email: z.string().trim().email('Invalid email').max(255, 'Email is too long').transform((value) => value.toLowerCase()),
})

export function isDuplicateGoogleGroupMember(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  if ('code' in error && error.code === 409) return true
  if (!('errors' in error) || !Array.isArray(error.errors)) return false

  return error.errors.some(
    (item: unknown) =>
      item !== null &&
      typeof item === 'object' &&
      'reason' in item &&
      item.reason === 'duplicate',
  )
}
