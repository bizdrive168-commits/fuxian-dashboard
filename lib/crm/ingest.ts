// อ่านรูปรายงานรายวันทีมเทเลเซลล์ (Excel screenshot "Fuxian Team") ด้วย AI แล้วตรวจตัวเลขให้ลงตัวก่อนบันทึก
// ใช้กับรูปที่น้องฟ้าใส (LINE) ส่งต่อมาจากกลุ่ม NCP — ดู app/api/crm/ingest/route.ts
import { CENTER, parseTalkTime, validAgent, validDate, type AgentDayData } from './model'
import { PRODUCTS } from './products'

export interface ReadAgent { name: string; calls: number; answered: number; notAnswered: number; talkTime: string | null; orders: number; total: number }
export interface ReadReport {
  type: 'daily' | 'summary' | 'other'
  date: string | null
  agents: ReadAgent[]
  center: { orders: number; total: number }
  grand: { calls: number; answered: number; notAnswered: number; orders: number; total: number } | null
  products: { name: string; total: number }[]
  productGrandTotal: number | null
}
export interface DayProduct { code: string | null; name: string; sales: number }
export interface IngestDay { date: string; entries: { agent: string; data: AgentDayData }[]; products: DayProduct[] }

export const PROMPT = `You transcribe a photo/screenshot of a Thai telesales daily report. Copy numbers exactly as printed, digit by digit. Never compute, round or "fix" a number.

Daily report layout: a date at the top-left (D/M/YYYY; the year may be Buddhist era, e.g. 2569 = 2026), a table titled "Fuxian Team" with rows "Agent PL xx", an optional "Center Total" row and a "Grand Total" row. Columns: โทรรวม (calls), รับสาย (answered), รับสาย%, ไม่รับสาย (notAnswered), ไม่รับสาย%, TALK TIME, Order, Total, Con%, Size. Below it a product pivot "Row Labels / Total Price" with one row per product and a Grand Total.

Other images: a "summary" is a product-only report for a date range (e.g. "รายงานยอดขาย 2-14/11/69", with QTY columns, no agent table). Anything else is "other".

Reply with JSON only:
{"type":"daily"|"summary"|"other",
 "date":"YYYY-MM-DD in Gregorian years, or null",
 "agents":[{"name":"Agent PL 18","calls":0,"answered":0,"notAnswered":0,"talkTime":"h:mm:ss","orders":0,"total":0}],
 "center":{"orders":0,"total":0},
 "grand":{"calls":0,"answered":0,"notAnswered":0,"orders":0,"total":0},
 "products":[{"name":"product name as printed","total":0}],
 "productGrandTotal":0}
Blank cells are 0. Include every product row, including shipping rows. Numbers without commas.`

const n = (v: unknown) => { const x = typeof v === 'string' ? Number(v.replace(/,/g, '')) : Number(v); return Number.isFinite(x) ? Math.round(x) : NaN }

/** แปลงผล JSON จาก AI ให้เป็นรูปแบบเดียว (ไม่เชื่อชนิดข้อมูลจาก AI) */
export function normalize(raw: unknown): ReadReport {
  const r = (raw ?? {}) as Record<string, any>
  const type = r.type === 'daily' || r.type === 'summary' ? r.type : 'other'
  let date: string | null = typeof r.date === 'string' ? r.date.trim() : null
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number(date.slice(0, 4)) > 2400) date = `${Number(date.slice(0, 4)) - 543}${date.slice(4)}`
  const agents = Array.isArray(r.agents) ? r.agents.map((a: any) => ({ name: String(a?.name ?? '').trim(), calls: n(a?.calls), answered: n(a?.answered), notAnswered: n(a?.notAnswered), talkTime: a?.talkTime ? String(a.talkTime) : null, orders: n(a?.orders ?? 0), total: n(a?.total ?? 0) })) : []
  const g = r.grand
  return {
    type, date, agents,
    center: { orders: n(r.center?.orders ?? 0) || 0, total: n(r.center?.total ?? 0) || 0 },
    grand: g ? { calls: n(g.calls), answered: n(g.answered), notAnswered: n(g.notAnswered), orders: n(g.orders), total: n(g.total) } : null,
    products: Array.isArray(r.products) ? r.products.map((p: any) => ({ name: String(p?.name ?? '').trim(), total: n(p?.total) })).filter((p: any) => p.name) : [],
    productGrandTotal: r.productGrandTotal == null ? null : n(r.productGrandTotal),
  }
}

/** ตรวจว่าตัวเลขในรูปลงตัวกันเอง · blocking = ห้ามบันทึก · warnings = บันทึกได้แต่แจ้ง */
export function check(r: ReadReport, today: string) {
  const blocking: string[] = [], warnings: string[] = []
  if (r.type !== 'daily') return { blocking: ['ไม่ใช่รูปรายงานรายวัน'], warnings }
  try { validDate(r.date) } catch { blocking.push('อ่านวันที่ไม่ได้'); return { blocking, warnings } }
  if (r.date! > today) blocking.push(`วันที่ในรูป (${r.date}) เป็นวันในอนาคต`)
  if (!r.grand) { blocking.push('ไม่พบแถว Grand Total'); return { blocking, warnings } }
  if (!r.agents.length) blocking.push('ไม่พบชื่อพนักงาน')
  const bad = (v: number) => !Number.isFinite(v) || v < 0
  for (const a of r.agents) {
    if ([a.calls, a.answered, a.notAnswered, a.orders, a.total].some(bad)) blocking.push(`ตัวเลขของ ${a.name} อ่านไม่ครบ`)
    else if (a.calls !== a.answered + a.notAnswered) blocking.push(`${a.name}: โทรรวม ${a.calls} ≠ รับสาย ${a.answered} + ไม่รับสาย ${a.notAnswered}`)
    try { validAgent(a.name) } catch { blocking.push(`ชื่อพนักงาน "${a.name}" ไม่ถูกต้อง`) }
    if (a.talkTime) { try { parseTalkTime(a.talkTime) } catch { warnings.push(`เวลาคุยของ ${a.name} อ่านไม่ได้`) } }
  }
  const sum = (k: keyof ReadAgent) => r.agents.reduce((s, a) => s + (a[k] as number), 0)
  const g = r.grand
  if (sum('calls') !== g.calls) blocking.push(`โทรรวมของพนักงาน (${sum('calls')}) ≠ Grand Total (${g.calls})`)
  if (sum('answered') !== g.answered) blocking.push(`รับสายรวม (${sum('answered')}) ≠ Grand Total (${g.answered})`)
  if (sum('orders') + r.center.orders !== g.orders) blocking.push(`ออเดอร์พนักงาน + ศูนย์ (${sum('orders') + r.center.orders}) ≠ Grand Total (${g.orders})`)
  if (sum('total') + r.center.total !== g.total) blocking.push(`ยอดพนักงาน + ศูนย์ (${sum('total') + r.center.total}) ≠ Grand Total (${g.total})`)
  const ps = r.products.reduce((s, p) => s + (Number.isFinite(p.total) ? p.total : 0), 0)
  if (r.products.length && ps !== g.total) warnings.push(`ตารางสินค้ารวม ${ps.toLocaleString('th-TH')} บาท ไม่ตรงกับยอดทีม ${g.total.toLocaleString('th-TH')} บาท (บันทึกยอดทีม)`)
  if (!r.products.length && g.total > 0) warnings.push('ไม่พบตารางสินค้าในรูป')
  return { blocking, warnings }
}

const norm = (s: string) => s.replace(/ฟู่เซียน/g, 'ฟูเซียน').replace(/มิลดิ/g, 'มิลติ').replace(/ฟูเซียนโค/g, 'ฟูเซียน โค').replace(/\s+/g, ' ').trim().toLowerCase()
const BY_NAME = new Map(PRODUCTS.map(p => [norm(p.name), p.code]))
/** หารหัสจากชื่อ: ตรงตัวก่อน ถ้าไม่ตรง (ฟอนต์/สระต่างกันเล็กน้อย) ดูจากกลุ่มสินค้า + ขนาดแพ็ก แล้วเช็กว่ายอดหารราคาต่อชุดลงตัว */
export function productCode(name: string, sales?: number) {
  const exact = BY_NAME.get(norm(name))
  if (exact) return exact
  const s = name.normalize('NFC').toLowerCase().replace(/\s+/g, '')
  const pack = s.match(/p(\d+)$/)?.[1], free = s.match(/(\d+)แถม(\d+)/)
  const family = /4\+โค|ออยล์4\+/.test(s) ? 'ชุดมิลติออยล์ + โคคิวเท็น'
    : /garlic|กระเทียม/.test(s) ? 'Garlic Plus' : /b-?balance/.test(s) ? 'B-Balance Complex'
    : /q10|โคคิว|คิวเท็น/.test(s) ? 'โคคิวเท็น ซิกเนเจอร์' : /มิล|มัล|multi|ออยล์|โฮลิสติก/.test(s) ? 'มิลติออยล์ โฮลิสติก' : null
  if (!family) return null
  const candidates = PRODUCTS.filter(p => p.family === family).filter(p => {
    const pp = p.name.toLowerCase().replace(/\s+/g, '')
    if (free) return pp.includes(`${free[1]}แถม${free[2]}`)
    if (family === 'ชุดมิลติออยล์ + โคคิวเท็น') return true
    return pack ? pp.endsWith(`p${pack}`) : !/p\d+$/.test(pp)
  }).filter(p => sales === undefined || sales % p.unitPrice === 0)
  return candidates.length === 1 ? candidates[0].code : null
}

export function toDay(r: ReadReport): IngestDay {
  const entries: IngestDay["entries"] = r.agents.map(a => ({
    agent: validAgent(a.name),
    data: { calls: a.calls, answered: a.answered, missed: a.notAnswered, talkSeconds: a.talkTime ? (() => { try { return parseTalkTime(a.talkTime!) } catch { return null } })() : null, orders: a.orders, sales: a.total, note: '' },
  }))
  if (r.center.orders || r.center.total) entries.push({ agent: CENTER, data: { calls: null, answered: null, missed: null, talkSeconds: null, orders: r.center.orders, sales: r.center.total, note: '' } })
  const products = r.products.filter(p => p.total > 0).map(p => ({ code: productCode(p.name, p.total), name: p.name, sales: p.total }))
  return { date: r.date!, entries, products }
}

/** เรียก AI ผ่าน OpenRouter อ่านรูป 1 ครั้ง */
export async function readImage(image: Uint8Array, mime: string, model: string, key = process.env.OPENROUTER_API_KEY): Promise<ReadReport> {
  if (!key) throw new Error('OPENROUTER_API_KEY is not set')
  const url = `data:${mime};base64,${Buffer.from(image).toString('base64')}`
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Title': 'Fuxian CRM report reader' },
    body: JSON.stringify({ model, temperature: 0, response_format: { type: 'json_object' }, messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT }, { type: 'image_url', image_url: { url } }] }] }),
    signal: AbortSignal.timeout(40_000),
  })
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const body = await res.json()
  const text: string = body?.choices?.[0]?.message?.content ?? ''
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)
  return normalize(JSON.parse(json))
}

export const MODELS = (process.env.CRM_VISION_MODELS || 'anthropic/claude-haiku-5.5,openai/gpt-5.6-luna').split(',').map(s => s.trim()).filter(Boolean)

/** อ่านด้วยรุ่นแรก ถ้าตัวเลขไม่ลงตัวลองรุ่นถัดไป · คืนผลที่ผ่านการตรวจ หรือผลสุดท้ายพร้อมปัญหา */
export async function readAndCheck(image: Uint8Array, mime: string, today: string) {
  let last: { report: ReadReport; blocking: string[]; warnings: string[]; model: string } | null = null
  for (const model of MODELS) {
    try {
      const report = await readImage(image, mime, model)
      const c = check(report, today)
      last = { report, ...c, model }
      if (report.type !== 'daily' || !c.blocking.length) return last
    } catch (e) {
      if (!last && model === MODELS.at(-1)) throw e
    }
  }
  if (!last) throw new Error('อ่านรูปไม่สำเร็จ')
  return last
}
