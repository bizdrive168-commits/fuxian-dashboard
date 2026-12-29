// สรุปยอดเหลือรวมทุกช่องทาง — สูตรเดียวกับหน้าของแต่ละช่อง ยอดต้องตรงกันเสมอ
//   Facebook: ยอดจริง − ต้นทุน − ของแถม − ค่าแอด (เฉพาะวันที่มียอดจริง)
//   LINE: ยอดขาย − ต้นทุน − ของแถม − ค่าใช้จ่ายรายเดือนเฉลี่ยรายวัน
//   CRM: ยอดขาย − ต้นทุน (รวมทุกอย่างแล้ว)
//   Shopee/Lazada/TikTok: ยอดก่อนหักยกเลิก − ยกเลิก − ต้นทุน − ค่าธรรมเนียม − ค่าแอด (lib/utils/profitCalc.ts)
import type { DayRow } from '@/lib/targets/model'
import { lineSummary } from '@/lib/line/summary'
import { crmLeft } from '@/lib/crm/profit'
import { OWN_COGS_PCT, OWN_GIFT_PCT } from '@/lib/utils/ownCogs'
import { calcProfitAcrossPlatforms, type ProfitBreakdown } from '@/lib/utils/profitCalc'

export type MarketChannel = 'shopee' | 'lazada' | 'tiktok'
export type OwnChannel = 'facebook' | 'line' | 'crm'
export type Channel = OwnChannel | MarketChannel
export const OWN_CHANNELS: OwnChannel[] = ['facebook', 'line', 'crm']
export const MARKET_CHANNELS: MarketChannel[] = ['shopee', 'lazada', 'tiktok']
export const CHANNELS: Channel[] = [...OWN_CHANNELS, ...MARKET_CHANNELS]
const KEYS = ['sales', 'refund', 'cogs', 'gift', 'fees', 'ads', 'expense', 'left'] as const
export type Money = Record<(typeof KEYS)[number], number>
export type Totals = Money & { days: number }
export interface FbSnapshot { daily?: { date: string; sales?: number; spend?: number }[]; salesDays?: string[] }
/** แถว dailyData ของ /api/dashboard · cancelAmount null = ยังไม่มียอดยกเลิกจริง ใช้ % ประมาณการ */
export interface MarketRow { date: string; platform: string; gmv: number; adSpend: number; cancelAmount: number | null }

const zero = (): Totals => ({ sales: 0, refund: 0, cogs: 0, gift: 0, fees: 0, ads: 0, expense: 0, left: 0, days: 0 })
const money = (m: Partial<Money>): Money => { const { days: _, ...z } = zero(); return { ...z, ...m } }
const add = (t: Totals, m: Money, days = 0) => { for (const k of KEYS) t[k] += m[k]; t.days += days; return t }
export const sumTotals = (list: Totals[]) => list.reduce((t, x) => { add(t, x); t.days = Math.max(t.days, x.days); return t }, zero())
const fromProfit = (p: ProfitBreakdown): Money => money({
  sales: p.gmv, refund: p.refundAmount, cogs: p.cogsAmount, ads: p.adSpend, left: p.netProfit,
  fees: p.commissionAmount + p.serviceAmount + p.transactionAmount + p.affiliateAmount,
})
const marketMoney = (rows: MarketRow[]) => fromProfit(calcProfitAcrossPlatforms(rows.map(r => ({ gmv: r.gmv, adSpend: r.adSpend, platform: r.platform, refund: r.cancelAmount }))))

export function ownSummary(input: { from: string; to: string; today: string; lineRows: DayRow[]; fb: FbSnapshot; crmRows: { date: string; sales: number | null }[]; marketRows: MarketRow[] }) {
  const { from, today, lineRows, fb, crmRows } = input
  const to = input.to < today ? input.to : today
  const inRange = (d: string) => d >= from && d <= to
  const byDate = new Map<string, Partial<Record<Channel, Money>>>()
  const put = (date: string, ch: Channel, m: Money) => byDate.set(date, { ...byDate.get(date), [ch]: m })

  // วันที่ยังไม่มียอดจริงของ Facebook ไม่นับทั้งยอดและค่าแอด (เหมือนหน้า Facebook)
  const salesDays = new Set(fb.salesDays ?? [])
  for (const d of fb.daily ?? []) {
    if (!inRange(d.date) || !salesDays.has(d.date)) continue
    const sales = d.sales ?? 0, ads = d.spend ?? 0, cogs = sales * OWN_COGS_PCT / 100, gift = sales * OWN_GIFT_PCT / 100
    put(d.date, 'facebook', money({ sales, cogs, gift, ads, left: sales - cogs - gift - ads }))
  }
  for (const d of lineSummary(lineRows.filter(r => inRange(r.date)), today).days) {
    if (d.sales == null) continue
    put(d.date, 'line', money({ sales: d.sales, cogs: d.cogs!, gift: d.gift!, expense: d.expense!, left: d.left! }))
  }
  const crm = new Map<string, number>()
  for (const r of crmRows) if (inRange(r.date)) crm.set(r.date, (crm.get(r.date) ?? 0) + (r.sales ?? 0))
  for (const [date, sales] of crm) put(date, 'crm', money(crmLeft(sales)))

  const market = input.marketRows.filter(r => inRange(r.date))
  for (const ch of MARKET_CHANNELS) {
    const mine = market.filter(r => r.platform === ch)
    for (const date of new Set(mine.map(r => r.date))) put(date, ch, marketMoney(mine.filter(r => r.date === date)))
  }

  const channels = Object.fromEntries(CHANNELS.map(c => [c, zero()])) as Record<Channel, Totals>
  const days = [...byDate.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([date, ch]) => {
    const t = zero()
    for (const c of CHANNELS) { const m = ch[c]; if (m) { add(channels[c], m, 1); add(t, m) } }
    return { date, ch, total: t as Money }
  })
  // ยอดรวมมาร์เก็ตเพลสคิดจากทั้งช่วงแบบเดียวกับแท็บของช่องนั้น (วันที่ยกเลิกมากกว่ายอดขาย บวกรายวันแล้วจะต่างเล็กน้อย)
  for (const ch of MARKET_CHANNELS) if (channels[ch].days) channels[ch] = { ...marketMoney(market.filter(r => r.platform === ch)), days: channels[ch].days }

  const own = sumTotals(OWN_CHANNELS.map(c => channels[c])), marketTotal = sumTotals(MARKET_CHANNELS.map(c => channels[c]))
  const fbFirst = (fb.daily ?? []).reduce<string | null>((a, d) => (a === null || d.date < a ? d.date : a), null)
  return {
    days, channels, own, market: marketTotal, total: { ...sumTotals([own, marketTotal]), days: days.length },
    /** ข้อมูล Facebook เก็บย้อนหลังจำกัด: มีค่า = ช่วงที่เลือกเริ่มก่อนข้อมูลแอดวันแรก */
    fbMissingBefore: fbFirst && from < fbFirst ? fbFirst : null,
    /** มียอดขายแต่ค่าแอดเป็น 0 → ยอดเหลืออาจสูงเกินจริง */
    noAds: MARKET_CHANNELS.map(ch => ({ ch, days: market.filter(r => r.platform === ch && r.gmv > 0 && !r.adSpend).length })).filter(x => x.days > 0),
    /** ช่องที่ยังไม่มียอดยกเลิกจริง ใช้ % ประมาณการ */
    estimatedRefund: MARKET_CHANNELS.filter(ch => channels[ch].days && market.some(r => r.platform === ch && r.cancelAmount == null)),
  }
}
