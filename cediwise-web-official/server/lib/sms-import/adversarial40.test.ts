import { describe, expect, it } from 'vitest'
import { smsImportBodySchema, structuredCandidateSchema } from './types'

const NOW = new Date().toISOString()

const validCandidate = {
  schemaVersion: 1,
  clientImportId: 'sms-10000001',
  provider: 'mtn_momo',
  eventType: 'merchant_payment',
  principalPesewas: 1250,
  feePesewas: 0,
  receivedAt: NOW,
  counterparty: 'TEST SHOP',
  receiptId: null,
  reversedReceiptId: null,
  parserVersion: '1',
  confidence: 'high',
  classification: 'expense',
  categoryId: null,
}

describe('SMS API adversarial cases 61-71: valid candidate boundaries', () => {
  const cases = [
    ['minimal valid candidate', {}],
    ['minimum client id length', { clientImportId: '12345678' }],
    ['maximum client id length', { clientImportId: 'x'.repeat(128) }],
    ['maximum safe principal', { principalPesewas: Number.MAX_SAFE_INTEGER }],
    ['maximum safe fee', { feePesewas: Number.MAX_SAFE_INTEGER }],
    ['maximum counterparty length', { counterparty: 'x'.repeat(200) }],
    ['maximum receipt id length', { receiptId: 'x'.repeat(128) }],
    ['explicit timezone offset', { receivedAt: '2026-11-17T10:00:00.000+00:00' }],
    ['incoming event with amount', { eventType: 'incoming' }],
    ['unlinked reversal without principal', { eventType: 'reversal', principalPesewas: null, confidence: 'low' }],
    ['case-insensitive legacy hash', { legacyDedupeKey: `hash:${'A'.repeat(64)}` }],
  ] as const

  it.each(cases)('%s', (_name, change) => {
    expect(structuredCandidateSchema.safeParse({ ...validCandidate, ...change }).success).toBe(true)
  })
})

describe('SMS API adversarial cases 72-83: invalid candidate shapes', () => {
  const cases = [
    ['unknown provider', { provider: 'other' }],
    ['unknown event type', { eventType: 'refund' }],
    ['client id below minimum', { clientImportId: 'short' }],
    ['client id above maximum', { clientImportId: 'x'.repeat(129) }],
    ['zero principal', { principalPesewas: 0 }],
    ['negative principal', { principalPesewas: -1 }],
    ['fractional principal', { principalPesewas: 12.5 }],
    ['negative fee', { feePesewas: -1 }],
    ['fractional fee', { feePesewas: 0.5 }],
    ['invalid timestamp syntax', { receivedAt: 'yesterday' }],
    ['timestamp before SMS epoch', { receivedAt: '1999-12-31T23:59:59.000Z' }],
    ['unexpected raw body property', { rawMessage: 'Payment made for GHS 12.50 to TEST SHOP' }],
  ] as const

  it.each(cases)('%s', (_name, change) => {
    expect(structuredCandidateSchema.safeParse({ ...validCandidate, ...change }).success).toBe(false)
  })
})

describe('SMS API adversarial cases 84-100: request and batch limits', () => {
  const rawMessage = '1234567890'
  const oneCandidate = { ...validCandidate }
  const requestCases = [
    ['minimum message length', { message: rawMessage }, true],
    ['below minimum message length', { message: '123456789' }, false],
    ['maximum message length', { message: 'x'.repeat(4000) }, true],
    ['message above maximum length', { message: 'x'.repeat(4001) }, false],
    ['maximum sender length', { message: rawMessage, sender: 'x'.repeat(200) }, true],
    ['sender above maximum length', { message: rawMessage, sender: 'x'.repeat(201) }, false],
    ['sender with control character', { message: rawMessage, sender: 'MTN\u0000MoMo' }, false],
    ['empty raw batch', { messages: [] }, false],
    ['single raw batch row', { messages: [{ message: rawMessage }] }, true],
    ['maximum 100 raw messages', { messages: Array.from({ length: 100 }, () => ({ message: rawMessage })) }, true],
    ['101 raw messages', { messages: Array.from({ length: 101 }, () => ({ message: rawMessage })) }, false],
    ['maximum 100 structured candidates', { candidates: Array.from({ length: 100 }, () => oneCandidate) }, true],
    ['101 structured candidates', { candidates: Array.from({ length: 101 }, () => oneCandidate) }, false],
    ['automatic capture enum', { message: rawMessage, captureMethod: 'automatic' }, true],
    ['invalid capture method', { message: rawMessage, captureMethod: 'background' }, false],
    ['empty request', {}, false],
    ['combined arrays currently permit 200 entries', {
      messages: Array.from({ length: 100 }, () => ({ message: rawMessage })),
      candidates: Array.from({ length: 100 }, () => oneCandidate),
    }, true],
  ] as const

  it.each(requestCases)('%s', (_name, request, expected) => {
    expect(smsImportBodySchema.safeParse(request).success).toBe(expected)
  })
})
