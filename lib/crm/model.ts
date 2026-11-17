// ระบบ CRM ทีมเทเลเซลล์ (Fuxian Team) — ข้อมูลรายวันต่อพนักงาน
// ข้อมูลตั้งต้นมาจากรูปรายงาน (baseline.ts) และรายงานที่กรอกบนเว็บ (ตาราง crm_agent_days) จะแทนที่วัน+พนักงานเดียวกัน
import { BASELINE_DAYS, BASELINE_ROWS } from './baseline'

export const CENTER = 'CENTER'
export const CENTER_LABEL = 'ศูนย์ (Center)'

export interface AgentDayData {
  calls: number | null; answered: number | null; missed: number | null
  talkSeconds: number | null; orders: number; sales: number; note: string
}
export interface AgentDay extends AgentDayData {
  date: string; agent: string
  source: 'image' | 'web' | 'bot'
  revision: number; updatedAt: string | null; actor: string | null
}
export interface SavedAgentDay { date: string; agent: string; data: AgentDayData; revision: number; updatedAt: string; actor: string }
export interface CrmEntry { date: string; agent: string; expectedRevision: number; data: AgentDayData }

export class InputError extends Error {}
export class ConflictError extends Error {}

export function agentLabel(agent: string) { return agent === CENTER ? CENTER_LABEL : agent }

export function validDate(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new InputError('วันที่ไม่ถูกต้อง')
  const [y, m, d] = value.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d))
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) throw new InputError('วันที่ไม่ถูกต้อง')
  if (y < 2024 || y > 2100) throw new InputError('วันที่ไม่ถูกต้อง')
  return value
}
export function validAgent(value: unknown): string {
  if (typeof value !== 'string') throw new InputError('กรุณาระบุพนักงาน')
  const agent = value.trim().replace(/\s+/g, ' ').replace(/^agent\s+/i, '')
  if (agent === CENTER) return agent
  if (!/^[A-Za-z0-9ก-๙ ._-]{1,40}$/.test(agent)) throw new InputError('ชื่อพนักงานใช้ได้เฉพาะตัวอักษร ตัวเลข เว้นวรรค จุด และขีด ไม่เกิน 40 ตัว')
  return agent
}
function count(value: unknown, label: string, required: boolean): number | null {
  if (value === null || value === undefined || value === '') { if (required) throw new InputError(`กรุณากรอก${label}`); return null }
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isInteger(n) || n < 0 || n > 1_000_000) throw new InputError(`${label}ต้องเป็นจำนวนเต็มไม่ติดลบ`)
  return n
}
function money(value: unknown): number {
  if (value === null || value === undefined || value === '') throw new InputError('กรุณากรอกยอดขาย (ไม่มีให้ใส่ 0)')
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n) || n < 0 || n > 100_000_000) throw new InputError('ยอดขายต้องเป็นตัวเลขไม่ติดลบ')
  return Math.round(n * 100) / 100
}
/** "1:05:30" → 3930 วินาที · "45" → 45 นาที */
export function parseTalkTime(value: string): number | null {
  const v = value.trim()
  if (!v) return null
  const hms = /^(\d{1,2}):([0-5]\d):([0-5]\d)$/.exec(v)
  if (hms) return Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3])
  const hm = /^(\d{1,2}):([0-5]\d)$/.exec(v)
  if (hm) return Number(hm[1]) * 3600 + Number(hm[2]) * 60
  if (/^\d{1,4}$/.test(v)) return Number(v) * 60
  throw new InputError('เวลาคุยให้กรอกแบบ ชั่วโมง:นาที:วินาที เช่น 1:05:30 หรือเป็นนาที เช่น 65')
}
export function formatTalkTime(seconds: number | null) {
  if (seconds === null) return '—'
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds % 3600 / 60), s = seconds % 60
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function validateEntry(body: any): CrmEntry {
  if (!body || typeof body !== 'object') throw new InputError('ข้อมูลไม่ถูกต้อง')
  const date = validDate(body.date), agent = validAgent(body.agent)
  const expectedRevision = Number(body.expectedRevision ?? 0)
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) throw new InputError('ข้อมูลไม่ถูกต้อง')
  const d = body.data ?? {}
  const center = agent === CENTER
  const calls = center ? null : count(d.calls, 'โทรรวม', true)
  const answered = center ? null : count(d.answered, 'จำนวนรับสาย', true)
  let missed = center ? null : count(d.missed, 'จำนวนไม่รับสาย', false)
  if (!center && calls !== null && answered !== null) {
    if (answered > calls) throw new InputError('รับสายมากกว่าโทรรวมไม่ได้')
    if (missed === null) missed = calls - answered
    if (calls !== answered + missed) throw new InputError('รับสาย + ไม่รับสาย ต้องเท่ากับโทรรวม')
  }
  const talkSeconds = center ? null : count(d.talkSeconds, 'เวลาคุย', false)
  if (talkSeconds !== null && talkSeconds > 86400) throw new InputError('เวลาคุยเกิน 24 ชั่วโมงไม่ได้')
  const orders = count(d.orders, 'จำนวนออเดอร์ (ไม่มีให้ใส่ 0)', true)!
  const sales = money(d.sales)
  if (sales > 0 && orders === 0) throw new InputError('มียอดขายแต่ออเดอร์เป็น 0')
  if (!center && answered !== null && orders > answered) throw new InputError('ออเดอร์มากกว่าจำนวนรับสายไม่ได้')
  const note = typeof d.note === 'string' ? d.note.trim() : ''
  if (note.length > 500) throw new InputError('หมายเหตุยาวเกิน 500 ตัวอักษร')
  return { date, agent, expectedRevision, data: { calls, answered, missed, talkSeconds, orders, sales, note } }
}

export function baselineRows(): AgentDay[] {
  return BASELINE_ROWS.map(([date, agent, calls, answered, missed, talkSeconds, orders, sales]) => ({
    date, agent, calls, answered, missed, talkSeconds, orders, sales, note: '', source: 'image', revision: 0, updatedAt: null, actor: null,
  }))
}
/** รวมข้อมูลจากรูปกับรายงานที่กรอกบนเว็บ — วัน+พนักงานเดียวกัน ใช้ของที่กรอกบนเว็บ */
/** แถวพิเศษในตาราง crm_agent_days ที่เก็บรายการสินค้าของวันที่บอทอ่านจากรูป (ไม่ใช่พนักงาน) */
export const PRODUCTS_ROW = '#PRODUCTS'
/** saved = แถวที่กรอกบนเว็บ/บอท (ไม่รวม PRODUCTS_ROW) · fullDays = วันที่บอทลงจากรูปทั้งวัน → แถวจากรูปเก่าของวันนั้นถูกแทนทั้งวัน */
export function mergeRows(base: AgentDay[], saved: SavedAgentDay[], fullDays: Set<string> = new Set()): AgentDay[] {
  const map = new Map(base.filter(r => !fullDays.has(r.date)).map(r => [`${r.date}|${r.agent}`, r]))
  for (const s of saved) map.set(`${s.date}|${s.agent}`, { ...s.data, date: s.date, agent: s.agent, source: s.actor.startsWith('น้องฟ้าใส') ? 'bot' : 'web', revision: s.revision, updatedAt: s.updatedAt, actor: s.actor })
  return [...map.values()].sort((a, b) => a.date === b.date ? a.agent.localeCompare(b.agent) : a.date < b.date ? -1 : 1)
}
export function reportDays(rows: AgentDay[]) { return [...new Set([...BASELINE_DAYS, ...rows.map(r => r.date)])].sort() }

const rate = (a: number, b: number) => b > 0 ? a / b : null
export interface Totals { days: number; calls: number; answered: number; missed: number; talkSeconds: number; orders: number; sales: number; agentOrders: number; centerOrders: number; centerSales: number; answerRate: number | null; conv: number | null; agentConv: number | null; aov: number | null; perDay: number | null }
export function totals(rows: AgentDay[], days: string[]): Totals {
  const agents = rows.filter(r => r.agent !== CENTER), center = rows.filter(r => r.agent === CENTER)
  const sum = (rs: AgentDay[], k: 'calls' | 'answered' | 'missed' | 'talkSeconds' | 'orders' | 'sales') => rs.reduce((s, r) => s + (r[k] ?? 0), 0)
  const calls = sum(agents, 'calls'), answered = sum(agents, 'answered'), orders = sum(rows, 'orders'), sales = sum(rows, 'sales'), agentOrders = sum(agents, 'orders')
  return {
    days: days.length, calls, answered, missed: sum(agents, 'missed'), talkSeconds: sum(agents, 'talkSeconds'), orders, sales, agentOrders,
    centerOrders: sum(center, 'orders'), centerSales: sum(center, 'sales'),
    answerRate: rate(answered, calls), conv: rate(orders, answered), agentConv: rate(agentOrders, answered), aov: rate(sales, orders), perDay: rate(sales, days.length),
  }
}
export function byMonth(rows: AgentDay[], days: string[]) {
  const months = [...new Set(days.map(d => d.slice(0, 7)))].sort()
  return months.map(month => ({ month, ...totals(rows.filter(r => r.date.startsWith(month)), days.filter(d => d.startsWith(month))) }))
}
export function byAgent(rows: AgentDay[]) {
  const total = rows.reduce((s, r) => s + r.sales, 0)
  const names = [...new Set(rows.map(r => r.agent))].sort((a, b) => a === CENTER ? 1 : b === CENTER ? -1 : a.localeCompare(b))
  return names.map(agent => {
    const rs = rows.filter(r => r.agent === agent)
    const workDays = agent === CENTER ? rs.filter(r => r.orders > 0).length : rs.length
    const t = totals(rs, [...new Set(rs.map(r => r.date))])
    return { agent, label: agentLabel(agent), workDays, ...t, conv: agent === CENTER ? null : t.agentConv, talkPerDay: agent === CENTER || !rs.length ? null : t.talkSeconds / rs.length, share: rate(t.sales, total), lastDate: rs.at(-1)?.date ?? null }
  })
}
export function byDay(rows: AgentDay[], days: string[]) {
  return days.map(date => { const rs = rows.filter(r => r.date === date); return { date, ...totals(rs, [date]), agents: rs } })
}
