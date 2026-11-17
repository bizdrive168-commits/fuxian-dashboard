import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { blankReport, validateEdit, validDate, composeReport, ConflictError } from '../lib/daily-ads/entries'
import { summarize } from '../lib/daily-ads/model'

test('validates real dates, nonnegative numbers, integer counts and CRM call consistency', () => {
  assert.throws(() => validDate('2026-02-30'))
  assert.equal(validDate('2028-02-29'), '2028-02-29')
  const make = (data: Record<string, unknown>) => validateEdit({ kind: 'entry', date: '2026-10-15', channel: 'CRM', expectedRevision: 0, data })
  assert.throws(() => make({ sales: -1 }))
  assert.throws(() => make({ orders: 1.5 }))
  assert.throws(() => make({ calls: 100, answered: 50, missed: 49 }))
  assert.throws(() => make({ note: 'x'.repeat(2001) }))
  assert.equal(make({ sales: 0, orders: 0 }).data.sales, 0)
  assert.equal(make({ sales: null }).data.sales, null)
  assert.throws(() => validateEdit({ kind: 'entry', date: '2026-10-15', channel: 'unknown', expectedRevision: 0, data: {} }))
})
test('monthly calendars include leap days and report calculations follow saved inputs', () => {
  const r = blankReport('2028-02')
  assert.equal(r.rows.length, 29 * 6)
  assert.deepEqual(summarize(r, '2028-02-01', '2028-02-29').daily, [])
  const edit = validateEdit({ kind: 'entry', date: '2028-02-01', channel: 'Facebook', expectedRevision: 0, data: { transfer: 200, cod: 300, orders: 5, ads: 50, visitors: 100 } })
  const report = composeReport(r, [{ ...edit, revision: 1, updatedAt: '', actor: 'Test' }])
  assert.equal(report.rows[0].sales, 500)
  assert.equal(report.rows[0].cvr, .05)
  assert.equal(summarize(report, '2028-02-01', '2028-02-29').sales, 500)
})
test('database persists edits, cash and targets; reimport preserves web edits; stale writers cannot overwrite', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'daily-sales-test-'))
  process.env.TIKTOK_TURSO_DATABASE_URL = `file:${join(folder, 'sales.db')}`
  delete process.env.TIKTOK_TURSO_AUTH_TOKEN
  const store = await import('../lib/daily-ads/store')
  try {
    const base = blankReport('2026-10')
    base.rows[0].transfer = 100
    base.rows[0].cod = 100
    base.rows[0].sales = 200
    await store.importSalesBaseline(base, 'Import test')
    const edit = validateEdit({ kind: 'entry', date: '2026-10-01', channel: 'Facebook', expectedRevision: 0, data: { transfer: 150, cod: 300, ads: 50, orders: 3, visitors: 30, note: 'checked' } })
    await store.saveSalesEdit(edit, 'User A')
    assert.equal((await store.salesMonth('2026-10')).report.rows[0].sales, 450)
    await assert.rejects(store.saveSalesEdit(edit, 'User B'), ConflictError)
    let month = await store.salesMonth('2026-10')
    assert.equal(month.edits[0].revision, 1)
    assert.equal(month.edits[0].actor, 'User A')
    assert.equal(month.report.rows[0].note, 'checked')
    base.rows[0].sales = 9999
    await store.importSalesBaseline(base, 'New import')
    month = await store.salesMonth('2026-10')
    assert.equal(month.report.rows[0].sales, 450)
    const receipt = validateEdit({ kind: 'receipt', date: '2026-10-15', expectedRevision: 0, data: { goship: 700, tiktok: 0 } })
    await store.saveSalesEdit(receipt, 'Accountant')
    const settings = validateEdit({ kind: 'settings', month: '2026-10', expectedRevision: 0, data: { targets: { Facebook: 1, Line: 2, Tiktok: 3, Shopee: 4, Lazada: 5, CRM: 6 }, dailyMinimum: 200 } })
    await store.saveSalesEdit(settings, 'Manager')
    month = await store.salesMonth('2026-10')
    assert.equal(month.report.dailyMinimum, 200)
    assert.equal(month.report.receipts[14].goship, 700)
    assert.equal(month.report.receipts[14].tiktok, 0)
    assert.equal(month.report.receipts[14].shopee, null)
    assert.equal(month.history.length, 5)
    assert.equal((await store.salesMonth('2026-11')).report.rows.every(r => r.sales === null), true)
    assert.equal(month.syncs.length, 3)
    assert.ok(month.syncs.every(s => s.status === 'pending'))
    const only = {kind: 'entry', key: edit.key}
    const [oldJob] = await store.claimSheetJobs(1, only)
    assert.equal((await store.claimSheetJobs(1, only)).length, 0)
    await store.saveSalesEdit({...edit, expectedRevision: 1, data: {...edit.data, transfer: 200}}, 'User B')
    await store.finishSheetJob(oldJob, null)
    assert.equal((await store.sheetSyncStatus('2026-10')).find(s=>s.key===edit.key)?.status, 'pending')
    const [newJob] = await store.claimSheetJobs(1, only)
    await store.finishSheetJob(newJob, 'Google unavailable')
    assert.equal((await store.salesMonth('2026-10')).report.rows[0].sales, 500)
    assert.equal((await store.claimSheetJobs(1, only)).length, 0)
    await store.retrySheetJobs('2026-10')
    const [retry] = await store.claimSheetJobs(1, only)
    assert.equal(retry.revision, 2)
    await store.finishSheetJob(retry, null)
    assert.equal((await store.sheetSyncStatus('2026-10')).find(s=>s.key===edit.key)?.status, 'synced')
    await store.enqueueExistingSalesEdits()
    assert.equal((await store.sheetSyncStatus('2026-10')).find(s=>s.key===edit.key)?.status, 'synced')

  } finally { await rm(folder, { recursive: true, force: true }) }
})
