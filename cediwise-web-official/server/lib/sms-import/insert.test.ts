import { describe, expect, it, vi } from 'vitest'
import { ClientImportConflictError, importOneSmsMessage, importStructuredCandidate } from './insert'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { StructuredCandidate } from './types'

describe('importStructuredCandidate', () => {
  it.each([
    { eventType: 'bill_payment', counterparty: 'ECG', expectedCategoryId: 'ecg-category' },
    { eventType: 'airtime_data', counterparty: 'Network', expectedCategoryId: 'data-bundles-category' },
  ] as const)(
    'resolves $eventType category from structured fields before calling the RPC',
    async ({ eventType, counterparty, expectedCategoryId }) => {
      const categories = [
        { id: 'data-bundles-category', name: 'Data Bundles', bucket: 'needs' },
        { id: 'ecg-category', name: 'ECG', bucket: 'needs' },
        { id: 'other-category', name: 'Others', bucket: 'wants' },
      ]
      const admin = {
        from: vi.fn((table: string) => {
          const builder: Record<string, any> = {
            select: vi.fn(() => builder),
            eq: vi.fn(() => builder),
            lte: vi.fn(() => builder),
            gte: vi.fn(() => builder),
            order: vi.fn(() => builder),
            limit: vi.fn(() => builder),
            maybeSingle: vi.fn().mockResolvedValue({
              data: table === 'budget_cycles' ? { id: 'cycle-1' } : null,
              error: null,
            }),
            then: (resolve: (value: unknown) => unknown) =>
              Promise.resolve({ data: table === 'budget_categories' ? categories : null, error: null }).then(resolve),
          }
          return builder
        }),
        rpc: vi.fn().mockResolvedValue({ data: { status: 'parsed' }, error: null }),
      } as unknown as SupabaseClient
      const candidate: StructuredCandidate = {
        schemaVersion: 1,
        clientImportId: 'sms-12345678',
        provider: 'mtn_momo',
        eventType,
        principalPesewas: 5000,
        feePesewas: 0,
        receivedAt: '2026-10-01T10:00:00.000Z',
        counterparty,
        receiptId: 'receipt-123',
        reversedReceiptId: null,
        parserVersion: '1',
        confidence: 'high',
        classification: 'expense',
        categoryId: null,
      }

      await importStructuredCandidate(admin, 'user-1', candidate)

      expect(admin.from).toHaveBeenCalledWith('budget_cycles')
      expect(admin.from).toHaveBeenCalledWith('budget_categories')
      expect(admin.rpc).toHaveBeenCalledWith('import_structured_momo_expense', expect.objectContaining({
        p_candidate: expect.objectContaining({ categoryId: expectedCategoryId }),
      }))
    },
  )

  it('maps a reused client import id with a different payload to a terminal conflict', async () => {
    const admin = {
      from: vi.fn(),
      rpc: vi.fn().mockResolvedValue({ data: null, error: { message: 'client_import_id_conflict' } }),
    } as unknown as SupabaseClient
    const candidate: StructuredCandidate = {
      schemaVersion: 1,
      clientImportId: 'sms-12345678',
      provider: 'mtn_momo',
      eventType: 'reversal',
      principalPesewas: null,
      feePesewas: 0,
      receivedAt: '2026-10-01T10:00:00.000Z',
      counterparty: null,
      receiptId: null,
      reversedReceiptId: 'R1',
      parserVersion: '1',
      confidence: 'high',
      classification: null,
      categoryId: 'category-1',
    }
    process.env.SMS_IMPORT_HMAC_SECRET = 'x'.repeat(32)

    await expect(importStructuredCandidate(admin, 'user-1', candidate)).rejects.toBeInstanceOf(ClientImportConflictError)
  })
})

describe('importOneSmsMessage privacy', () => {
  it('imports a parsed message without persisting its body to either table', async () => {
    const message = 'Payment made for GHS 5.00 to QA SHOP. Transaction ID: 1234567890. RAW-BODY-PRIVATE-MARKER-9382'
    const importLogRows: Array<Record<string, unknown>> = []
    const transactionRows: Array<Record<string, unknown>> = []
    const from = vi.fn((table: string) => {
      let operation: 'select' | 'insert' | 'update' = 'select'
      const builder: Record<string, any> = {}
      for (const method of ['select', 'eq', 'lte', 'gte', 'order', 'limit', 'is']) {
        builder[method] = vi.fn(() => builder)
      }
      builder.insert = vi.fn((row: Record<string, unknown>) => {
        operation = 'insert'
        if (table === 'sms_import_logs') importLogRows.push(row)
        if (table === 'budget_transactions') transactionRows.push(row)
        return builder
      })
      builder.update = vi.fn(() => {
        operation = 'update'
        return builder
      })
      builder.single = vi.fn(async () => ({
        data: table === 'sms_import_logs'
          ? {
              id: 'log-1',
              budget_transaction_id: null,
              parse_status: 'processing',
              parse_error: null,
              created_at: '2026-11-17T10:00:00.000Z',
              attempt_started_at: '2026-11-17T10:00:00.000Z',
            }
          : { id: 'transaction-1' },
        error: null,
      }))
      builder.maybeSingle = vi.fn(async () => {
        if (table === 'budget_cycles') return { data: { id: 'cycle-1' }, error: null }
        if (table === 'sms_import_logs' && operation === 'update') {
          return { data: { id: 'log-1' }, error: null }
        }
        return { data: null, error: null }
      })
      builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null }).then(resolve, reject)
      return builder
    })
    const admin = { from } as unknown as SupabaseClient

    const result = await importOneSmsMessage(admin, 'user-1', {
      message,
      sender: 'MobileMoney',
      receivedAt: '2026-11-17T10:00:00.000Z',
    })

    expect(result.status).toBe('parsed')
    expect(importLogRows).toHaveLength(1)
    expect(importLogRows[0]).toMatchObject({
      sender: null,
      raw_message: null,
      parse_status: 'processing',
      parsed: { txId: '1234567890', reference: null },
    })
    expect(transactionRows).toHaveLength(1)
    expect(JSON.stringify([...importLogRows, ...transactionRows])).not.toContain(message)
    expect(JSON.stringify([...importLogRows, ...transactionRows])).not.toContain('RAW-BODY-PRIVATE-MARKER-9382')
  })
})
