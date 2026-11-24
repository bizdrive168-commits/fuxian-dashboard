import test from 'node:test'
import assert from 'node:assert/strict'

process.env.COMMERCE_DATABASE_URL ||= 'postgres://user:pass@localhost:5432/db'

test('cancellation snapshot is summed only inside the selected period', async () => {
  const { sumCancelSnapshot } = await import('../lib/targets/store')
  const snap = JSON.stringify({ daily: [
    { date: '2026-10-31', cases: 5, refund: 999 },
    { date: '2026-11-01', cases: 1, refund: 100.5 },
    { date: '2026-11-02', cases: 2, refund: 200 },
    { date: '2026-11-02', cases: 1, refund: 50 },
    { date: '2026-11-25', cases: 9, refund: 900 },
    { cases: 1, refund: 1 },
  ] })
  const r = sumCancelSnapshot(snap, '2026-11-01', '2026-11-24')!
  assert.equal(r.amount, 350.5)
  assert.equal(r.cases, 4)
  assert.equal(r.dataFrom, '2026-10-31')
  assert.equal(r.byDay.get('2026-11-02'), 250)
  assert.equal(r.byDay.has('2026-10-31'), false)
})

test('broken or missing snapshots are reported as no data, not zero', async () => {
  const { sumCancelSnapshot } = await import('../lib/targets/store')
  assert.equal(sumCancelSnapshot(null, '2026-11-01', '2026-11-24'), null)
  assert.equal(sumCancelSnapshot('not json', '2026-11-01', '2026-11-24'), null)
  assert.equal(sumCancelSnapshot('{"daily":"x"}', '2026-11-01', '2026-11-24'), null)
  assert.deepEqual(sumCancelSnapshot('{"daily":[]}', '2026-11-01', '2026-11-24')!.amount, 0)
})
