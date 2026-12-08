import {
  computeGhanaTax2026Monthly,
  GHANA_TAX_FALLBACK_2026,
} from '../ghanaTax'
import { describe, expect, it } from 'vitest'

describe('computeGhanaTax2026Monthly', () => {
  it('calculates SSNIT at 5.5% of gross', () => {
    const result = computeGhanaTax2026Monthly(1000)
    expect(result.ssnit).toBeCloseTo(55, 2)
  })

  it('caps SSNIT at maximum insurable earnings', () => {
    const result = computeGhanaTax2026Monthly(100_000)
    expect(result.ssnit).toBeCloseTo(69_000 * 0.055, 2)
  })

  it('applies 0% PAYE for chargeable income within first band', () => {
    const result = computeGhanaTax2026Monthly(500)
    expect(result.paye).toBe(0)
  })

  it('applies progressive bands for higher income', () => {
    const result = computeGhanaTax2026Monthly(2000)
    expect(result.paye).toBe(210.35)
  })

  it('calculates net take-home = gross - ssnit - paye', () => {
    const result = computeGhanaTax2026Monthly(3000)
    expect(result.netTakeHome).toBeCloseTo(
      3000 - result.ssnit - result.paye,
      2,
    )
  })

  it('returns zeros for invalid salary', () => {
    const result = computeGhanaTax2026Monthly(-5000)
    expect(result.ssnit).toBe(0)
    expect(result.paye).toBe(0)
    expect(result.netTakeHome).toBe(0)
  })

  it('defaults to GHANA_TAX_FALLBACK_2026 config', () => {
    const withDefault = computeGhanaTax2026Monthly(1000)
    const withExplicit = computeGhanaTax2026Monthly(
      1000,
      GHANA_TAX_FALLBACK_2026,
    )
    expect(withDefault).toEqual(withExplicit)
  })

  it('rounds SSNIT before PAYE for fractional salaries', () => {
    const result = computeGhanaTax2026Monthly(1000.1)
    expect(result.ssnit).toBe(55.01)
    expect(result.chargeableIncome).toBe(945.09)
    expect(result.paye).toBe(44.99)
    expect(result.netTakeHome).toBe(900.1)
  })

  it.each([[73, 4.02], [609, 33.5]])('rounds exact half-cent SSNIT ties half up for GHS %s', (gross, ssnit) => {
    expect(computeGhanaTax2026Monthly(gross).ssnit).toBe(ssnit)
  })

  it('calculates PAYE from integer-pesewa chargeable income at a half-cent tie', () => {
    const result = computeGhanaTax2026Monthly(622.54)
    expect(result.ssnit).toBe(34.24)
    expect(result.chargeableIncome).toBe(588.3)
    expect(result.paye).toBe(0.02)
    expect(result.netTakeHome).toBe(588.28)
  })
})
