import {createStorageClient, dialect, type StorageClient as Client} from '../db/storage'
import {commerceUrl} from '../db/pool'
import { randomUUID } from 'node:crypto'
import type { DailyAdsReport } from './model'
import { blankReport, composeReport, ConflictError, validMonth, type Edit, type SavedEdit } from './entries'
import type { SheetJob } from './sheet-plan'

let client: Client | undefined, ready: Promise<void> | undefined
async function db() {
  client ??= createStorageClient()
  const c = client
  ready ??= (commerceUrl()?Promise.resolve():c.batch([
    'CREATE TABLE IF NOT EXISTS daily_sales_baselines (month TEXT PRIMARY KEY, payload TEXT NOT NULL, imported_at TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS daily_sales_edits (kind TEXT NOT NULL, entry_key TEXT NOT NULL, month TEXT NOT NULL, payload TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL, actor TEXT NOT NULL, PRIMARY KEY(kind, entry_key))',
    'CREATE TABLE IF NOT EXISTS daily_sales_history (id TEXT PRIMARY KEY, month TEXT NOT NULL, kind TEXT NOT NULL, entry_key TEXT NOT NULL, before_json TEXT, after_json TEXT NOT NULL, revision INTEGER NOT NULL, created_at TEXT NOT NULL, actor TEXT NOT NULL)',
    "CREATE TABLE IF NOT EXISTS daily_sales_sheet_sync (kind TEXT NOT NULL, entry_key TEXT NOT NULL, month TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL, actor TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, error TEXT, synced_at TEXT, updated_at TEXT NOT NULL, next_attempt_at INTEGER NOT NULL DEFAULT 0, lease TEXT, lease_until INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(kind,entry_key))",
  ], 'write')).then(() => {}).catch(e => { ready = undefined; throw e })
  await ready
  return c
}
export async function salesMonth(month: string) {
  validMonth(month)
  const c = await db()
  const [baseline, saved, history, syncs] = await Promise.all([
    c.execute({ sql: 'SELECT payload, imported_at FROM daily_sales_baselines WHERE month=?', args: [month] }),
    c.execute({ sql: 'SELECT * FROM daily_sales_edits WHERE month=?', args: [month] }),
    c.execute({ sql: `SELECT kind, entry_key, revision, created_at, actor FROM daily_sales_history WHERE month=? ORDER BY created_at DESC, ${commerceUrl()?'_source_order':'rowid'} DESC LIMIT 40`, args: [month] }),
    sheetSyncStatus(month),
  ])
  const edits: SavedEdit[] = saved.rows.map(r => ({ kind: String(r.kind), key: String(r.entry_key), data: JSON.parse(String(r.payload)), revision: Number(r.revision), updatedAt: String(r.updated_at), actor: String(r.actor) }))
  const base: DailyAdsReport = baseline.rows.length ? JSON.parse(String(baseline.rows[0].payload)) : blankReport(month)
  return { report: composeReport(base, edits), edits, syncs, importedAt: baseline.rows[0]?.imported_at ?? null, history: history.rows.map(r => ({ kind: String(r.kind), key: String(r.entry_key), revision: Number(r.revision), createdAt: String(r.created_at), actor: String(r.actor) })) }
}
export async function saveSalesEdit(edit: Edit, actor: string) {
  const c = await db(), tx = await c.transaction('write')
  try {
    const old = await tx.execute({ sql: 'SELECT payload,revision FROM daily_sales_edits WHERE kind=? AND entry_key=?', args: [edit.kind, edit.key] })
    const revision = Number(old.rows[0]?.revision ?? 0)
    if (revision !== edit.expectedRevision) throw new ConflictError('มีคนแก้ไขรายการนี้แล้ว กรุณาโหลดข้อมูลล่าสุดก่อนบันทึก')
    const now = new Date().toISOString(), payload = JSON.stringify(edit.data)
    await tx.execute({ sql: 'INSERT INTO daily_sales_edits VALUES (?,?,?,?,?,?,?) ON CONFLICT(kind,entry_key) DO UPDATE SET payload=excluded.payload, revision=excluded.revision, updated_at=excluded.updated_at, actor=excluded.actor', args: [edit.kind, edit.key, edit.month, payload, revision + 1, now, actor] })
    await tx.execute({ sql: 'INSERT INTO daily_sales_history(id,month,kind,entry_key,before_json,after_json,revision,created_at,actor) VALUES (?,?,?,?,?,?,?,?,?)', args: [randomUUID(), edit.month, edit.kind, edit.key, old.rows[0]?.payload ?? null, payload, revision + 1, now, actor] })
    await tx.execute({ sql: "INSERT INTO daily_sales_sheet_sync (kind,entry_key,month,revision,payload,actor,status,updated_at) VALUES (?,?,?,?,?,?,'pending',?) ON CONFLICT(kind,entry_key) DO UPDATE SET revision=excluded.revision,payload=excluded.payload,actor=excluded.actor,status='pending',attempts=0,error=NULL,synced_at=NULL,updated_at=excluded.updated_at,next_attempt_at=0,lease=NULL,lease_until=0", args: [edit.kind, edit.key, edit.month, revision + 1, payload, actor, now] })
    await tx.commit()
    return { revision: revision + 1, updatedAt: now }
  } finally { await tx.close() }
}
export interface SheetSyncStatus { kind: string; key: string; revision: number; status: string; attempts: number; error: string | null; syncedAt: string | null }
export async function sheetSyncStatus(month: string): Promise<SheetSyncStatus[]> {
  const c = await db()
  const result = await c.execute({ sql: 'SELECT kind,entry_key,revision,status,attempts,error,synced_at FROM daily_sales_sheet_sync WHERE month=? ORDER BY updated_at DESC', args: [validMonth(month)] })
  return result.rows.map(r => ({ kind: String(r.kind), key: String(r.entry_key), revision: Number(r.revision), status: String(r.status), attempts: Number(r.attempts), error: r.error === null ? null : String(r.error), syncedAt: r.synced_at === null ? null : String(r.synced_at) }))
}
export async function enqueueExistingSalesEdits() {
  const c = await db()
  return c.execute(dialect("INSERT OR IGNORE INTO daily_sales_sheet_sync (kind,entry_key,month,revision,payload,actor,status,updated_at) SELECT kind,entry_key,month,revision,payload,actor,'pending',updated_at FROM daily_sales_edits","INSERT INTO daily_sales_sheet_sync (kind,entry_key,month,revision,payload,actor,status,updated_at) SELECT kind,entry_key,month,revision,payload,actor,'pending',updated_at FROM daily_sales_edits ON CONFLICT(kind,entry_key) DO NOTHING"))
}
export async function retrySheetJobs(month: string) {
  const c = await db()
  await c.execute({ sql: "UPDATE daily_sales_sheet_sync SET status='pending',next_attempt_at=0 WHERE month=? AND status IN ('error','blocked')", args: [validMonth(month)] })
}
export type LeasedSheetJob = SheetJob & { lease: string; attempts: number }
export async function claimSheetJobs(limit: number, only?: { kind?: string; key?: string; month?: string }): Promise<LeasedSheetJob[]> {
  const c = await db(), tx = await c.transaction('write'), now = Date.now()
  try {
    let sql = "SELECT * FROM daily_sales_sheet_sync WHERE status IN ('pending','error','syncing') AND next_attempt_at<=? AND lease_until<=?"
    const args: (string | number)[] = [now, now]
    if (only?.kind) { sql += ' AND kind=?'; args.push(only.kind) }
    if (only?.key) { sql += ' AND entry_key=?'; args.push(only.key) }
    if (only?.month) { sql += ' AND month=?'; args.push(validMonth(only.month)) }
    sql += ' ORDER BY updated_at ASC LIMIT ?'; args.push(Math.max(1, Math.min(limit, 3)))
    const result = await tx.execute({ sql, args }), jobs: LeasedSheetJob[] = []
    for (const r of result.rows) {
      const lease = randomUUID()
      await tx.execute({ sql: "UPDATE daily_sales_sheet_sync SET status='syncing',attempts=attempts+1,lease=?,lease_until=? WHERE kind=? AND entry_key=?", args: [lease, now + 120000, r.kind, r.entry_key] })
      jobs.push({ kind: String(r.kind) as SheetJob['kind'], key: String(r.entry_key), month: String(r.month), revision: Number(r.revision), data: JSON.parse(String(r.payload)), actor: String(r.actor), lease, attempts: Number(r.attempts) + 1 })
    }
    await tx.commit()
    return jobs
  } finally { await tx.close() }
}
export async function finishSheetJob(job: LeasedSheetJob, error: string | null) {
  const c = await db(), blocked = Boolean(error?.includes('เดือนนี้ยังไม่ได้ผูก'))
  await c.execute({ sql: 'UPDATE daily_sales_sheet_sync SET status=?,error=?,synced_at=?,lease=NULL,lease_until=0,next_attempt_at=? WHERE kind=? AND entry_key=? AND revision=? AND lease=?', args: [error ? blocked ? 'blocked' : 'error' : 'synced', error?.slice(0, 500) ?? null, error ? null : new Date().toISOString(), error ? Date.now() + Math.min(job.attempts * 30000, 300000) : 0, job.kind, job.key, job.revision, job.lease] })
}
export async function importSalesBaseline(report: DailyAdsReport, actor: string) {
  validMonth(report.month)
  const c = await db(), now = new Date().toISOString(), tx = await c.transaction('write')
  try {
    const old = await tx.execute({ sql: 'SELECT payload FROM daily_sales_baselines WHERE month=?', args: [report.month] })
    const payload = JSON.stringify(report)
    await tx.execute({ sql: 'INSERT INTO daily_sales_baselines VALUES (?,?,?) ON CONFLICT(month) DO UPDATE SET payload=excluded.payload,imported_at=excluded.imported_at', args: [report.month, payload, now] })
    await tx.execute({ sql: 'INSERT INTO daily_sales_history(id,month,kind,entry_key,before_json,after_json,revision,created_at,actor) VALUES (?,?,?,?,?,?,?,?,?)', args: [randomUUID(), report.month, 'import', report.month, old.rows[0]?.payload ?? null, payload, 0, now, actor] })
    await tx.commit()
  } finally { await tx.close() }
}

/** รายงานหลายเดือนสำหรับหน้าเป้ายอดขาย — คืนเฉพาะเดือนที่มีข้อมูลจริง (นำเข้าชีตแล้ว หรือมีคนกรอกบนเว็บ)
 *  เดือนที่ไม่มีอะไรเลยไม่ใส่ blankReport ให้ ไม่งั้นเป้าตั้งต้นในโค้ดจะกลายเป็น "เป้าที่ตั้งไว้" */
export async function salesReports(months: string[]): Promise<Record<string, DailyAdsReport>> {
  const list = [...new Set(months.map(validMonth))]
  if (!list.length) return {}
  const c = await db()
  const marks = list.map(() => '?').join(',')
  const [baselines, saved] = await Promise.all([
    c.execute({ sql: `SELECT month, payload FROM daily_sales_baselines WHERE month IN (${marks})`, args: list }),
    c.execute({ sql: `SELECT * FROM daily_sales_edits WHERE month IN (${marks})`, args: list }),
  ])
  const out: Record<string, DailyAdsReport> = {}
  for (const month of list) {
    const base = baselines.rows.find(r => String(r.month) === month)
    const edits: SavedEdit[] = saved.rows.filter(r => String(r.month) === month).map(r => ({ kind: String(r.kind), key: String(r.entry_key), data: JSON.parse(String(r.payload)), revision: Number(r.revision), updatedAt: String(r.updated_at), actor: String(r.actor) }))
    if (!base && !edits.length) continue
    out[month] = composeReport(base ? JSON.parse(String(base.payload)) : blankReport(month), edits)
  }
  return out
}
