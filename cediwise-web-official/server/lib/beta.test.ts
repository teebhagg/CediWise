import { describe, expect, it } from 'vitest'
import { betaJoinSchema, isDuplicateGoogleGroupMember } from './beta'

describe('beta join contract', () => {
  it('normalizes whitespace and bounds public contact fields', () => {
    expect(betaJoinSchema.parse({ name: '  Ama  ', email: '  AMA@example.com  ' })).toEqual({
      name: 'Ama',
      email: 'ama@example.com',
    })
    expect(() => betaJoinSchema.parse({ name: 'a'.repeat(121), email: 'a@example.com' })).toThrow()
    expect(() => betaJoinSchema.parse({ name: 'Ama', email: 'a'.repeat(250) + '@example.com' })).toThrow()
  })

  it('treats an existing member response as successful and rejects other errors', () => {
    expect(isDuplicateGoogleGroupMember({ code: 409 })).toBe(true)
    expect(isDuplicateGoogleGroupMember({ errors: [{ reason: 'duplicate' }] })).toBe(true)
    expect(isDuplicateGoogleGroupMember({ errors: [{ reason: 'forbidden' }] })).toBe(false)
    expect(isDuplicateGoogleGroupMember(new Error('duplicate'))).toBe(false)
  })
})
