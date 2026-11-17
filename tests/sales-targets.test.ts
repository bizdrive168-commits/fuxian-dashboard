import test from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import {
  dailyTargets, emptyConfig, historyPeriods, monthDates, parseConfig, periodOf, periodStats, resolveMonths, shiftAnchor,
  thaiNow, validateMonthTarget, weekStart, type DayRow, type TargetChannel,
} from '../lib/targets/model'
import { prisma } from '../lib/db/prisma'

const row = (date: string, actual: Partial<Record<TargetChannel, number | null>>, target: Partial<Record<TargetChannel, number>>): DayRow => ({ date, actual, target, orders: {} })

test('daily targets add back up to the monthly target, including special-day weights', () => {
  const plain = dailyTargets('2026-11', { channels: { shopee: 300000, tiktok: 150000 } })
  assert.equal(Object.keys(plain).length, 30)
  assert.equal(plain['2026-11-05'].shopee, 10000)
  const weighted = dailyTargets('2026-11', { channels: { shopee: 320000 }, dayWeights: { '2026-11-11': 3 } })
  // 29 วันปกติ + 1 วันน้ำหนัก 3 = 32 ส่วน → วันละ 10,000 · 11.11 = 30,000
  assert.equal(weighted['2026-11-01'].shopee, 10000)
  assert.equal(weighted['2026-11-11'].shopee, 30000)
  const sum = monthDates('2026-11').reduce((s, d) => s + (weighted[d].shopee ?? 0), 0)
  assert.ok(Math.abs(sum - 320000) < 1e-6)
  assert.deepEqual(dailyTargets('2026-02', null)['2026-02-28'], {})
})

test('validation rejects bad numbers, unknown channels and special days outside the month', () => {
  assert.throws(() => validateMonthTarget('2026-13', { channels: { shopee: 1 } }))
  assert.throws(() => validateMonthTarget('2026-11', { channels: { shopee: -1 } }))
  assert.throws(() => validateMonthTarget('2026-11', { channels: { shopee: '100' } }))
  assert.throws(() => validateMonthTarget('2026-11', { channels: { amazon: 100 } }))
  assert.throws(() => validateMonthTarget('2026-11', { channels: {} }))
  assert.throws(() => validateMonthTarget('2026-11', { channels: { shopee: 1 }, dayWeights: { '2026-12-12': 2 } }))
  assert.throws(() => validateMonthTarget('2026-11', { channels: { shopee: 1 }, dayWeights: { '2026-11-31': 2 } }))
  const ok = validateMonthTarget('2026-11', { channels: { shopee: 600000, line: '' }, dayWeights: { '2026-11-11': 3, '2026-11-12': 1 }, note: '  Q4  ' })
  assert.deepEqual(ok.target, { channels: { shopee: 600000 }, dayWeights: { '2026-11-11': 3 }, note: 'Q4' })
  assert.equal(validateMonthTarget('2026-11', null).target, null)
})

test('months without their own target carry the latest earlier one forward, never backwards', () => {
  const cfg = parseConfig({ months: { '2026-09': { channels: { shopee: 1 } }, broken: 5 } })
  const sheet = { '2026-10': { channels: { shopee: 2, line: 3 } } }
  const r = resolveMonths(['2026-08', '2026-09', '2026-10', '2026-11'], cfg, sheet)
  assert.equal(r['2026-08'].source.kind, 'none')
  assert.equal(r['2026-09'].source.kind, 'saved')
  assert.equal(r['2026-10'].source.kind, 'sheet')
  assert.deepEqual(r['2026-11'].source, { kind: 'carried', from: '2026-10', origin: 'sheet' })
  assert.deepEqual(r['2026-11'].target?.channels, { shopee: 2, line: 3 })
  assert.deepEqual(resolveMonths(['2026-11'], emptyConfig())['2026-11'].source, { kind: 'none' })
})

test('period stats: % of target, pace against the clock, needed per day and forecast', () => {
  const rows = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04'].map((d, i) =>
    row(d, i < 3 ? { shopee: [1000, 1500, 500][i], line: i === 0 ? 200 : null } : { shopee: null, line: null }, { shopee: 1000, line: 100 }))
  const now = { today: '2026-11-03', fraction: 0.5 }
  const s = periodStats(rows, '2026-11-01', '2026-11-04', ['shopee', 'line'], now)
  assert.equal(s.actual, 3200)
  assert.equal(s.target, 4400)
  assert.ok(Math.abs((s.pct ?? 0) - 3200 / 4400 * 100) < 1e-9)
  assert.equal(s.elapsedDays, 2.5)
  assert.equal(s.expectedToDate, 2 * 1100 + 550)
  assert.equal(s.daysLeft, 2)
  assert.equal(s.neededPerDay, (4400 - 3200) / 2)
  assert.equal(s.forecast, 3200 + 3200 / 2.5 * 1.5)
  assert.equal(s.status, 'ahead')
  assert.equal(s.byChannel.line.dataDays, 1)
  assert.equal(s.byChannel.line.lastDate, '2026-11-01')
  // ช่องที่ปิดไว้ไม่ถูกนับทั้งยอดและเป้า
  assert.equal(periodStats(rows, '2026-11-01', '2026-11-04', ['shopee'], now).target, 4000)
  const past = periodStats(rows, '2026-11-01', '2026-11-02', ['shopee'], now)
  assert.equal(past.status, 'done-hit')
  assert.equal(past.forecast, 2500)
  assert.equal(periodStats(rows, '2026-11-04', '2026-11-04', ['shopee'], now).status, 'future')
  assert.equal(periodStats([row('2026-11-01', { shopee: 5 }, {})], '2026-11-01', '2026-11-01', ['shopee'], now).status, 'no-target')
})

test('day / week / month periods and navigation follow the Thai calendar', () => {
  assert.equal(weekStart('2026-11-03'), '2026-11-02') // อังคาร → จันทร์
  assert.equal(weekStart('2026-11-08'), '2026-11-02') // อาทิตย์ → จันทร์ก่อนหน้า
  assert.deepEqual(periodOf('week', '2026-11-03'), { from: '2026-11-02', to: '2026-11-08' })
  assert.deepEqual(periodOf('month', '2028-02-10'), { from: '2028-02-01', to: '2028-02-29' })
  assert.equal(shiftAnchor('month', '2026-03-31', -1), '2026-02-28')
  assert.equal(shiftAnchor('day', '2026-01-01', -1), '2025-12-31')
  assert.deepEqual(historyPeriods('month', '2026-11-03', 3).map(p => p.from), ['2026-11-01', '2026-10-01', '2026-09-01'])
  assert.deepEqual(thaiNow(Date.parse('2026-11-02T18:00:00Z')), { today: '2026-11-03', fraction: 1 / 24 })
})

test('API saves a month target with conflict protection and same-origin check', async t => {
  const created: any[] = []
  let latest: any = null
  t.mock.method(prisma.syncLog, 'findFirst', async ({ where }: any) => where?.dataType === 'sales_target' ? latest : null)
  t.mock.method(prisma.syncLog, 'findMany', async () => [])
  t.mock.method(prisma.syncLog, 'create', async ({ data }: any) => { latest = { id: created.length + 1, ...data }; created.push(latest); return latest })
  const { POST } = await import('../app/api/targets/route')
  const post = (body: unknown, origin = 'https://example.test') => POST(new NextRequest('https://example.test/api/targets', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }))

  assert.equal((await post({ month: '2026-11', target: { channels: { shopee: 1 } }, baseRevision: 0 }, 'https://evil.test')).status, 403)
  assert.equal((await post({ month: '2026-11', target: { channels: { shopee: -5 } }, baseRevision: 0 })).status, 422)
  const ok = await post({ month: '2026-11', target: { channels: { shopee: 600000, tiktok: 500000 }, dayWeights: { '2026-11-11': 3 } }, baseRevision: 0 })
  assert.equal(ok.status, 200)
  assert.equal(created.length, 1)
  const stored = JSON.parse(created[0].syncStatus)
  assert.deepEqual(stored.config.months['2026-11'].channels, { shopee: 600000, tiktok: 500000 })
  assert.equal(stored.change.before, null)
  assert.equal(created[0].dataType, 'sales_target')
  // อีกคนยังถือ revision เก่า → ห้ามเขียนทับ
  assert.equal((await post({ month: '2026-11', target: { channels: { shopee: 1 } }, baseRevision: 0 })).status, 409)
  // ล้างเป้า
  assert.equal((await post({ month: '2026-11', target: null, baseRevision: 1 })).status, 200)
  assert.deepEqual(JSON.parse(created[1].syncStatus).config.months, {})
})

test('days without a target are left out of the % so a long range cannot overshoot', () => {
  const rows = [row('2026-09-30', { shopee: 9000 }, {}), row('2026-10-01', { shopee: 500 }, { shopee: 1000 })]
  const s = periodStats(rows, '2026-09-30', '2026-10-01', ['shopee'], { today: '2026-10-05', fraction: 0 })
  assert.equal(s.actual, 9500)
  assert.equal(s.comparedActual, 500)
  assert.equal(s.pct, 50)
  assert.equal(s.untargetedDays, 1)
  assert.equal(s.status, 'done-miss')
  assert.equal(s.byChannel.shopee.pct, 50)
})

test('Facebook / LINE come from the order system from its start date, sheet before, bot only as last resort', async () => {
  const { pickOwnChannel, OMS_SALES_FROM } = await import('../lib/targets/store')
  const base = { today: '2026-11-03', omsAvailable: true }
  // หลังเริ่มระบบออเดอร์: ใช้ยอดออเดอร์ แม้ชีตมีตัวเลข · วันที่ไม่มีออเดอร์ = 0 ไม่ใช่ "ไม่มีข้อมูล"
  assert.deepEqual(pickOwnChannel({ ...base, channel: 'facebook', date: '2026-11-01', oms: { sales: 50480, orders: 48 }, sheet: { sales: 999, orders: 1 } }), { sales: 50480, orders: 48, source: 'oms' })
  assert.deepEqual(pickOwnChannel({ ...base, channel: 'line', date: '2026-11-02' }), { sales: 0, orders: 0, source: 'oms' })
  // วันในอนาคตยังไม่มีข้อมูล
  assert.equal(pickOwnChannel({ ...base, channel: 'line', date: '2026-11-04' }).sales, null)
  // ก่อนเริ่มระบบออเดอร์ใช้ชีต แล้วค่อยบอท
  assert.equal(OMS_SALES_FROM, '2026-10-22')
  assert.equal(pickOwnChannel({ ...base, channel: 'facebook', date: '2026-10-10', sheet: { sales: 22000, orders: 20 }, botSales: 5 }).source, 'sheet')
  assert.deepEqual(pickOwnChannel({ ...base, channel: 'facebook', date: '2026-07-20', botSales: 46710 }), { sales: 46710, orders: null, source: 'bot' })
  // อ่านระบบออเดอร์ไม่ได้ → ถอยไปชีต
  assert.equal(pickOwnChannel({ ...base, omsAvailable: false, channel: 'facebook', date: '2026-11-01', sheet: { sales: 700, orders: 1 } }).source, 'sheet')
  // CRM ไม่อยู่ในระบบออเดอร์
  assert.equal(pickOwnChannel({ ...base, channel: 'crm', date: '2026-11-01', sheet: { sales: 300, orders: 2 } }).source, 'sheet')
})

test('CRM comes from the CRM telesales page (all agents per day); days not filled in stay empty', async () => {
  const { pickOwnChannel, crmDaily } = await import('../lib/targets/store')
  const base = { today: '2026-11-17', omsAvailable: true }
  const days = crmDaily([
    { date: '2026-11-14', sales: 4470, orders: 2 }, { date: '2026-11-14', sales: 3610, orders: 3 },  // PL 31 + CENTER
    { date: '2026-11-14', sales: 0, orders: 0 },                                                       // PL 18 โทรแต่ไม่ได้ขาย
    { date: '2026-11-16', sales: null, orders: null },                                                 // ยังไม่กรอก
    { date: '2026-10-31', sales: 999, orders: 1 },                                                     // นอกช่วง
  ], '2026-11-01', '2026-11-16')
  assert.deepEqual(days.get('2026-11-14'), { sales: 8080, orders: 5 })
  assert.equal(days.has('2026-11-16'), false)
  assert.equal(days.has('2026-10-31'), false)
  assert.deepEqual(pickOwnChannel({ ...base, channel: 'crm', date: '2026-11-14', crm: days.get('2026-11-14'), sheet: { sales: 1, orders: 1 } }),
    { sales: 8080, orders: 5, source: 'crm' })
  assert.equal(pickOwnChannel({ ...base, channel: 'crm', date: '2026-11-16', crm: days.get('2026-11-16') }).sales, null)
})

test('Facebook tab gets order-system sales from its start date without touching older bot sales', async () => {
  const { mergeOmsSales } = await import('../lib/facebook/oms-sales')
  const snap = { daily: [
    { date: '2026-07-21', sales: 31890, spend: 100 },
    { date: '2026-11-01', sales: 0, spend: 17942 },
    { date: '2026-11-03', sales: 0, spend: 7351 },
  ], salesDays: ['2026-07-21'], fbTotalAllTime: 31890, campaignDaily: [1] }
  const out = mergeOmsSales(snap, new Map([['2026-11-01', 17810], ['2026-11-03', 14730]]), '2026-11-01', '2026-11-03')
  assert.deepEqual(out.salesDays, ['2026-07-21', '2026-11-01', '2026-11-02', '2026-11-03'])
  assert.deepEqual(out.daily.map((d: any) => [d.date, d.sales]), [['2026-07-21', 31890], ['2026-11-01', 17810], ['2026-11-02', 0], ['2026-11-03', 14730]])
  assert.equal(out.daily[1].spend, 17942)              // ค่าแอดเดิมอยู่ครบ
  assert.equal(out.daily[2].spend, 0)                  // วันที่ไม่มีแถวแอด เติมแถวว่างให้
  assert.equal(out.fbTotalAllTime, 31890 + 17810 + 14730)
  assert.deepEqual(out.salesSource, { kind: 'oms', from: '2026-11-01', through: '2026-11-03' })
  assert.equal(snap.daily[1].sales, 0)                 // ไม่แก้ object เดิม
  assert.deepEqual(out.campaignDaily, [1])
})
