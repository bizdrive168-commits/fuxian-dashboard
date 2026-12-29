import test from 'node:test'
import assert from 'node:assert/strict'
import { lineSummary, lineDailyExpense } from '../lib/line/summary'

const row = (date: string, sales: number | null, orders: number | null, target = 0) =>
  ({ date, actual: { line: sales, facebook: 9999 }, orders: { line: orders, facebook: 9 }, target: { line: target } })

test('LINE: รวมเฉพาะช่อง line หักต้นทุน 25% วันล่าสุดอยู่บน ไม่เอาวันอนาคต', () => {
  const s = lineSummary([row('2026-12-01', 2000, 1, 1000), row('2026-12-02', 0, 0, 1000), row('2026-12-03', 1000, 2, 1000), row('2026-12-04', null, null, 1000)], '2026-12-03')
  assert.equal(s.sales, 3000); assert.equal(s.orders, 3); assert.equal(s.aov, 1000)
  assert.equal(s.cogs, 750); assert.equal(Math.round(s.left), Math.round(2250 - 150 - 18000 / 31 * 3)); assert.equal(s.gift, 150); assert.equal(s.target, 3000)
  assert.equal(s.soldDays, 2); assert.equal(s.knownDays, 3)
  assert.equal(s.days[0].date, '2026-12-03'); assert.equal(s.days.length, 3)
})

test('LINE: วันที่มียอดแต่ไม่มีจำนวนออเดอร์ ไม่ทำให้ค่าเฉลี่ยเพี้ยน และไม่มีข้อมูล ≠ 0', () => {
  const s = lineSummary([row('2026-10-01', 5000, null), row('2026-10-02', null, null), row('2026-10-03', 1000, 1)], '2026-12-01')
  assert.equal(s.sales, 6000); assert.equal(s.aov, 1000); assert.equal(s.knownDays, 2)
  assert.equal(s.days[1].sales, null)
})

test('LINE: ค่าใช้จ่าย 18,000/เดือน ครบเดือนได้พอดี วันไม่มีข้อมูลไม่หัก', () => {
  for (const [m, n] of [['2026-11', 30], ['2026-12', 31], ['2027-02', 28]] as const) {
    const rows = Array.from({ length: n }, (_, i) => row(`${m}-${String(i + 1).padStart(2, '0')}`, 0, 0))
    assert.equal(Math.round(lineSummary(rows, '2027-12-31').expense), 18000)
  }
  assert.equal(lineDailyExpense('2026-11-28'), 600)
  assert.equal(lineSummary([row('2026-11-28', null, null)], '2026-12-01').expense, 0)
})
