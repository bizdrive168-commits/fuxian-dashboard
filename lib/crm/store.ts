import { createStorageClient, type StorageClient as Client } from '../db/storage'
import { commerceUrl } from '../db/pool'
import { ConflictError, PRODUCTS_ROW, type CrmEntry, type SavedAgentDay } from './model'
import type { IngestDay } from './ingest'
import type { CampaignMonth } from './campaign'
import { RANGE_PREFIX, type RangeReport } from './range'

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

// ตาราง crm_campaign_month (ยอดขายตามแคมเปญ สะสมทั้งเดือน) — บนเว็บจริงสร้างด้วย db/crm-campaign-month.sql
let campaignReady: Promise<void> | undefined
async function campaignDb() {
  const c = await db()
  campaignReady ??= (commerceUrl() ? Promise.resolve() : c.execute('CREATE TABLE IF NOT EXISTS crm_campaign_month (month TEXT NOT NULL, campaign TEXT NOT NULL, total INTEGER NOT NULL, grand_total INTEGER, position INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1, message_id TEXT, updated_at TEXT NOT NULL, actor TEXT NOT NULL, PRIMARY KEY(month, campaign))').then(() => {}))
    .catch(e => { campaignReady = undefined; throw e })
  await campaignReady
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
    for (const [agent, r] of rev) if (!keep.has(agent) && !agent.startsWith('#')) await tx.execute({ sql: 'UPDATE crm_agent_days SET payload=?, revision=?, updated_at=?, actor=? WHERE entry_date=? AND agent=?', args: [JSON.stringify({ deleted: true }), r + 1, now, actor, day.date, agent] })
    for (const [agent, payload] of rows) {
      await tx.execute({ sql: 'INSERT INTO crm_agent_days (entry_date, agent, payload, revision, updated_at, actor) VALUES (?,?,?,?,?,?) ON CONFLICT(entry_date, agent) DO UPDATE SET payload=excluded.payload, revision=excluded.revision, updated_at=excluded.updated_at, actor=excluded.actor', args: [day.date, agent, JSON.stringify(payload), (rev.get(agent) ?? 0) + 1, now, actor] })
    }
    await tx.commit()
    return { replaced: old.rows.length > 0, updatedAt: now }
  } finally { await tx.close() }
}

/** บันทึกรูปสรุปหลายวัน: ช่วงวันเดียวกันใช้รูปล่าสุด · รูปเดิมหรือเก่ากว่า = ไม่บันทึกซ้ำ */
export async function saveRangeReport(range: RangeReport, messageId: string | null, actor: string): Promise<'saved' | 'duplicate' | 'older'> {
  const c = await db(), tx = await c.transaction('write'), agent = RANGE_PREFIX + range.from
  try {
    const old = (await tx.execute({ sql: 'SELECT payload, revision FROM crm_agent_days WHERE entry_date=? AND agent=?', args: [range.to, agent] })).rows[0]
    const seen = old ? (JSON.parse(String(old.payload)) as { messageId?: string | null }).messageId : null
    if (messageId && seen) {
      if (seen === messageId) return 'duplicate'
      if (/^\d+$/.test(seen) && /^\d+$/.test(messageId) && BigInt(messageId) < BigInt(seen)) return 'older'
    }
    await tx.execute({ sql: 'INSERT INTO crm_agent_days (entry_date, agent, payload, revision, updated_at, actor) VALUES (?,?,?,?,?,?) ON CONFLICT(entry_date, agent) DO UPDATE SET payload=excluded.payload, revision=excluded.revision, updated_at=excluded.updated_at, actor=excluded.actor', args: [range.to, agent, JSON.stringify({ ...range, messageId }), Number(old?.revision ?? 0) + 1, new Date().toISOString(), actor] })
    await tx.commit()
    return 'saved'
  } finally { await tx.close() }
}

/** ยอดขายตามแคมเปญทุกเดือน เรียงเดือน แล้วเรียงแถวตามในรูป */
export async function savedCampaigns(): Promise<CampaignMonth[]> {
  const c = await campaignDb()
  const r = await c.execute('SELECT month, campaign, total, grand_total, updated_at FROM crm_campaign_month WHERE active=1 ORDER BY month, position')
  const out = new Map<string, CampaignMonth>()
  for (const row of r.rows) {
    const month = String(row.month), m = out.get(month) ?? { month, campaigns: [], grandTotal: row.grand_total == null ? null : Number(row.grand_total), updatedAt: String(row.updated_at) }
    m.campaigns.push({ name: String(row.campaign), total: Number(row.total) })
    out.set(month, m)
  }
  return [...out.values()]
}

/** บันทึกรูปยอดแคมเปญ: เป็นยอดสะสม จึงแทนของเดิมทั้งเดือน · รูปเดิม (message_id เดิม) หรือรูปที่ส่งมาก่อนรูปที่บันทึกแล้ว = ไม่บันทึกซ้ำ */
export async function saveCampaignMonth(input: { month: string; campaigns: { name: string; total: number }[]; grandTotal: number | null; messageId: string | null }, actor: string): Promise<{ result: 'saved' | 'duplicate' | 'older'; replaced: boolean }> {
  const c = await campaignDb(), tx = await c.transaction('write')
  try {
    const old = await tx.execute({ sql: 'SELECT campaign, active, message_id FROM crm_campaign_month WHERE month=?', args: [input.month] })
    const live = old.rows.filter(r => Number(r.active) === 1), seen = live[0]?.message_id == null ? null : String(live[0].message_id)
    if (input.messageId && seen) {
      if (seen === input.messageId) return { result: 'duplicate', replaced: false }
      // id ข้อความ LINE เพิ่มขึ้นตามเวลา → id น้อยกว่า = รูปเก่าที่ประมวลผลช้า ห้ามทับยอดใหม่
      if (/^\d+$/.test(seen) && /^\d+$/.test(input.messageId) && BigInt(input.messageId) < BigInt(seen)) return { result: 'older', replaced: false }
    }
    const now = new Date().toISOString(), keep = new Set(input.campaigns.map(x => x.name))
    // แคมเปญที่ไม่อยู่ในรูปใหม่ → ปิดแถว (บัญชีเว็บไม่มีสิทธิ์ DELETE)
    for (const r of live) if (!keep.has(String(r.campaign))) await tx.execute({ sql: 'UPDATE crm_campaign_month SET active=0, message_id=?, updated_at=?, actor=? WHERE month=? AND campaign=?', args: [input.messageId, now, actor, input.month, String(r.campaign)] })
    for (const [i, x] of input.campaigns.entries()) {
      await tx.execute({ sql: 'INSERT INTO crm_campaign_month (month, campaign, total, grand_total, position, active, message_id, updated_at, actor) VALUES (?,?,?,?,?,1,?,?,?) ON CONFLICT(month, campaign) DO UPDATE SET total=excluded.total, grand_total=excluded.grand_total, position=excluded.position, active=1, message_id=excluded.message_id, updated_at=excluded.updated_at, actor=excluded.actor', args: [input.month, x.name, x.total, input.grandTotal, i, input.messageId, now, actor] })
    }
    await tx.commit()
    return { result: 'saved', replaced: live.length > 0 }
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
