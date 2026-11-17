import { createStorageClient, type StorageClient as Client } from '../db/storage'
import { commerceUrl } from '../db/pool'
import { ConflictError, PRODUCTS_ROW, type CrmEntry, type SavedAgentDay } from './model'
import type { IngestDay } from './ingest'

// ตาราง crm_agent_days — บน PostgreSQL (เว็บจริง) ต้องสร้างครั้งเดียวด้วย db/crm-telesales.sql
// เพราะบัญชีที่เว็บใช้ (commerce_runtime) ไม่มีสิทธิ์สร้างตาราง · บนเครื่อง (libsql) สร้างให้อัตโนมัติ
let client: Client | undefined, ready: Promise<void> | undefined
async function db() {
  client ??= createStorageClient()
  const c = client
  ready ??= (commerceUrl() ? Promise.resolve() : c.execute('CREATE TABLE IF NOT EXISTS crm_agent_days (entry_date TEXT NOT NULL, agent TEXT NOT NULL, payload TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL, actor TEXT NOT NULL, PRIMARY KEY(entry_date, agent))').then(() => {}))
    .catch(e => { ready = undefined; throw e })
  await ready
  return c
}

/** ตารางยังไม่ถูกสร้างบนฐานข้อมูลจริง (ยังไม่ได้รัน SQL) */
export function missingTable(e: unknown) {
  const code = (e as { code?: string })?.code, message = e instanceof Error ? e.message : String(e)
  return code === '42P01' || /no such table|does not exist/i.test(message)
}

export async function savedAgentDays(): Promise<SavedAgentDay[]> {
  const c = await db()
  const r = await c.execute('SELECT entry_date, agent, payload, revision, updated_at, actor FROM crm_agent_days ORDER BY entry_date, agent')
  return r.rows.map(row => ({ date: String(row.entry_date), agent: String(row.agent), data: JSON.parse(String(row.payload)), revision: Number(row.revision), updatedAt: String(row.updated_at), actor: String(row.actor) }))
    .filter(s => !(s.data as { deleted?: boolean }).deleted)
}

/** บันทึกรายงานทั้งวันจากรูป (บอท) แทนของเดิมทั้งวัน: ทุกพนักงาน + ศูนย์ + รายการสินค้า (แถว PRODUCTS_ROW) */
export async function saveReportDay(day: IngestDay, actor: string) {
  const c = await db(), tx = await c.transaction('write')
  try {
    const old = await tx.execute({ sql: 'SELECT agent, revision FROM crm_agent_days WHERE entry_date=?', args: [day.date] })
    const rev = new Map(old.rows.map(r => [String(r.agent), Number(r.revision)]))
    const now = new Date().toISOString()
    const rows: [string, unknown][] = [...day.entries.map(e => [e.agent, e.data] as [string, unknown]), [PRODUCTS_ROW, { products: day.products }]]
    const keep = new Set(rows.map(r => r[0]))
    // พนักงานที่ไม่อยู่ในรูปใหม่ → ทำเครื่องหมายลบ (บัญชีเว็บไม่มีสิทธิ์ DELETE ตาม db/crm-telesales.sql)
    for (const [agent, r] of rev) if (!keep.has(agent)) await tx.execute({ sql: 'UPDATE crm_agent_days SET payload=?, revision=?, updated_at=?, actor=? WHERE entry_date=? AND agent=?', args: [JSON.stringify({ deleted: true }), r + 1, now, actor, day.date, agent] })
    for (const [agent, payload] of rows) {
      await tx.execute({ sql: 'INSERT INTO crm_agent_days (entry_date, agent, payload, revision, updated_at, actor) VALUES (?,?,?,?,?,?) ON CONFLICT(entry_date, agent) DO UPDATE SET payload=excluded.payload, revision=excluded.revision, updated_at=excluded.updated_at, actor=excluded.actor', args: [day.date, agent, JSON.stringify(payload), (rev.get(agent) ?? 0) + 1, now, actor] })
    }
    await tx.commit()
    return { replaced: old.rows.length > 0, updatedAt: now }
  } finally { await tx.close() }
}

export async function saveAgentDay(entry: CrmEntry, actor: string) {
  const c = await db(), tx = await c.transaction('write')
  try {
    const old = await tx.execute({ sql: 'SELECT revision, payload FROM crm_agent_days WHERE entry_date=? AND agent=?', args: [entry.date, entry.agent] })
    const revision = Number(old.rows[0]?.revision ?? 0)
    const deleted = old.rows[0] ? (JSON.parse(String(old.rows[0].payload)) as { deleted?: boolean }).deleted === true : false
    if (revision !== entry.expectedRevision && !(deleted && entry.expectedRevision === 0)) throw new ConflictError('มีคนบันทึกรายงานวันนี้ของพนักงานคนนี้ไปแล้ว กรุณาโหลดข้อมูลล่าสุดก่อนบันทึก')
    const now = new Date().toISOString()
    await tx.execute({ sql: 'INSERT INTO crm_agent_days (entry_date, agent, payload, revision, updated_at, actor) VALUES (?,?,?,?,?,?) ON CONFLICT(entry_date, agent) DO UPDATE SET payload=excluded.payload, revision=excluded.revision, updated_at=excluded.updated_at, actor=excluded.actor', args: [entry.date, entry.agent, JSON.stringify(entry.data), revision + 1, now, actor] })
    await tx.commit()
    return { revision: revision + 1, updatedAt: now }
  } finally { await tx.close() }
}
