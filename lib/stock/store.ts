import {createStorageClient, dialect, type StorageClient as Client} from '../db/storage'
import {commerceUrl} from '../db/pool'
import { randomUUID } from 'node:crypto'
import { seedReport, validateReport, validateMovement, type StockReport, type StockMovement } from './model'
let client: Client | undefined
let ready: Promise<void> | undefined
export async function stockDb() {
  client ??= createStorageClient()
  const db = client
  ready ??= (async () => {
    if (!commerceUrl()&&process.env.TIKTOK_TURSO_DATABASE_URL?.startsWith('file:')) await db.execute('PRAGMA journal_mode=WAL')
    if(!commerceUrl())await db.execute(`CREATE TABLE IF NOT EXISTS warehouse_reports (id TEXT PRIMARY KEY, report_date TEXT NOT NULL, created_at TEXT NOT NULL, payload TEXT NOT NULL)`)
    await db.execute({ sql: dialect('INSERT OR IGNORE INTO warehouse_reports VALUES (?, ?, ?, ?)','INSERT INTO warehouse_reports(id,report_date,created_at,payload) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING'), args: [seedReport.id, seedReport.date, seedReport.createdAt, JSON.stringify(seedReport)] })
  })().catch(e => { ready = undefined; throw e })
  await ready
  return db
}
export async function getReports(): Promise<StockReport[]> {
  const db = await stockDb()
  const result = await db.execute(dialect('SELECT payload FROM warehouse_reports ORDER BY report_date DESC, created_at DESC, rowid DESC','SELECT payload FROM warehouse_reports ORDER BY report_date DESC, created_at DESC, _source_order DESC'))
  return result.rows.map(r => JSON.parse(String(r.payload)))
}
async function beginStockWrite(db: Client) {
  for (let attempt = 0; ; attempt++) {
    try { return await db.transaction('write') }
    catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : ''
      if (attempt >= 4 || (code !== 'SQLITE_BUSY' && code !== 'SQLITE_BUSY_SNAPSHOT')) throw error
      await new Promise(resolve => setTimeout(resolve, 40 * 2 ** attempt))
    }
  }
}
export async function saveReport(body: unknown, actor: string, identity: Pick<StockReport, 'actorEmail' | 'actorUserId' | 'authSource'> = {}) {
  const input = validateReport(body)
  const db = await stockDb()
  const tx = await beginStockWrite(db)
  try {
    const latest = await tx.execute(dialect('SELECT id, report_date FROM warehouse_reports ORDER BY report_date DESC, created_at DESC, rowid DESC LIMIT 1','SELECT id, report_date FROM warehouse_reports ORDER BY report_date DESC, created_at DESC, _source_order DESC LIMIT 1'))
    if (String(latest.rows[0].id) !== input.baseId) throw new Error('มีรายการใหม่จากพนักงานท่านอื่น กรุณาโหลดข้อมูลใหม่ก่อนบันทึก')
    if (input.date < String(latest.rows[0].report_date)) throw new Error('วันที่ตรวจนับต้องไม่ก่อนรายงานล่าสุด')
    const report: StockReport = { id: randomUUID(), date: input.date, createdAt: new Date().toISOString(), actor, ...identity, kind: 'count', note: input.note, items: input.items }
    await tx.execute({ sql: 'INSERT INTO warehouse_reports(id,report_date,created_at,payload) VALUES (?, ?, ?, ?)', args: [report.id, report.date, report.createdAt, JSON.stringify(report)] })
    await tx.commit()
    return report
  } finally { await tx.close() }
}

export async function saveMovement(body: unknown, actor: string, identity: Pick<StockReport, 'actorEmail' | 'actorUserId' | 'authSource'> = {}) {
  const input = validateMovement(body)
  const db = await stockDb()
  const tx = await beginStockWrite(db)
  try {
    const existing = await tx.execute({ sql: 'SELECT payload FROM warehouse_reports WHERE id = ?', args: [input.requestId] })
    if (existing.rows.length) {
      const old: StockReport = JSON.parse(String(existing.rows[0].payload))
      const m = old.movement
      if (!m || (m.purpose || (old.kind === 'inbound' ? 'receive' : 'sale')) !== input.purpose || (m.recipient || '') !== input.recipient || (m.shop || '') !== input.shop || m.orderCount !== input.orderCount || old.actorUserId !== identity.actorUserId || old.actorEmail !== identity.actorEmail || old.kind !== input.action || old.date !== input.date || old.note !== input.note || m.reference !== input.reference || m.supplier !== input.supplier || m.channel !== input.channel || m.channelDetail !== input.channelDetail || JSON.stringify(m.lines.map(l => ({productId:l.productId,quantity:l.quantity}))) !== JSON.stringify(input.lines)) throw new Error('รหัสรายการนี้บันทึกไปแล้วด้วยข้อมูลอื่น กรุณาเริ่มรายการใหม่')
      return old
    }
    const duplicate = await tx.execute({ sql: dialect(`SELECT id FROM warehouse_reports WHERE json_extract(payload, '$.kind') = ? AND lower(json_extract(payload, '$.movement.reference')) = ? AND coalesce(json_extract(payload, '$.movement.purpose'), CASE WHEN json_extract(payload, '$.kind') = 'inbound' THEN 'receive' ELSE 'sale' END) = ? AND coalesce(json_extract(payload, '$.movement.shop'), '') = ? AND coalesce(json_extract(payload, '$.movement.channel'), '') = ? AND lower(coalesce(json_extract(payload, '$.movement.supplier'), '')) = ? AND lower(coalesce(json_extract(payload, '$.movement.channelDetail'), '')) = ? LIMIT 1`,`SELECT id FROM warehouse_reports WHERE (payload::jsonb #>> '{kind}') = ? AND lower((payload::jsonb #>> '{movement,reference}')) = ? AND coalesce((payload::jsonb #>> '{movement,purpose}'), CASE WHEN (payload::jsonb #>> '{kind}') = 'inbound' THEN 'receive' ELSE 'sale' END) = ? AND coalesce((payload::jsonb #>> '{movement,shop}'), '') = ? AND coalesce((payload::jsonb #>> '{movement,channel}'), '') = ? AND lower(coalesce((payload::jsonb #>> '{movement,supplier}'), '')) = ? AND lower(coalesce((payload::jsonb #>> '{movement,channelDetail}'), '')) = ? LIMIT 1`), args: [input.action, input.reference.toLowerCase(), input.purpose!, input.shop || '', input.channel, input.supplier.toLowerCase(), input.channelDetail.toLowerCase()] })
    if (duplicate.rows.length) throw new Error('เลขอ้างอิงนี้บันทึกในช่องทาง / แหล่งรับเข้าเดียวกันแล้ว กรุณาตรวจสอบประวัติเพื่อป้องกันรายการซ้ำ')
    const result = await tx.execute(dialect('SELECT payload FROM warehouse_reports ORDER BY report_date DESC, created_at DESC, rowid DESC LIMIT 1','SELECT payload FROM warehouse_reports ORDER BY report_date DESC, created_at DESC, _source_order DESC LIMIT 1'))
    const latest: StockReport = JSON.parse(String(result.rows[0].payload))
    if (latest.id !== input.baseId) throw new Error('มีรายการใหม่จากพนักงานท่านอื่น กรุณาโหลดข้อมูลใหม่ก่อนบันทึก')
    if (input.date < latest.date) throw new Error('วันที่ต้องไม่ก่อนรายงานล่าสุด')
    const lines: StockMovement['lines'] = input.lines.map(line => {
      const item = latest.items.find(i => i.id === line.productId)
      if (!item) throw new Error('ไม่พบสินค้า กรุณาโหลดข้อมูลใหม่')
      const after = item.quantity + (input.action === 'inbound' ? line.quantity : -line.quantity)
      if (after < 0) throw new Error('สินค้า ' + item.name + ' คงเหลือไม่พอ (เหลือ ' + item.quantity + ' ' + item.unit + ')')
      if (after > 100000000) throw new Error('ยอดคงเหลือสูงเกินกำหนด')
      return { ...line, before: item.quantity, after }
    })
    const report: StockReport = { id: input.requestId, date: input.date, createdAt: new Date().toISOString(), actor, ...identity, kind: input.action, note: input.note, items: latest.items.map(item => ({ ...item, quantity: lines.find(l => l.productId === item.id)?.after ?? item.quantity })), movement: { purpose: input.purpose, recipient: input.recipient, shop: input.shop, orderCount: input.orderCount, channel: input.channel, channelDetail: input.channelDetail, reference: input.reference, supplier: input.supplier, requestId: input.requestId, lines } }
    await tx.execute({ sql: 'INSERT INTO warehouse_reports(id,report_date,created_at,payload) VALUES (?, ?, ?, ?)', args: [report.id, report.date, report.createdAt, JSON.stringify(report)] })
    await tx.commit()
    return report
  } finally { await tx.close() }
}
