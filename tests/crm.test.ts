import test from 'node:test'
import assert from 'node:assert/strict'
import { baselineRows, byAgent, byMonth, mergeRows, parseTalkTime, reportDays, totals, validateEntry, CENTER } from '../lib/crm/model'
import { OFFICIAL_MONTH_TOTALS } from '../lib/crm/baseline'

test('baseline from report images adds up to the daily grand totals', () => {
  const rows = baselineRows(), days = reportDays(rows)
  assert.equal(days.length, 60)
  const t = totals(rows, days)
  assert.equal(t.sales, 523500)
  assert.equal(t.orders, 350)
  assert.equal(t.calls, 34153)
  assert.equal(t.answered, 11214)
  const months = byMonth(rows, days)
  assert.deepEqual(months.map(m => m.sales), [188360, 204200, 130940])
  assert.equal(months[2].sales, OFFICIAL_MONTH_TOTALS[2].sales)
  const agents = byAgent(rows)
  assert.equal(agents.at(-1)!.agent, CENTER)
  assert.equal(agents.reduce((s, a) => s + a.sales, 0), 523500)
})

test('validates entries: real dates, call consistency, center rows without calls', () => {
  const ok = validateEntry({ date: '2026-11-16', agent: 'Agent PL 18', expectedRevision: 0, data: { calls: 200, answered: 60, talkSeconds: 3600, orders: 3, sales: 4500 } })
  assert.equal(ok.agent, 'PL 18')
  assert.equal(ok.data.missed, 140)
  assert.throws(() => validateEntry({ date: '2026-02-30', agent: 'PL 18', data: { calls: 1, answered: 1, orders: 0, sales: 0 } }))
  assert.throws(() => validateEntry({ date: '2026-11-16', agent: 'PL 18', data: { calls: 10, answered: 20, orders: 0, sales: 0 } }))
  assert.throws(() => validateEntry({ date: '2026-11-16', agent: 'PL 18', data: { calls: 10, answered: 5, missed: 4, orders: 0, sales: 0 } }))
  assert.throws(() => validateEntry({ date: '2026-11-16', agent: 'PL 18', data: { calls: 10, answered: 5, orders: 0, sales: 100 } }))
  assert.throws(() => validateEntry({ date: '2026-11-16', agent: '<script>', data: { orders: 0, sales: 0 } }))
  const center = validateEntry({ date: '2026-11-16', agent: CENTER, data: { calls: 99, orders: 2, sales: 3000 } })
  assert.equal(center.data.calls, null)
})

test('web entries replace the image row for the same day and agent', () => {
  const base = baselineRows()
  const merged = mergeRows(base, [{ date: '2026-11-14', agent: 'PL 18', data: { calls: 1, answered: 1, missed: 0, talkSeconds: 60, orders: 1, sales: 999, note: '' }, revision: 1, updatedAt: 'x', actor: 'Tester' }])
  const row = merged.filter(r => r.date === '2026-11-14' && r.agent === 'PL 18')
  assert.equal(row.length, 1)
  assert.equal(row[0].sales, 999)
  assert.equal(row[0].source, 'web')
  assert.equal(merged.length, base.length)
})

test('talk time accepts h:mm:ss, h:mm and minutes', () => {
  assert.equal(parseTalkTime('1:53:15'), 6795)
  assert.equal(parseTalkTime('0:50'), 3000)
  assert.equal(parseTalkTime('65'), 3900)
  assert.equal(parseTalkTime(''), null)
  assert.throws(() => parseTalkTime('abc'))
})

test('product data by code matches the Nov summary report (2–14 Nov: 100 units, 130,940 baht)', async () => {
  const { productStats, periods, summarize } = await import('../lib/crm/compare')
  const nov = productStats('2026-11-01', '2026-11-14')
  assert.equal(nov.reduce((s, p) => s + p.units, 0), 100)
  assert.equal(nov.reduce((s, p) => s + p.sales, 0), 130940)
  // จำนวนชุดตามรหัส ตรงกับรูป "รายงานยอดขาย 2-14/11/69 (Dedicated)"
  const summary: Record<string, number> = { '3305010200110': 45, '3305010200134': 12, '3305010200127': 17, '3305010200172': 8, '3305010200165': 8, '3305010200158': 2, '3305010200042': 2, '3305010200219': 1, '3305010200059': 4, '3305010200028': 1 }
  assert.deepEqual(Object.fromEntries(nov.map(p => [p.code, p.units])), summary)
  const rows = baselineRows(), days = reportDays(rows)
  const { cur, prev } = periods('2026-11-14', days)
  assert.deepEqual([cur.from, cur.to, prev.from, prev.to], ['2026-11-08', '2026-11-14', '2026-11-01', '2026-11-07'])
  const a = summarize(rows, cur), b = summarize(rows, prev)
  assert.equal(a.days + b.days, 12)
  assert.equal(a.sales + b.sales, 130940)
  assert.equal(a.productSales, a.sales)
})
