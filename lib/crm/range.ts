// รูปสรุปยอดขายตามสินค้าหลายวัน ("รายงานยอดขาย 1-12/12/69") → เทียบกับยอดรายวันที่ CRM นับได้
// เก็บในตาราง crm_agent_days แถวพิเศษ agent = RANGE_PREFIX + วันเริ่ม, entry_date = วันสุดท้าย (ไม่มีช่อง sales จึงไม่ถูกนับเป็นยอด)
import { PRODUCTS_ROW, baselineRows, mergeRows, reportDays, type AgentDay, type SavedAgentDay } from './model'
import { TARGET_ROW, type MonthTarget } from './target'
import { addDays, dateRange, productData, productStats, type ProductData, type ProductRow } from './compare'
import { PRODUCTS } from './products'

export const RANGE_PREFIX = '#RANGE:'
export interface RangeItem { code: string; name: string; qty: number | null; total: number }
export interface RangeReport { from: string; to: string; items: RangeItem[]; grandQty: number | null; grandTotal: number; updatedAt?: string }

/** แยกแถวในตาราง crm_agent_days เป็นข้อมูลแต่ละชนิด (ใช้ทั้งหน้า CRM และตอนบอทเทียบยอด) */
export function assemble(all: SavedAgentDay[]) {
  const targets: MonthTarget[] = all.filter(s => s.agent === TARGET_ROW).map(s => { const d = s.data as unknown as { team?: number | null; agents?: Record<string, number> }; return { month: s.date.slice(0, 7), team: d.team ?? null, agents: d.agents ?? {}, revision: s.revision, updatedAt: s.updatedAt, actor: s.actor } })
  const ranges: RangeReport[] = all.filter(s => s.agent.startsWith(RANGE_PREFIX)).map(s => { const d = s.data as unknown as RangeReport; return { from: d.from, to: d.to, items: d.items, grandQty: d.grandQty, grandTotal: d.grandTotal, updatedAt: s.updatedAt } })
  // แถว PRODUCTS_ROW = รายการสินค้าของวันที่น้องฟ้าใสอ่านจากรูป → วันนั้นใช้ข้อมูลจากรูปใหม่ทั้งวัน
  const productDays = all.filter(s => s.agent === PRODUCTS_ROW), fullDays = new Set(productDays.map(s => s.date))
  const rows = mergeRows(baselineRows(), all.filter(s => !s.agent.startsWith('#')), fullDays)
  const products = productDays.flatMap(s => ((s.data as unknown as { products?: { code: string | null; name: string; sales: number }[] }).products ?? []).map(p => [s.date, p.code ?? `NEW:${p.name}`, p.sales] as ProductRow))
  return { rows, days: reportDays(rows), products, productDates: [...fullDays], targets, ranges }
}

const SHORT = new Map(PRODUCTS.map(p => [p.code, p.short]))
export interface RangeLine { code: string; label: string; imgQty: number | null; imgTotal: number; crmQty: number; crmTotal: number; diff: number; /** วันที่ CRM มีสินค้านี้ */ days: string[] }
export interface RangeCheck { from: string; to: string; image: number; crm: number; diff: number; imageQty: number | null; crmQty: number; missing: string[]; lines: RangeLine[]; off: RangeLine[]; /** ตารางทีมกับตารางสินค้าใน CRM ต่างกันเท่าไร */ teamVsProducts: number }

/** เทียบรูปสรุป 1 รูปกับ CRM · diff = รูป − CRM (บวก = CRM ขาด, ลบ = CRM เกิน) */
export function checkRange(r: RangeReport, rows: Pick<AgentDay, 'date' | 'sales'>[], days: string[], data: ProductData): RangeCheck {
  const crm = rows.filter(x => x.date >= r.from && x.date <= r.to).reduce((s, x) => s + x.sales, 0)
  const stats = new Map(productStats(r.from, r.to, data).map(p => [p.code, p]))
  const items = new Map<string, RangeItem>()
  for (const i of r.items) { const o = items.get(i.code); items.set(i.code, o ? { ...o, qty: o.qty === null || i.qty === null ? null : o.qty + i.qty, total: o.total + i.total } : i) }
  const lines = [...new Set([...items.keys(), ...stats.keys()])].map((code): RangeLine => {
    const i = items.get(code), s = stats.get(code)
    return { code, label: SHORT.get(code) ?? i?.name ?? s?.short ?? code, imgQty: i ? i.qty : 0, imgTotal: i?.total ?? 0, crmQty: s?.units ?? 0, crmTotal: s?.sales ?? 0, diff: (i?.total ?? 0) - (s?.sales ?? 0), days: Object.keys(s?.byDate ?? {}).sort() }
  }).filter(l => l.imgTotal || l.crmTotal).sort((a, b) => b.imgTotal - a.imgTotal || b.crmTotal - a.crmTotal) // ของแถม 0 บาท ไม่เทียบ
  const have = new Set(days)
  // ทีมไม่ทำงานวันอาทิตย์
  const missing = dateRange(r.from, r.to).filter(d => !have.has(d) && new Date(d + 'T00:00:00Z').getUTCDay() !== 0)
  return { from: r.from, to: r.to, image: r.grandTotal, crm, diff: r.grandTotal - crm, imageQty: r.grandQty, crmQty: lines.reduce((s, l) => s + l.crmQty, 0), missing, lines, off: lines.filter(l => l.diff !== 0).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)), teamVsProducts: crm - lines.reduce((s, l) => s + l.crmTotal, 0) }
}
export const rangeMatches = (c: RangeCheck) => c.diff === 0 && !c.off.length

export interface RangeSegment { from: string; to: string; image: number; crm: number; diff: number }
/** รูปที่เริ่มวันเดียวกัน (1–5, 1–12) เอามาลบกันได้ → รู้ว่าส่วนต่างเกิดในช่วงไหน · มีรูปเดียว = [] */
export function rangeSegments(r: RangeReport, all: RangeReport[], rows: Pick<AgentDay, 'date' | 'sales'>[]): RangeSegment[] {
  const chain = [...all.filter(x => x.from === r.from && x.to < r.to), r].sort((a, b) => a.to < b.to ? -1 : 1)
  if (chain.length < 2) return []
  return chain.map((x, i) => {
    const prev = chain[i - 1], from = prev ? addDays(prev.to, 1) : x.from
    const image = x.grandTotal - (prev?.grandTotal ?? 0), crm = rows.filter(y => y.date >= from && y.date <= x.to).reduce((s, y) => s + y.sales, 0)
    return { from, to: x.to, image, crm, diff: image - crm }
  })
}

const MONTHS = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
const baht = (n: number) => Math.round(n).toLocaleString('th-TH')
const part = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return { y: String(y + 543).slice(2), m: MONTHS[m], d: dd, ym: d.slice(0, 7) } }
export const dayLabel = (d: string) => `${part(d).d} ${part(d).m}`
export function rangeLabel(from: string, to: string) {
  const a = part(from), b = part(to)
  return from === to ? `${b.d} ${b.m} ${b.y}` : a.ym === b.ym ? `${a.d}–${b.d} ${b.m} ${b.y}` : `${a.d} ${a.m}${a.y === b.y ? '' : ` ${a.y}`} – ${b.d} ${b.m} ${b.y}`
}
/** "CRM ขาด 4 ชุด (4,360 บาท)" */
export function lineText(l: RangeLine) {
  const q = l.imgQty === null ? null : Math.abs(l.imgQty - l.crmQty)
  return `CRM ${l.diff > 0 ? 'ขาด' : 'เกิน'}${q ? ` ${q} ชุด` : ''} (${baht(Math.abs(l.diff))} บาท)`
}

/** ข้อความตอบในกลุ่ม LINE */
export function rangeReply(c: RangeCheck, warnings: string[] = []) {
  const head = `📊 เทียบยอด ${rangeLabel(c.from, c.to)}`, warn = warnings.map(w => `⚠️ ${w}`)
  const miss = c.missing.length ? [`📅 CRM ไม่มีรายงานวันที่ ${c.missing.map(dayLabel).join(', ')} ถ้ามีรูปรายงานวันนั้น ส่งมาได้เลย`] : []
  if (rangeMatches(c)) return [head, `✅ ตรงกัน ${baht(c.image)} บาท`, ...warn].join('\n')
  return [head, `รูปสรุป ${baht(c.image)} · CRM ${baht(c.crm)}`,
    c.diff ? `❗ ต่างกัน ${baht(Math.abs(c.diff))} บาท (CRM ${c.diff > 0 ? 'ขาด' : 'เกิน'})` : '❗ ยอดรวมเท่ากัน แต่รายสินค้าไม่ตรง',
    ...miss, ...c.off.slice(0, 8).map(l => `• ${l.label}: ${lineText(l)}`), ...(c.off.length > 8 ? [`• และอีก ${c.off.length - 8} รายการ ดูในหน้า CRM`] : []), ...warn].join('\n')
}
