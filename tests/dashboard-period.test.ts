import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { getDateRange } from '../lib/utils/dateRange'
import { GET } from '../app/api/dashboard/route'
import { prisma } from '../lib/db/prisma'

test('today follows the Thai calendar after midnight, including on a UTC server', t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-09-13T18:30:00Z') })
  assert.equal(getDateRange('today').from.toISOString(), '2026-09-14T00:00:00.000Z')
  assert.equal(getDateRange('today').to.toISOString(), '2026-09-14T23:59:59.999Z')
})

test('dashboard does not pass cumulative snapshots off as today data', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-09-14T05:00:00Z') })
  t.mock.method(prisma.dailyMetric, 'findMany', async () => [])
  t.mock.method(prisma.dailyMetric, 'findFirst', async () => null)
  t.mock.method(prisma.adsCampaign, 'findMany', async () => [{ id: 'old-campaign', gmv: 1000 }])
  t.mock.method(prisma.product, 'findMany', async () => [{ id: 'old-product', gmv: 2000 }])
  t.mock.method(prisma.order, 'groupBy', async () => [])
  t.mock.method(prisma.adsCampaign, 'groupBy', async () => [])
  t.mock.method(prisma.syncLog, 'findFirst', async () => null)
  const response = await GET(new NextRequest('https://example.test/api/dashboard?range=today&platform=all'))
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.deepEqual(body.products, [])
  assert.deepEqual(body.campaigns, [])
  assert.deepEqual(body.period, { from: '2026-09-14', to: '2026-09-14', timeZone: 'Asia/Bangkok' })
  assert.equal(body.coverage.hasData, false)
})
