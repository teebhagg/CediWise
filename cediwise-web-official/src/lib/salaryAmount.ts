import { MAX_GROSS_MONTHLY_SALARY } from '@/lib/ghanaTax'

/**
 * Parses the `$amount` URL segment of the salary pages.
 *
 * Accepts whole cedi amounts from GHS 1 to the calculator cap, with optional
 * thousands commas (`5,000`). Returns `null` for anything else: text, signs,
 * decimals, exponents, zero, or values above `MAX_GROSS_MONTHLY_SALARY`.
 */
export function parseSalaryAmount(raw: string): number | null {
  const stripped = raw.replace(/,/g, '')
  if (!/^\d{1,7}$/.test(stripped)) return null
  const n = Number(stripped)
  if (n < 1 || n > MAX_GROSS_MONTHLY_SALARY) return null
  return n
}

/** Canonical URL segment for a parsed amount (`5000`, no commas or leading zeros). */
export function canonicalSalaryAmount(n: number): string {
  return String(n)
}
