import test from 'node:test'
import assert from 'node:assert/strict'
import { channels, numeric, parseDailyAds, summarize, metricDate, type Grids } from '../lib/daily-ads/model'

function fixture(): Grids {
  const grids: Grids = { 'รวม': [[], ['', 1200000, 200000, 500000, 600000, 60000, 250000]], 'CODรับจริง': [['Date'], [1, null, null, null, 300]] }
  for (const c of channels) grids[c] = [['Date']]
  grids.Facebook[0][6] = 'Real sale'
  grids.Tiktok[0][5] = 'Real sale'
  grids.CRM[0][11] = 'Total'
  grids.Facebook.push([1, 20, null, null, 100, 200, 999999, 3, null, null, null, null, 30])
  grids.Line.push([1, 50, 50, 1])
  grids.Tiktok.push([1, 10, 999999, null, 1, 200, null, 10, 2, .99])
  grids.Shopee.push([1, 10, null, null, null, 300, 3, 20])
  grids.Lazada.push([1, 1, null, null, null, 100, null])
  grids.CRM.push([1, 100, 20, null, 80, null, null, 2, '1.91%%', null, null, 400])
  return grids
}
test('matches legacy MM-DD dates and ISO timestamps to the report year', () => {
  assert.equal(metricDate('12-01', '2026-12'), '2026-12-01')
  assert.equal(metricDate('2026-12-01T00:00:00Z', '2026-12'), '2026-12-01')
})
test('sums six channels once, computes payment sales and ratios from raw inputs', () => {
  const r = parseDailyAds(fixture())
  const s = summarize(r, '2026-12-01', '2026-12-31')
  assert.equal(s.sales, 1400)
  assert.equal(s.ads, 41)
  assert.equal(s.target, 2810000)
  assert.equal(r.rows.find(x => x.channel === 'Tiktok')?.cvr, .2)
  assert.equal(r.rows.find(x => x.channel === 'CRM')?.cvr, .1)
  assert.equal(r.lastDate, '2026-12-01')
})
test('preserves blanks and zero and flags a missing Lazada order count', () => {
  const r = parseDailyAds(fixture())
  const lazada = r.rows.find(x => x.channel === 'Lazada')!
  assert.equal(lazada.orders, null)
  assert.ok(lazada.issues.includes('ยังไม่กรอกออเดอร์'))
  assert.equal(r.rows.find(x => x.date === '2026-12-02')?.sales, null)
  assert.equal(numeric(''), null)
  assert.equal(numeric(0), 0)
  assert.equal(numeric('1,230.50'), 1230.5)
  assert.equal(numeric('#DIV/0!'), null)
})
test('filters periods and never treats future blank dates as zero-sale days', () => {
  const r = parseDailyAds(fixture())
  const empty = summarize(r, '2026-12-02', '2026-12-31')
  assert.deepEqual(empty.daily, [])
  assert.deepEqual(empty.issues, [])
})
test('cash uses payment fields, not marketplace sales, and includes LINE transfers', () => {
  const s = summarize(parseDailyAds(fixture()), '2026-12-01', '2026-12-31')
  assert.equal(s.cash.goship.amount, 300)
  assert.equal(s.cash.transfer, 150)
  assert.equal(s.cash.tiktok.days, 0)
  assert.equal(s.cash.shopee.days, 0)
})
test('refuses a changed source schema instead of serving misleading totals', () => {
  const g = fixture()
  g.Facebook[0][6] = 'Different metric'
  assert.throws(() => parseDailyAds(g), /โครงสร้าง/)
})
