// สรุปยอดเหลือรวม Facebook + LINE + CRM — สูตรเดียวกับหน้าของแต่ละช่อง ยอดต้องตรงกันเสมอ
//   Facebook: ยอดจริง − ต้นทุน − ของแถม − ค่าแอด (เฉพาะวันที่มียอดจริง)
//   LINE: ยอดขาย − ต้นทุน − ของแถม − ค่าใช้จ่ายรายเดือนเฉลี่ยรายวัน
//   CRM: ยอดขาย − ต้นทุน (รวมทุกอย่างแล้ว)
import type { DayRow } from '@/lib/targets/model'
import { lineSummary } from '@/lib/line/summary'
import { crmLeft } from '@/lib/crm/profit'
import { OWN_COGS_PCT, OWN_GIFT_PCT } from '@/lib/utils/ownCogs'

export type OwnChannel = 'facebook' | 'line' | 'crm'
export const OWN_CHANNELS: OwnChannel[] = ['facebook', 'line', 'crm']
export interface OwnMoney { sales: number; cogs: number; gift: number; ads: number; expense: number; left: number }
export type OwnTotals = OwnMoney & { days: number }
export interface FbSnapshot { daily?: { date: string; sales?: number; spend?: number }[]; salesDays?: string[] }

const zero = (): OwnTotals => ({ sales: 0, cogs: 0, gift: 0, ads: 0, expense: 0, left: 0, days: 0 })
const add = (t: OwnTotals, m: OwnMoney, days = 1) => {
  for (const k of ['sales', 'cogs', 'gift', 'ads', 'expense', 'left'] as const) t[k] += m[k]
  t.days += days
  return t
}

export function ownSummary(input: { from: string; to: string; today: string; lineRows: DayRow[]; fb: FbSnapshot; crmRows: { date: string; sales: number | null }[] }) {
  const { from, today, lineRows, fb, crmRows } = input
  const to = input.to < today ? input.to : today
  const inRange = (d: string) => d >= from && d <= to
  const byDate = new Map<string, Partial<Record<OwnChannel, OwnMoney>>>()
  const put = (date: string, ch: OwnChannel, m: OwnMoney) => byDate.set(date, { ...byDate.get(date), [ch]: m })

  // วันที่ยังไม่มียอดจริงของ Facebook ไม่นับทั้งยอดและค่าแอด (เหมือนหน้า Facebook)
  const salesDays = new Set(fb.salesDays ?? [])
  for (const d of fb.daily ?? []) {
    if (!inRange(d.date) || !salesDays.has(d.date)) continue
    const sales = d.sales ?? 0, ads = d.spend ?? 0, cogs = sales * OWN_COGS_PCT / 100, gift = sales * OWN_GIFT_PCT / 100
    put(d.date, 'facebook', { sales, cogs, gift, ads, expense: 0, left: sales - cogs - gift - ads })
  }
  for (const d of lineSummary(lineRows.filter(r => inRange(r.date)), today).days) {
    if (d.sales == null) continue
    put(d.date, 'line', { sales: d.sales, cogs: d.cogs!, gift: d.gift!, ads: 0, expense: d.expense!, left: d.left! })
  }
  const crm = new Map<string, number>()
  for (const r of crmRows) if (inRange(r.date)) crm.set(r.date, (crm.get(r.date) ?? 0) + (r.sales ?? 0))
  for (const [date, sales] of crm) put(date, 'crm', { gift: 0, ads: 0, expense: 0, ...crmLeft(sales) })

  const channels: Record<OwnChannel, OwnTotals> = { facebook: zero(), line: zero(), crm: zero() }
  const total = zero()
  const days = [...byDate.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([date, ch]) => {
    const t = zero()
    for (const c of OWN_CHANNELS) { const m = ch[c]; if (m) { add(channels[c], m); add(t, m, 0) } }
    add(total, t)
    return { date, ch, total: t as OwnMoney }
  })
  const fbFirst = (fb.daily ?? []).reduce<string | null>((a, d) => (a === null || d.date < a ? d.date : a), null)
  return { days, channels, total, /** ข้อมูล Facebook เก็บย้อนหลังจำกัด: มีค่า = ช่วงที่เลือกเริ่มก่อนข้อมูลแอดวันแรก */ fbMissingBefore: fbFirst && from < fbFirst ? fbFirst : null }
}
