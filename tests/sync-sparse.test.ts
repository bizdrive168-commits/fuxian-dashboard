import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { prisma } from '../lib/db/prisma'
import { POST } from '../app/api/sync/push/route'

test('partial daily sync only replaces received dates, keeping gaps intact', async t => {
  const secret = 'test-only-secret-with-at-least-32-characters'
  t.mock.method(prisma, '$transaction', async (fn: any) => fn(prisma))
  let removed: any
  t.mock.method(prisma.dailyMetric, 'deleteMany', async (args: any) => { removed = args; return { count: 2 } })
  t.mock.method(prisma.dailyMetric, 'createMany', async () => ({ count: 2 }))
  t.mock.method(prisma.apiConnection, 'findFirst', async () => null)
  t.mock.method(prisma.syncLog, 'create', async () => ({}))
  const previous = process.env.SYNC_SECRET
  process.env.SYNC_SECRET = secret
  try {
    const response = await POST(new NextRequest('http://example.test/api/sync/push', { method: 'POST', headers: { 'x-sync-secret': secret, 'content-type': 'application/json' }, body: JSON.stringify({ type: 'daily_metrics', data: [{ date: '2026-09-10' }, { date: '2026-09-12' }] }) }))
    assert.equal(response.status, 200)
    assert.deepEqual(removed.where.date, { in: ['2026-09-10T00:00:00.000Z', '2026-09-12T00:00:00.000Z'] })
  } finally {
    if (previous === undefined) delete process.env.SYNC_SECRET
    else process.env.SYNC_SECRET = previous
  }
})
