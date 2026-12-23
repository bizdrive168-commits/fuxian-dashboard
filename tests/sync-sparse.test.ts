import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { prisma } from '../lib/db/prisma'
import { POST } from '../app/api/sync/push/route'

test('partial daily sync only replaces received dates, keeping gaps intact', async t => {
  const secret = 'test-only-secret-with-at-least-32-characters'
  t.mock.method(prisma, '$transaction', async (fn: any) => fn(prisma))
  let removed: any
  t.mock.method(prisma.dailyMetric, 'findMany', async () => [])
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

test('daily sync stores ad-attributed sales, keeping the old value when a run has none', async t => {
  const secret = 'test-only-secret-with-at-least-32-characters'
  t.mock.method(prisma, '$transaction', async (fn: any) => fn(prisma))
  let created: any[] = []
  t.mock.method(prisma.dailyMetric, 'findMany', async () => [{ date: '2026-09-12T00:00:00.000Z', rawDataJson: JSON.stringify({ adsGmv: 777, adsOrders: 3 }) }])
  t.mock.method(prisma.dailyMetric, 'deleteMany', async () => ({ count: 2 }))
  t.mock.method(prisma.dailyMetric, 'createMany', async (args: any) => { created = args.data; return { count: 2 } })
  t.mock.method(prisma.apiConnection, 'findFirst', async () => null)
  t.mock.method(prisma.syncLog, 'create', async () => ({}))
  const previous = process.env.SYNC_SECRET
  process.env.SYNC_SECRET = secret
  try {
    const body = { type: 'daily_metrics', data: [{ date: '2026-09-10', gmv: 1000, adsGmv: 400.456, adsOrders: 2 }, { date: '2026-09-12', gmv: 900, adsGmv: null }] }
    const response = await POST(new NextRequest('http://example.test/api/sync/push', { method: 'POST', headers: { 'x-sync-secret': secret, 'content-type': 'application/json' }, body: JSON.stringify(body) }))
    assert.equal(response.status, 200)
    assert.deepEqual(JSON.parse(created[0].rawDataJson), { adsGmv: 400.46, adsOrders: 2 })
    assert.deepEqual(JSON.parse(created[1].rawDataJson), { adsGmv: 777, adsOrders: 3 })
  } finally {
    if (previous === undefined) delete process.env.SYNC_SECRET
    else process.env.SYNC_SECRET = previous
  }
})
