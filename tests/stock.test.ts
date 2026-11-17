import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { initialItems, seedReport, validateReport, csvCell } from '../lib/stock/model'
const directory = mkdtempSync(join(tmpdir(), 'fuxian-stock-'))
process.env.TIKTOK_TURSO_DATABASE_URL = 'file:' + join(directory, 'stock.db')
process.env.TIKTOK_TURSO_AUTH_TOKEN = ''
after(() => rmSync(directory, { recursive: true, force: true }))
const input = () => ({ date: '2026-10-14', note: 'รอบเย็น', items: initialItems.map(i => ({ ...i })), baseId: seedReport.id })
test('opening report preserves all counts, statuses and supplied dates', () => {
  assert.equal(initialItems.length, 15)
  assert.equal(initialItems.filter(i => i.status === 'low').length, 4)
  assert.deepEqual(initialItems.map(i => i.quantity), [555,3791,2201,193,82,77,3,196,28,9,16,45,45,278,82])
  assert.equal(initialItems[1].expires, '2028-09-28')
})
test('validation rejects negative, fractional, duplicate, missing, invalid dates and unsafe images', () => {
  for (const quantity of [-1, 1.5, NaN, 100000001]) { const b = input(); b.items[0].quantity = quantity; assert.throws(() => validateReport(b)) }
  const duplicate = input(); duplicate.items[1] = duplicate.items[0]; assert.throws(() => validateReport(duplicate))
  const missing = input(); missing.items.pop(); assert.throws(() => validateReport(missing))
  const image = input(); image.items[0].image = 'data:image/svg+xml;base64,abc'; assert.throws(() => validateReport(image))
  assert.throws(() => validateReport({ ...input(), date: '2026-02-31' }))
  const valid = input(); valid.items[0].quantity = 0; assert.equal(validateReport(valid).items[0].quantity, 0)
})
test('CSV quotes notes and protects spreadsheet formulas', () => {
  assert.equal(csvCell('a,"b"\nc'), '"a,""b""\nc"')
  assert.equal(csvCell(' =SUM(A1)'), '"\' =SUM(A1)"')
})
test('shared storage seeds once, retains snapshots, and rejects concurrent stale counts', async () => {
  const { getReports, saveReport } = await import('../lib/stock/store')
  const seed = await getReports(); assert.equal(seed.length, 1)
  assert.equal((await getReports()).length, 1)
  const b = input(); b.items[0].quantity = 550
  const outcomes = await Promise.allSettled([saveReport(b,'พนักงาน A',{actorEmail:'worker@example.invalid',actorUserId:'emp-123',authSource:'bizdrive'}),saveReport(b,'พนักงาน B',{actorEmail:'worker@example.invalid',actorUserId:'emp-123',authSource:'bizdrive'})])
  assert.equal(outcomes.filter(r => r.status === 'fulfilled').length, 1)
  assert.equal(outcomes.filter(r => r.status === 'rejected').length, 1)
  const history = await getReports(); assert.equal(history.length, 2)
  assert.equal(history[0].items[0].quantity, 550)
  assert.equal(history[1].items[0].quantity, 555)
  assert.ok(history[0].actor.startsWith('พนักงาน'))
  assert.equal(history[0].actorEmail,'worker@example.invalid')
  assert.equal(history[0].actorUserId,'emp-123')
  assert.equal(history[0].authSource,'bizdrive')
})
