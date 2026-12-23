// สรุปโปรเน้น CRM + สียอดขายรายวัน · แค็ตตาล็อกโปรอยู่ที่ ./promos
import { BASE_PRODUCTS, type ProductData } from './compare'
import { PROMOS, promoIdOf, nameOf, type Promo } from './promos'
export * from './promos'

export interface PromoStat extends Promo { units: number; sales: number; daysSold: number }
/** สรุปทุกโปรในช่วงวันที่ · units = ยอดเงิน ÷ ราคาโปร */
export function promoSummary(from: string, to: string, data: ProductData = BASE_PRODUCTS) {
  const stats = new Map<string, PromoStat>(PROMOS.map(p => [p.id, { ...p, units: 0, sales: 0, daysSold: 0 }]))
  const days = new Map<string, Set<string>>()
  let productSales = 0
  for (const [date, code, sales] of data.rows) {
    if (date < from || date > to) continue
    productSales += sales
    const id = promoIdOf(nameOf(code), date)
    if (!id) continue
    const s = stats.get(id)!
    s.sales += sales; s.units += Math.max(1, Math.round(sales / s.price))
    const set = days.get(id) ?? new Set(); set.add(date); days.set(id, set); s.daysSold = set.size
  }
  const list = [...stats.values()]
  const focus = list.filter(x => x.focus)
  const focusSales = focus.reduce((s, x) => s + x.sales, 0)
  const coveredDays = [...data.days].filter(d => d >= from && d <= to).length
  return { list, focus, focusSales, productSales, share: productSales ? focusSales / productSales : null, sold: focus.filter(x => x.units > 0).length, coveredDays }
}
/** เดิม: สรุปเฉพาะโปรเน้น (ยังใช้ในเทสต์) */
export const focusSummary = promoSummary

/** สียอดขายรายวัน (เหมือนชีตยอดขายรายวัน): ≥10,000 เขียว · 8,000–9,999 เหลือง · ต่ำกว่า 8,000 แดง */
export type SalesTone = 'good' | 'mid' | 'low'
export function salesTone(sales: number): SalesTone { return sales >= 10000 ? 'good' : sales >= 8000 ? 'mid' : 'low' }
export interface ToneDays { month: string; good: number; mid: number; low: number; total: number }
/** นับวันแต่ละสีของเดือน (YYYY-MM) ด้วยเกณฑ์ salesTone เดิม · นับเฉพาะวันที่มีรายงานจริง (agents ไม่ว่าง) */
export function countToneDays(days: { date: string; sales: number; agents: unknown[] }[], month: string): ToneDays {
  const out: ToneDays = { month, good: 0, mid: 0, low: 0, total: 0 }
  for (const d of days) if (d.agents.length && d.date.startsWith(month + '-')) { out[salesTone(d.sales)]++; out.total++ }
  return out
}
export const TONE_STYLE: Record<SalesTone, { cell: string; bar: string; label: string }> = {
  good: { cell: 'bg-green-100 text-green-900', bar: '#16A34A', label: '10,000 ขึ้นไป' },
  mid: { cell: 'bg-yellow-100 text-yellow-900', bar: '#EAB308', label: '8,000–9,999' },
  low: { cell: 'bg-red-100 text-red-900', bar: '#DC2626', label: 'ต่ำกว่า 8,000' },
}
