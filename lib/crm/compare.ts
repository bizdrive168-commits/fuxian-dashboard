// เทียบ 7 วันล่าสุดกับ 7 วันก่อนหน้า (นับตามวันปฏิทิน) — ทั้งตัวเลขทีม พนักงาน และรายสินค้าตามรหัส
import { totals, byAgent, byDay, type AgentDay } from './model'
import { PRODUCTS, DAY_PRODUCTS, type ProductInfo } from './products'
import { productCode } from './ingest'
import { promoPriceOf } from './promos'

export const addDays = (d: string, n: number) => { if (!d) return d; const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10) }
export const dateRange = (from: string, to: string) => { const out: string[] = []; if (!from || !to) return out; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out }
const rate = (a: number, b: number) => b ? a / b : null
/** เปลี่ยนไปกี่ % (null ถ้าเทียบไม่ได้) */
export const change = (cur: number | null, prev: number | null) => cur === null || prev === null || prev === 0 ? null : (cur - prev) / Math.abs(prev)

export interface Period { from: string; to: string; calendar: string[]; days: string[] }
export function makePeriod(from: string, to: string, allDays: string[]): Period {
  return { from, to, calendar: dateRange(from, to), days: allDays.filter(d => d >= from && d <= to) }
}
export function periods(end: string, allDays: string[], size = 7): { cur: Period; prev: Period } {
  return { cur: makePeriod(addDays(end, -(size - 1)), end, allDays), prev: makePeriod(addDays(end, -(2 * size - 1)), addDays(end, -size), allDays) }
}
const monthEnd = (m: string) => { const [y, mm] = m.split('-').map(Number); return new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10) }
/** ช่วงก่อนหน้าที่ยาวเท่ากัน · ถ้าเป็นเดือนเต็ม (วันที่ 1 ถึงสิ้นเดือน) จะเทียบกับเดือนก่อนทั้งเดือน */
export function previousPeriod(p: Period, allDays: string[]): Period {
  if (p.from.endsWith('-01') && p.to === monthEnd(p.from.slice(0, 7))) {
    const prevEnd = addDays(p.from, -1)
    return makePeriod(prevEnd.slice(0, 8) + '01', prevEnd, allDays)
  }
  const len = p.calendar.length
  return makePeriod(addDays(p.from, -len), addDays(p.from, -1), allDays)
}

export interface ProductStat extends ProductInfo { units: number; sales: number; daysSold: number; byDate: Record<string, { units: number; sales: number }> }
const INFO = new Map(PRODUCTS.map(p => [p.code, p]))
/** สินค้าที่ยังไม่มีในรายการรหัส (บอทอ่านเจอชื่อใหม่) → นับ 1 ชุดต่อวัน ราคาต่อชุดไม่ทราบ */
const infoOf = (code: string): ProductInfo => INFO.get(code) ?? { code, name: code.replace(/^NEW:/, ''), short: code.replace(/^NEW:/, ''), family: 'อื่นๆ (ยังไม่มีรหัส)', unitPrice: promoPriceOf(code.replace(/^NEW:/, '')) }

/** [date, code, sales] */
export type ProductRow = [string, string, number]
export interface ProductData { rows: ProductRow[]; days: Set<string> }
/** รวมข้อมูลสินค้าจากรูปเดิม (ในโค้ด) กับที่น้องฟ้าใสอ่านจากรูปใหม่ · วันที่บอทลงแล้วใช้ของบอททั้งวัน */
export function productData(extra: ProductRow[] = [], extraDates: string[] = []): ProductData {
  const over = new Set(extraDates)
  const base = DAY_PRODUCTS.filter(r => !over.has(r[0]))
  // ชื่อที่บอทอ่านเพี้ยน (เช่น "ฟุเซียนโคควิเห็น ... P2") → ถ้าจับคู่กับรหัสเดิมได้ ใช้รหัสเดิม
  const fixed = extra.map(([d, code, s]): ProductRow => code.startsWith('NEW:') ? [d, productCode(code.slice(4), s) ?? code, s] : [d, code, s])
  return { rows: [...base, ...fixed], days: new Set([...base.map(r => r[0]), ...extraDates]) }
}
export const BASE_PRODUCTS = productData()

export function productStats(from: string, to: string, data: ProductData = BASE_PRODUCTS): ProductStat[] {
  const map = new Map<string, ProductStat>()
  for (const [date, code, sales] of data.rows) {
    if (date < from || date > to) continue
    const info = infoOf(code)
    const s = map.get(code) ?? { ...info, units: 0, sales: 0, daysSold: 0, byDate: {} }
    const units = info.unitPrice ? Math.round(sales / info.unitPrice) : 1
    s.units += units; s.sales += sales
    const cell = s.byDate[date] ?? (s.daysSold++, { units: 0, sales: 0 })
    cell.units += units; cell.sales += sales; s.byDate[date] = cell
    map.set(code, s)
  }
  return [...map.values()].sort((a, b) => b.sales - a.sales)
}
export function summarize(rows: AgentDay[], p: Period, data: ProductData = BASE_PRODUCTS) {
  const rs = rows.filter(r => r.date >= p.from && r.date <= p.to)
  const t = totals(rs, p.days)
  const products = productStats(p.from, p.to, data)
  const units = products.reduce((s, x) => s + x.units, 0), productSales = products.reduce((s, x) => s + x.sales, 0)
  const productCoverage = p.days.filter(d => data.days.has(d)).length
  return {
    ...t, rows: rs, products, units, productSales, productCoverage,
    unitPrice: rate(productSales, units),
    unitsPerOrder: productCoverage === p.days.length ? rate(units, t.orders) : null,
    salesPerCall: rate(t.sales - t.centerSales, t.calls), salesPerAnswered: rate(t.sales - t.centerSales, t.answered),
    centerShare: rate(t.centerSales, t.sales),
    talkPerAgentDay: rate(t.talkSeconds, rs.filter(r => r.calls !== null).length),
    agents: byAgent(rs), daily: byDay(rs, p.days),
  }
}
export type Summary = ReturnType<typeof summarize>
