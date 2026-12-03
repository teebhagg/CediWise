import { describe, expect, it } from 'vitest'
import { safeFailure } from './safeFailure'

describe('safeFailure', () => {
  it('keeps known runtime error categories without including their message', () => {
    expect(safeFailure(new TypeError('email=person@example.com'))).toEqual({
      kind: 'known_error',
      name: 'TypeError',
    })
  })

  it('keeps stable database codes without including database details', () => {
    expect(safeFailure({ code: '23505', details: 'private user data' })).toEqual({
      kind: 'database_error',
      code: '23505',
    })
  })

  it('keeps bounded provider status without response body data', () => {
    expect(safeFailure({ status: 503, body: 'private provider response' })).toEqual({
      kind: 'provider_error',
      status: 503,
    })
  })

  it('normalizes numeric provider codes to a status only', () => {
    expect(safeFailure({ code: 409, message: 'private email' })).toEqual({
      kind: 'provider_error',
      status: 409,
    })
  })

  it('does not emit arbitrary error names, codes, or messages', () => {
    expect(safeFailure({ name: 'private@example.com', code: 'email@example.com', message: 'sensitive' })).toEqual({
      kind: 'unknown_error',
    })
  })
})
