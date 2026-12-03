import { describe, expect, it } from 'vitest'
import { MAX_GROSS_MONTHLY_SALARY } from '@/lib/ghanaTax'
import { canonicalSalaryAmount, parseSalaryAmount } from '@/lib/salaryAmount'

describe('parseSalaryAmount', () => {
  it.each([
    ['5000', 5000],
    ['5,000', 5000],
    ['005000', 5000],
    ['1', 1],
    [String(MAX_GROSS_MONTHLY_SALARY), MAX_GROSS_MONTHLY_SALARY],
  ])('accepts %s', (raw, expected) => {
    expect(parseSalaryAmount(raw)).toBe(expected)
  })

  it.each([
    'abc',
    '5000abc',
    '-5',
    '0',
    '000',
    '0.5',
    '1e9',
    '99999999999',
    String(MAX_GROSS_MONTHLY_SALARY + 1),
    '',
    ' ',
    '<script>',
  ])('rejects %s', (raw) => {
    expect(parseSalaryAmount(raw)).toBeNull()
  })

  it('normalises to a comma-free, zero-free segment', () => {
    expect(canonicalSalaryAmount(5000)).toBe('5000')
  })
})
