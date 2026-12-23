// ที่เก็บเป้ายอดขาย + ตัวอ่านยอดจริงรายวันจากทุกแหล่ง
// เก็บเป้าเป็นแถว JSON ใน shopee_sync_logs (dataType = 'sales_target') แบบเดียวกับ cancellation_snapshot
// — ฐานข้อมูล production ไม่ให้แอปสร้างตารางเอง (DDL ทำผ่าน migration แยก) จึงใช้ตารางที่มีอยู่แล้ว
// ทุกครั้งที่บันทึก = เพิ่มแถวใหม่ทั้งชุด แถวล่าสุดคือค่าปัจจุบัน แถวเก่าคือประวัติการแก้ไข
import { prisma } from '@/lib/db/prisma'
import { getCommercePool } from '@/lib/db/pool'
import { salesReports } from '@/lib/daily-ads/store'
import { savedAgentDays, missingTable } from '@/lib/crm/store'
import { baselineRows, mergeRows } from '@/lib/crm/model'
import {
  CHANNEL_KEYS, SHEET_CHANNEL, addMonths, dateRange, dailyTargets, emptyConfig, monthsBetween, parseConfig, resolveMonths, thaiNow,
  type DayRow, type MonthTarget, type ResolvedMonth, type TargetChannel, type TargetConfig,
} from './model'

export const TARGET_DATA_TYPE = 'sales_target'
export class TargetConflictError extends Error {}

export interface TargetChange { month: string; before: MonthTarget | null; after: MonthTarget | null; actor: string; at: string }
interface StoredPayload { config: TargetConfig; change?: TargetChange }

function parsePayload(text: unknown): StoredPayload | null {
  if (typeof text !== 'string') return null
  try { const j = JSON.parse(text); return { config: parseConfig(j?.config), change: j?.change } } catch { return null }
}

export async function loadTargetConfig(): Promise<{ revision: number; config: TargetConfig; updatedAt: string | null }> {
  const row = await prisma.syncLog.findFirst({ where: { dataType: TARGET_DATA_TYPE }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] })
  const payload = row ? parsePayload(row.syncStatus) : null
  return { revision: row ? Number(row.id) : 0, config: payload?.config ?? emptyConfig(), updatedAt: row?.createdAt ? new Date(row.createdAt).toISOString() : null }
}

export async function targetHistory(limit = 30): Promise<(TargetChange & { revision: number })[]> {
  const rows = await prisma.syncLog.findMany({ where: { dataType: TARGET_DATA_TYPE }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit })
  return rows.flatMap((r: any) => {
    const p = parsePayload(r.syncStatus)
    return p?.change ? [{ ...p.change, revision: Number(r.id) }] : []
  })
}

/** บันทึกเป้า 1 เดือน (target = null คือล้างเป้าเดือนนั้น) — ต้องส่ง revision ที่เห็นล่าสุดมา กันเขียนทับกัน */
export async function saveMonthTarget(month: string, target: MonthTarget | null, baseRevision: number, actor: string) {
  const current = await loadTargetConfig()
  if (current.revision !== baseRevision) throw new TargetConflictError('มีคนแก้เป้าไปแล้ว กรุณาโหลดข้อมูลล่าสุดก่อนบันทึก')
  const config: TargetConfig = { version: 1, months: { ...current.config.months } }
  const before = config.months[month] ?? null
  if (target) config.months[month] = target
  else delete config.months[month]
  const at = new Date()
  const change: TargetChange = { month, before, after: target, actor, at: at.toISOString() }
  const row = await prisma.syncLog.create({
    data: { platform: 'all', dataType: TARGET_DATA_TYPE, syncStatus: JSON.stringify({ config, change }), totalRecords: Object.keys(config.months).length, createdAt: at },
  })
  return { revision: Number(row?.id ?? 0), config }
}

const SYNCED: TargetChannel[] = ['shopee', 'lazada', 'tiktok']
/** ช่องที่ยอดขาย = ยอดก่อนหักตามหลังร้านตรง ๆ ไม่ลบยอดยกเลิก/คืนเงิน (Shopee ตั้งแต่ 29 พ.ย. 69 · TikTok + Lazada ตั้งแต่ 4 ธ.ค. 69) */
export const NO_CANCEL_DEDUCT: TargetChannel[] = ['shopee', 'lazada', 'tiktok']

// ── ออเดอร์เพจ FB / LINE จากระบบออเดอร์ (fuxian-orders) ───────────────────────
// แอดมินโพสต์สรุปออเดอร์ในกลุ่ม Telegram → บอทบันทึกลง oms_orders พร้อมระบุว่าเป็น facebook หรือ line
// แดชบอร์ดอ่านผ่าน view ยอดรวมรายวัน (db/dashboard-oms-daily-sales.sql) ไม่แตะข้อมูลลูกค้า
/** วันแรกที่บอทกลุ่ม Telegram รับออเดอร์ (ระบบเริ่ม 22 ต.ค. 69) — ก่อนหน้านี้ใช้หน้าบันทึกยอดขายรายวัน */
export const OMS_SALES_FROM = '2026-10-22'
export const OMS_CHANNELS: TargetChannel[] = ['facebook', 'line']
/** ยกเลิก = ไม่ได้ขาย → ไม่นับ
 *  ฉบับร่าง (บอทอ่านโพสต์ได้ไม่ครบ เช่น ขาดรหัสไปรษณีย์) = ขายได้จริงแค่ที่อยู่ยังไม่ครบ → นับยอดด้วย (เจ้าของสั่ง 28 พ.ย. 69 — เดิมไม่นับ ยอดเลยต่ำกว่ากลุ่ม) */
export const OMS_EXCLUDED_STATUSES = ['cancelled']
const OMS_TENANT = 'fuxian'

/** ยอด CRM รายวัน จากหน้า CRM telesales (รูปตั้งต้น + ที่กรอกบนเว็บ เหมือนหน้า /crm) รวมทุกคน
 *  แถวที่ยังไม่กรอกยอด (sales และ orders ว่าง) ไม่นับ · ตาราง crm_agent_days ยังไม่มี = ใช้รูปตั้งต้นอย่างเดียว */
export async function loadCrmDaily(from: string, to: string): Promise<Map<string, { sales: number; orders: number }>> {
  let saved: Awaited<ReturnType<typeof savedAgentDays>> = []
  try { saved = await savedAgentDays() } catch (e) {
    if (!missingTable(e)) { console.error('targets: อ่านยอด CRM ไม่ได้', e); return new Map() }
  }
  return crmDaily(mergeRows(baselineRows(), saved), from, to)
}

export function crmDaily(rows: { date: string; sales: number | null; orders: number | null }[], from: string, to: string) {
  const out = new Map<string, { sales: number; orders: number }>()
  for (const r of rows) {
    if (r.date < from || r.date > to || (r.sales == null && r.orders == null)) continue
    const cur = out.get(r.date) ?? { sales: 0, orders: 0 }
    cur.sales += r.sales ?? 0; cur.orders += r.orders ?? 0
    out.set(r.date, cur)
  }
  return out
}

export interface OmsDaily { available: boolean; error?: string; values: Map<string, { sales: number; orders: number }> }
/** มาร์เก็ตเพลสจากระบบออเดอร์: + เวลารอบดึงออเดอร์ที่สำเร็จล่าสุดของแต่ละช่อง (ISO) */
export interface MarketOmsDaily extends OmsDaily { lastOk: Map<string, string> }

export async function loadOmsDaily(from: string, to: string): Promise<OmsDaily> {
  const values = new Map<string, { sales: number; orders: number }>()
  if (to < OMS_SALES_FROM) return { available: true, values }
  try {
    const { rows } = await getCommercePool().query(
      `SELECT day::text AS day, platform, sum(orders)::int AS orders, sum(total)::float8 AS total
         FROM commerce.dashboard_oms_daily_sales
        WHERE tenant = $1 AND platform = ANY($2) AND NOT (status = ANY($3)) AND day BETWEEN $4 AND $5
        GROUP BY 1, 2`,
      [OMS_TENANT, OMS_CHANNELS, OMS_EXCLUDED_STATUSES, [from, OMS_SALES_FROM].sort()[1], to],
    )
    for (const r of rows) values.set(`${r.platform}:${String(r.day).slice(0, 10)}`, { sales: Number(r.total) || 0, orders: Number(r.orders) || 0 })
    return { available: true, values }
  } catch (e) {
    // view ยังไม่ถูกสร้าง/ยังไม่ได้ให้สิทธิ์ → ถอยไปใช้หน้าบันทึกยอดขายเหมือนเดิม และบอกบนหน้าเว็บ
    return { available: false, error: e instanceof Error ? e.message : String(e), values }
  }
}

// ── มาร์เก็ตเพลส (Shopee / TikTok / Lazada) จากระบบออเดอร์ ─────────────────────
/** 13 ธ.ค. 69 เจ้าของเลือก "ยอดที่ลูกค้าจ่ายจริง" ทุกช่อง (แทนคำสั่ง 29 พ.ย. / 4 ธ.ค. ที่ให้ตรงหลังร้าน):
 *  ยอดหลังร้านเป็นราคาก่อนส่วนลดและรวมออเดอร์ที่ยกเลิกทีหลัง (Shopee 12 ธ.ค. หน้าร้าน 42,690 vs จ่ายจริง 23,711)
 *  → ตั้งแต่ MARKET_OMS_FROM ใช้ระบบออเดอร์ ไม่นับ ยกเลิก / ยังไม่จ่าย · ก่อนหน้านั้นหรืออ่านระบบออเดอร์ไม่ได้ = ยอดหลังร้านเดิม */
export const MARKET_OMS_FROM = '2026-10-01'
/** 13 ธ.ค. 69 เย็น เจ้าของเห็นตารางเทียบแล้วสั่ง "เอาก่อนหักนั่นแหละ" → ยอดหลักของมาร์เก็ตเพลสกลับไปใช้ยอดหลังร้าน (ก่อนหัก)
 *  ยอดจ่ายจริงจากระบบออเดอร์ยังส่งไปใน row.paid ไว้ทำตารางเทียบ ก่อนหัก/หลังหัก/หักไป (สรุปเช้าในกลุ่ม) · true = กลับไปใช้ยอดจ่ายจริงเป็นยอดหลัก */
export const MARKET_MAIN_PAID = false
export const MARKET_OMS_EXCLUDED_STATUSES = ['cancelled', 'unpaid', 'draft']

export async function loadMarketOmsDaily(from: string, to: string): Promise<MarketOmsDaily> {
  const values = new Map<string, { sales: number; orders: number }>()
  const lastOk = new Map<string, string>()
  if (to < MARKET_OMS_FROM) return { available: true, values, lastOk }
  try {
    // 13 ธ.ค. 69: ความสดของข้อมูล = รอบดึงออเดอร์ที่สำเร็จล่าสุด (เดิมดูวันล่าสุดใน daily_metrics ซึ่งซิงก์แยก
    // → Shopee ล็อกอินหลุด 12 ธ.ค. บ่าย ถึง 13 ธ.ค. บ่าย ยอดขาดแต่ไม่มีคำเตือนทั้งในหน้าเป้าและสรุปเช้าในกลุ่ม)
    const runs = await getCommercePool().query(
      `SELECT platform, last_ok FROM commerce.dashboard_oms_sync_status
        WHERE tenant = $1 AND platform = ANY($2)`,
      [OMS_TENANT, SYNCED],
    )
    for (const r of runs.rows) if (r.last_ok) lastOk.set(r.platform, new Date(r.last_ok).toISOString())
  } catch (e) { console.error('targets: อ่านรอบดึงออเดอร์มาร์เก็ตเพลสไม่ได้', e) }
  try {
    const { rows } = await getCommercePool().query(
      `SELECT day::text AS day, platform, sum(orders)::int AS orders, sum(total)::float8 AS total
         FROM commerce.dashboard_oms_daily_sales
        WHERE tenant = $1 AND platform = ANY($2) AND NOT (status = ANY($3)) AND day BETWEEN $4 AND $5
        GROUP BY 1, 2`,
      [OMS_TENANT, SYNCED, MARKET_OMS_EXCLUDED_STATUSES, [from, MARKET_OMS_FROM].sort()[1], to],
    )
    for (const r of rows) values.set(`${r.platform}:${String(r.day).slice(0, 10)}`, { sales: Number(r.total) || 0, orders: Number(r.orders) || 0 })
    return { available: true, values, lastOk }
  } catch (e) {
    return { available: false, error: e instanceof Error ? e.message : String(e), values, lastOk }
  }
}

/** ยอดของช่อง Facebook / LINE ในวันหนึ่ง เลือกแหล่งตามลำดับ
 *  1) ระบบออเดอร์ (ตั้งแต่ OMS_SALES_FROM ถึงวันนี้) — วันที่ไม่มีออเดอร์ = ขายได้ 0 จริง ไม่ใช่ "ไม่มีข้อมูล"
 *  2) หน้าบันทึกยอดขายรายวัน  3) ยอดจากบอทสรุปยอด Facebook (เฉพาะ FB, มีถึง 21 ก.ค. 69) */
export function pickOwnChannel(input: {
  channel: TargetChannel; date: string; today: string; omsAvailable: boolean
  oms?: { sales: number; orders: number }; sheet?: { sales: number | null; orders: number | null }; botSales?: number
  crm?: { sales: number; orders: number }
}): { sales: number | null; orders: number | null; source: 'oms' | 'sheet' | 'bot' | 'crm' | 'none' } {
  const { channel, date, today, omsAvailable, oms, sheet, botSales, crm } = input
  if (OMS_CHANNELS.includes(channel) && omsAvailable && date >= OMS_SALES_FROM && date <= today) {
    return { sales: oms?.sales ?? 0, orders: oms?.orders ?? 0, source: 'oms' }
  }
  // CRM: หน้า CRM telesales (ยอดรายคน รายวัน) คือที่ทีมกรอกจริง (เจ้าของ 17 พ.ย. "CRM มีข้อมูลแล้ว เอาไปกรอกสิ")
  // วันที่ทีมยังไม่กรอก = ไม่มีข้อมูล (ไม่ใช่ขายได้ 0) → ถอยไปหน้าบันทึกยอดตามเดิม
  if (channel === 'crm' && crm) return { sales: crm.sales, orders: crm.orders, source: 'crm' }
  if (sheet && sheet.sales !== null) return { sales: sheet.sales, orders: sheet.orders, source: 'sheet' }
  if (channel === 'facebook' && (botSales ?? 0) > 0) return { sales: botSales!, orders: null, source: 'bot' }
  return { sales: null, orders: null, source: 'none' }
}
/** ยอดยกเลิก/คืนเงินของช่องหนึ่งในช่วงที่เลือก
 *  deducted = true  → ยอดขายที่แสดง "หักยกเลิกไปแล้ว" — ทุกช่องที่มีข้อมูลยกเลิก (ตั้งแต่ 24 พ.ย. 69 เจ้าของให้ใช้ยอดสุทธิทุกหน้า)
 *                      Facebook / LINE: ระบบออเดอร์ไม่นับออเดอร์สถานะยกเลิก · Shopee / Lazada / TikTok: ยอดชำระเงินจากหลังร้าน ลบยอดยกเลิกรายวัน
 *  deducted = false → ยังไม่ได้หัก (ไม่มีข้อมูลยกเลิกของช่องนั้น)
 *  amount = null    → ไม่มีข้อมูลยกเลิกของช่องนี้ (CRM หรือแหล่งข้อมูลอ่านไม่ได้)
 *  dataFrom         → วันแรกที่มีข้อมูลยกเลิก ถ้าหลังวันเริ่มของช่วง แปลว่ายอดยกเลิกอาจไม่ครบทั้งช่วง */
/** exempt = true → มีข้อมูลยกเลิก แต่เจ้าของสั่งไม่หักออกจากยอดขาย (Shopee ใช้ยอดตาม Seller Centre ตรง ๆ ตั้งแต่ 29 พ.ย. 69) */
export interface ChannelCancel { amount: number | null; cases: number | null; deducted: boolean; dataFrom: string | null; exempt?: boolean }

export function sumCancelSnapshot(snapshotJson: unknown, from: string, to: string): { amount: number; cases: number; dataFrom: string | null; byDay: Map<string, number> } | null {
  if (typeof snapshotJson !== 'string') return null
  let daily: unknown
  try { daily = JSON.parse(snapshotJson)?.daily } catch { return null }
  if (!Array.isArray(daily)) return null
  let amount = 0, cases = 0, dataFrom: string | null = null
  const byDay = new Map<string, number>()
  for (const d of daily) {
    const date = typeof d?.date === 'string' ? d.date.slice(0, 10) : ''
    if (!date) continue
    if (!dataFrom || date < dataFrom) dataFrom = date
    if (date < from || date > to) continue
    amount += Number(d.refund) || 0; cases += Number(d.cases) || 0
    byDay.set(date, (byDay.get(date) ?? 0) + (Number(d.refund) || 0))
  }
  return { amount: Math.round(amount * 100) / 100, cases, dataFrom, byDay }
}

/** totals = ยอดยกเลิกรวมของช่วง · marketDaily = ยอดยกเลิกรายวันของมาร์เก็ตเพลส (key `ช่อง:วันที่`) ไว้หักออกจากยอดรายวัน */
export async function loadCancellations(from: string, to: string): Promise<{ totals: Record<TargetChannel, ChannelCancel>; marketDaily: Map<string, number> }> {
  const marketDaily = new Map<string, number>()
  const out = Object.fromEntries(CHANNEL_KEYS.map(ch => [ch, { amount: null, cases: null, deducted: OMS_CHANNELS.includes(ch), dataFrom: null }])) as Record<TargetChannel, ChannelCancel>
  const snaps = await Promise.all(SYNCED.map(p => prisma.syncLog.findFirst({ where: { platform: p, dataType: 'cancellation_snapshot' }, orderBy: { createdAt: 'desc' } }).catch(() => null)))
  SYNCED.forEach((p, i) => {
    const s = sumCancelSnapshot(snaps[i]?.syncStatus, from, to)
    if (!s) return
    // หักออกจากยอดรายวันใน loadTargetData แล้ว → ยอดที่แสดงของมาร์เก็ตเพลสเป็นยอดหลังหักเหมือน Facebook / LINE
    // Shopee ไม่หักออกจากยอดรายวัน (ดู loadTargetData) → ยอดที่แสดงคือยอดก่อนหัก ไม่ต้องบวกยกเลิกกลับ
    // 4 ธ.ค. 69 เจ้าของสั่ง: ยอดขายทุกมาร์เก็ตเพลสในหน้าเป้า = ยอดก่อนหักตามหลังร้านตรง ๆ (TikTok = ช่อง GMV ของ Compass, Lazada = Business Advisor)
    // → ไม่หักยกเลิกทั้ง 3 ช่อง (เดิมยกเว้นแค่ Shopee) · ยอดยกเลิกยังส่งไปโชว์เป็นข้อมูลประกอบ แต่ไม่ลบออกจากยอดขาย
    out[p] = NO_CANCEL_DEDUCT.includes(p) ? { amount: s.amount, cases: s.cases, dataFrom: s.dataFrom, deducted: false, exempt: true } : { amount: s.amount, cases: s.cases, dataFrom: s.dataFrom, deducted: true }
    for (const [date, v] of s.byDay) marketDaily.set(`${p}:${date}`, v)
  })
  if (to >= OMS_SALES_FROM) {
    try {
      const { rows } = await getCommercePool().query(
        `SELECT platform, sum(orders)::int AS orders, sum(total)::float8 AS total
           FROM commerce.dashboard_oms_daily_sales
          WHERE tenant = $1 AND platform = ANY($2) AND status = 'cancelled' AND day BETWEEN $3 AND $4
          GROUP BY 1`,
        [OMS_TENANT, OMS_CHANNELS, [from, OMS_SALES_FROM].sort()[1], to],
      )
      for (const ch of OMS_CHANNELS) out[ch] = { amount: 0, cases: 0, deducted: true, dataFrom: OMS_SALES_FROM }
      for (const r of rows) if (out[r.platform as TargetChannel]) out[r.platform as TargetChannel] = { amount: Number(r.total) || 0, cases: Number(r.orders) || 0, deducted: true, dataFrom: OMS_SALES_FROM }
    } catch (e) { console.error('targets: อ่านยอดยกเลิกจากระบบออเดอร์ไม่ได้', e) }
  }
  // 13 ธ.ค. 69: มาร์เก็ตเพลสใช้ยอดระบบออเดอร์ (ไม่นับยกเลิก) → ยอดยกเลิกที่โชว์ = ยกเลิกในระบบออเดอร์ และ "หักแล้ว"
  if (MARKET_MAIN_PAID && to >= MARKET_OMS_FROM) {
    try {
      const { rows } = await getCommercePool().query(
        `SELECT platform, sum(orders)::int AS orders, sum(total)::float8 AS total
           FROM commerce.dashboard_oms_daily_sales
          WHERE tenant = $1 AND platform = ANY($2) AND status = 'cancelled' AND day BETWEEN $3 AND $4
          GROUP BY 1`,
        [OMS_TENANT, SYNCED, [from, MARKET_OMS_FROM].sort()[1], to],
      )
      for (const ch of SYNCED) out[ch] = { amount: 0, cases: 0, deducted: true, dataFrom: MARKET_OMS_FROM }
      for (const r of rows) if (SYNCED.includes(r.platform as TargetChannel)) out[r.platform as TargetChannel] = { amount: Number(r.total) || 0, cases: Number(r.orders) || 0, deducted: true, dataFrom: MARKET_OMS_FROM }
    } catch (e) { console.error('targets: อ่านยอดยกเลิกมาร์เก็ตเพลสจากระบบออเดอร์ไม่ได้', e) }
  }
  return { totals: out, marketDaily }
}

const addDayKey = (day: string, n: number) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400_000).toISOString().slice(0, 10)
const dayKey = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10)

export interface TargetData {
  rows: DayRow[]
  months: Record<string, ResolvedMonth>
  freshness: Record<TargetChannel, string | null>
  lastSync: Record<string, string | null>
  oms: { available: boolean; from: string; error?: string }
  cancellations: Record<TargetChannel, ChannelCancel>
}

/** ยอดจริงรายวันของทุกช่อง + เป้ารายวัน ตั้งแต่ from ถึง to
 *  - Shopee / Lazada / TikTok: ตาราง daily_metrics ที่บอทซิงก์เข้าเอง (แหล่งเดียว ไม่บวกยอดที่กรอกมือซ้ำ)
 *  - Facebook: ยอดที่กรอกในหน้าบันทึกยอดขายรายวัน ถ้าวันนั้นไม่ได้กรอกใช้ยอดจากบอท (มีถึง 21 ก.ค. 69)
 *    แถว Facebook ใน daily_metrics หลังจากนั้นมีแต่ค่าแอด ยอดเป็น 0 ทุกวัน = "ไม่มีข้อมูล" ไม่ใช่ "ขายไม่ได้"
 *  - LINE / CRM: หน้าบันทึกยอดขายรายวันเท่านั้น */
export async function loadTargetData(from: string, to: string, config: TargetConfig): Promise<TargetData> {
  const months = monthsBetween(from, to)
  const [metrics, reports, lastSyncRows, latestRows, oms, cancellations, marketOms] = await Promise.all([
    prisma.dailyMetric.findMany({
      where: { date: { gte: new Date(from + 'T00:00:00.000Z'), lte: new Date(to + 'T23:59:59.999Z') }, platform: { in: [...SYNCED, 'facebook'] } },
      orderBy: { date: 'asc' },
    }),
    // ย้อนไป 24 เดือนเพื่อหาเป้าจากชีตไว้ยกมาใช้ — ไม่งั้นช่วงสั้น ๆ (มุมมองรายวัน) จะหาเป้าเดือนก่อนไม่เจอ
    salesReports(monthsBetween(addMonths(months[0], -24) + '-01', to)).catch(() => ({} as Awaited<ReturnType<typeof salesReports>>)),
    Promise.all(SYNCED.map(p => prisma.syncLog.findFirst({ where: { platform: p, dataType: 'daily_metrics' }, orderBy: { createdAt: 'desc' } }))),
    Promise.all(SYNCED.map(p => prisma.dailyMetric.findFirst({ where: { platform: p }, orderBy: { date: 'desc' } }))),
    loadOmsDaily(from, to),
    loadCancellations(from, to),
    loadMarketOmsDaily(from, to),
  ])
  const crm = await loadCrmDaily(from, to)
  const today = thaiNow().today

  const sheetTargets: Record<string, MonthTarget> = {}
  for (const [m, rep] of Object.entries(reports)) {
    const channels: MonthTarget['channels'] = {}
    for (const [name, amount] of Object.entries(rep.targets ?? {})) if (SHEET_CHANNEL[name] && Number.isFinite(amount)) channels[SHEET_CHANNEL[name]] = Number(amount)
    if (Object.keys(channels).length) sheetTargets[m] = { channels }
  }
  const resolved = resolveMonths(months, config, sheetTargets)
  const targetByDate: Record<string, Partial<Record<TargetChannel, number>>> = {}
  for (const m of months) Object.assign(targetByDate, dailyTargets(m, resolved[m].target))

  const metricMap = new Map<string, { gmv: number; orders: number }>()
  for (const r of metrics as any[]) {
    const k = `${r.platform}:${dayKey(r.date)}`
    const cur = metricMap.get(k) ?? { gmv: 0, orders: 0 }
    cur.gmv += Number(r.gmv ?? 0); cur.orders += Number(r.orders ?? 0)
    metricMap.set(k, cur)
  }
  const sheetMap = new Map<string, { sales: number | null; orders: number | null }>()
  for (const rep of Object.values(reports)) for (const r of rep.rows) {
    if (r.date < from || r.date > to) continue
    const ch = SHEET_CHANNEL[r.channel]
    if (ch) sheetMap.set(`${ch}:${r.date}`, { sales: r.sales, orders: r.orders })
  }

  const rows: DayRow[] = dateRange(from, to).map(date => {
    const actual: DayRow['actual'] = {}, orders: DayRow['orders'] = {}
    for (const ch of CHANNEL_KEYS) {
      if (SYNCED.includes(ch) && MARKET_MAIN_PAID && marketOms.available && date >= MARKET_OMS_FROM && date <= today) {
        // 13 ธ.ค. 69: ยอดที่ลูกค้าจ่ายจริงจากระบบออเดอร์ (ไม่นับยกเลิก/ยังไม่จ่าย) — วันที่ไม่มีออเดอร์ = 0 จริง
        const v = marketOms.values.get(`${ch}:${date}`)
        actual[ch] = v?.sales ?? 0; orders[ch] = v?.orders ?? 0
      } else if (SYNCED.includes(ch)) {
        const m = metricMap.get(`${ch}:${date}`)
        // ยอดสุทธิ = ยอดชำระเงิน − มูลค่าออเดอร์ที่ยกเลิก/คืนเงินของวันนั้น (ตามวันที่สั่งซื้อ) — ยอดย้อนหลังจึงลดลงได้เมื่อมีการยกเลิกเพิ่ม
        // Shopee: เจ้าของสั่ง 29 พ.ย. 69 ให้ใช้ยอดตามหน้าหลัก Seller Centre ตรง ๆ (ชุด "ทำการสั่งซื้อ") → ไม่หักยกเลิก ไม่งั้นไม่ตรงกับ Shopee สักวัน
        // 4 ธ.ค. 69: TikTok / Lazada ก็ไม่หักแล้วเหมือนกัน (NO_CANCEL_DEDUCT) — ให้ตรงกับช่อง GMV ของหลังร้านทุกวัน
        const cancelled = NO_CANCEL_DEDUCT.includes(ch) ? 0 : cancellations.marketDaily.get(`${ch}:${date}`) ?? 0
        actual[ch] = m ? Math.round((m.gmv - cancelled) * 100) / 100 : null
        orders[ch] = m ? m.orders : null
      } else {
        const picked = pickOwnChannel({
          channel: ch, date, today, omsAvailable: oms.available,
          oms: oms.values.get(`${ch}:${date}`), sheet: sheetMap.get(`${ch}:${date}`),
          botSales: ch === 'facebook' ? metricMap.get(`facebook:${date}`)?.gmv : undefined,
          crm: ch === 'crm' ? crm.get(date) : undefined,
        })
        actual[ch] = picked.sales; orders[ch] = picked.orders
      }
    }
    // ยอดจ่ายจริงของมาร์เก็ตเพลส (ระบบออเดอร์ ไม่นับยกเลิก/ยังไม่จ่าย หลังส่วนลดแพลตฟอร์ม) ไว้เทียบกับยอดหลังร้าน
    const paid: DayRow['paid'] = {}
    if (marketOms.available && date >= MARKET_OMS_FROM && date <= today) for (const ch of SYNCED) paid[ch] = marketOms.values.get(`${ch}:${date}`)?.sales ?? 0
    return { date, actual, orders, target: targetByDate[date] ?? {}, paid }
  })

  const freshness = {} as Record<TargetChannel, string | null>
  SYNCED.forEach((p, i) => { freshness[p] = latestRows[i]?.date ? dayKey(latestRows[i].date) : null })
  // ใช้ยอดจากระบบออเดอร์ → "ข้อมูลครบถึง" = วันก่อนวันของรอบดึงที่สำเร็จล่าสุด (เวลาไทย)
  // ดึงสำเร็จวันนี้ = ครบถึงเมื่อวาน · ค้างตั้งแต่เมื่อวานบ่าย = ครบถึงแค่วันก่อนนั้น → ขึ้น ⚠️ ในหน้าเป้าและสรุปเช้า
  if (MARKET_MAIN_PAID && marketOms.available && to >= MARKET_OMS_FROM) for (const p of SYNCED) {
    const ok = marketOms.lastOk.get(p)
    if (!ok) continue
    const okDay = new Date(new Date(ok).getTime() + 7 * 3600_000).toISOString().slice(0, 10)
    freshness[p] = addDayKey(okDay, -1)
  }
  // ช่องจากระบบออเดอร์: วันที่ไม่มีออเดอร์ได้ 0 ทุกวัน → "ข้อมูลถึง" ต้องดูวันล่าสุดที่มีออเดอร์จริง ไม่งั้นบอทล่มก็ยังขึ้นว่าสด
  for (const ch of CHANNEL_KEYS.filter(c => !SYNCED.includes(c))) {
    const fromOms = oms.available && OMS_CHANNELS.includes(ch)
    freshness[ch] = rows.filter(r => r.actual[ch] !== null && r.actual[ch] !== undefined && (!fromOms || r.actual[ch]! > 0)).at(-1)?.date ?? null
  }
  const lastSync: Record<string, string | null> = {}
  SYNCED.forEach((p, i) => { lastSync[p] = lastSyncRows[i]?.createdAt ? new Date(lastSyncRows[i].createdAt).toISOString() : null })
  if (MARKET_MAIN_PAID && marketOms.available && to >= MARKET_OMS_FROM) for (const p of SYNCED) if (marketOms.lastOk.get(p)) lastSync[p] = marketOms.lastOk.get(p)!
  if (!oms.available) console.error('targets: อ่านยอดจากระบบออเดอร์ไม่ได้', oms.error)
  if (!marketOms.available) console.error('targets: อ่านยอดมาร์เก็ตเพลสจากระบบออเดอร์ไม่ได้ ใช้ยอดหลังร้านแทน', marketOms.error)
  return { rows, months: resolved, freshness, lastSync, cancellations: cancellations.totals, oms: { available: oms.available, from: OMS_SALES_FROM, ...(oms.available ? {} : { error: 'ยังอ่านยอดจากระบบออเดอร์ไม่ได้' }) } }
}
