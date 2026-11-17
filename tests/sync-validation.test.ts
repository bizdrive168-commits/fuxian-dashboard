import assert from 'node:assert/strict'
import test from 'node:test'
import { validateSyncPayload } from '../lib/sync/validatePayload'

test('rejects unsupported sync types instead of reporting success', () => {
  assert.match(validateSyncPayload('typo', [], 'shopee') ?? '', /Unsupported sync type/)
})

test('rejects malformed destructive payloads before database writes', () => {
  assert.match(validateSyncPayload('daily_metrics', [{ date: 'not-a-date' }], 'shopee') ?? '', /invalid date/)
  assert.match(validateSyncPayload('orders', [{ create_time: '2026-07-19' }], 'shopee') ?? '', /order id/)
  assert.match(validateSyncPayload('products', [{}], 'shopee') ?? '', /item id/)
})

test('accepts a valid daily metrics payload', () => {
  assert.equal(validateSyncPayload('daily_metrics', [{ date: '2026-07-19' }], 'shopee'), null)
})
