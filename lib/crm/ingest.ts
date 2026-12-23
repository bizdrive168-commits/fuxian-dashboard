// อ่านรูปรายงานรายวันทีมเทเลเซลล์ (Excel screenshot "Fuxian Team") ด้วย AI แล้วตรวจตัวเลขให้ลงตัวก่อนบันทึก
// ใช้กับรูปที่น้องฟ้าใส (LINE) ส่งต่อมาจากกลุ่ม NCP — ดู app/api/crm/ingest/route.ts
import { CENTER, parseTalkTime, validAgent, validDate, type AgentDayData } from './model'
import { PRODUCTS } from './products'
import type { RangeItem, RangeReport } from './range'

export interface ReadAgent { name: string; calls: number; answered: number; notAnswered: number; talkTime: string | null; orders: number; total: number }
/** ยอดขายตามแคมเปญ 1 แถว · name = ชื่อตามที่เห็นในรูป */
export interface CampaignRow { name: string; total: number }
export interface ReadReport {
  type: 'daily' | 'summary' | 'campaign' | 'other'
  date: string | null
  agents: ReadAgent[]
  center: { orders: number; total: number }
  grand: { calls: number; answered: number; notAnswered: number; orders: number; total: number } | null
  products: { name: string; total: number }[]
  productGrandTotal: number | null
  /** เฉพาะ type 'campaign': เดือนบนหัวรูป (YYYY-MM ค.ศ.) ทุกแถวแคมเปญ และ Grand Total ตามที่พิมพ์ในรูป */
  month: string | null
  campaigns: CampaignRow[]
  grandTotal: number | null
  /** เฉพาะ type 'summary' (ยอดขายตามสินค้าหลายวัน): ช่วงวันที่บนหัวรูป ทุกแถวสินค้า และ Grand Total (QTY) */
  from: string | null
  to: string | null
  items: { name: string; code: string | null; qty: number | null; total: number }[]
  grandQty: number | null
}
export interface DayProduct { code: string | null; name: string; sales: number }
export interface IngestDay { date: string; entries: { agent: string; data: AgentDayData }[]; products: DayProduct[] }

export const PROMPT = `You transcribe a photo/screenshot of a Thai telesales daily report. Copy numbers exactly as printed, digit by digit. Never compute, round or "fix" a number.

Daily report layout: a date at the top-left (D/M/YYYY; the year may be Buddhist era, e.g. 2569 = 2026), a table titled "Fuxian Team" with rows "Agent PL xx", an optional "Center Total" row and a "Grand Total" row. Columns: โทรรวม (calls), รับสาย (answered), รับสาย%, ไม่รับสาย (notAnswered), ไม่รับสาย%, TALK TIME, Order, Total, Con%, Size. Below it a product pivot "Row Labels / Total Price" with one row per product and a Grand Total.

Campaign report layout ("campaign"): an Excel pivot titled "สรุปยอดขายตามแคมเปญ <month> <year>" (e.g. "สรุปยอดขายตามแคมเปญ พ.ย. 69  Fuxian"), columns "Campaign Name" and "Grand Total", one row per campaign (e.g. "1.ยอดขายครั้งแรก", "2.ซื้อซ้ำในNC", "3.Rescue") and a last row "Grand Total". The number and names of the rows can change: return every campaign row exactly as printed, including the leading number, even if the name is cut off. Do not include the "Grand Total" row in "campaigns"; put it in "grandTotal". The month is in the title: ม.ค.=01 ก.พ.=02 มี.ค.=03 เม.ย.=04 พ.ค.=05 มิ.ย.=06 ก.ค.=07 ส.ค.=08 ก.ย.=09 ต.ค.=10 พ.ย.=11 ธ.ค.=12; a two-digit year is Buddhist era (69 = 2569 = 2026), so "พ.ย. 69" is "2026-11".

Range summary layout ("summary"): an Excel product report for a date range, titled "รายงานยอดขาย <range>" (e.g. "รายงานยอดขาย 1-12/12/69 (Dedicated)"), columns "Product Name", "Product Code", "Sum of QTY", "Sum of Total Price", one row per product and a last row "Grand Total"; no agent table, no "Campaign Name" column. Return every product row in "items" exactly as printed, including rows with price 0, without the Grand Total row; put the Grand Total row in "grandQty" and "grandTotal". The range is day-day/month/year with a two-digit Buddhist year: "1-12/12/69" is from 2026-12-01 to 2026-12-12; "2-30/11/69" is from 2026-11-02 to 2026-11-30.

Anything else is "other", including screenshots of a web dashboard, weekly tables with one column per week, delivery notes and slips.

Reply with JSON only:
{"type":"daily"|"summary"|"campaign"|"other",
 "date":"YYYY-MM-DD in Gregorian years, or null",
 "agents":[{"name":"Agent PL 18","calls":0,"answered":0,"notAnswered":0,"talkTime":"h:mm:ss","orders":0,"total":0}],
 "center":{"orders":0,"total":0},
 "grand":{"calls":0,"answered":0,"notAnswered":0,"orders":0,"total":0},
 "products":[{"name":"product name as printed","total":0}],
 "productGrandTotal":0,
 "month":"YYYY-MM in Gregorian years (campaign only), or null",
 "campaigns":[{"name":"campaign name as printed","total":0}],
 "from":"YYYY-MM-DD in Gregorian years (summary only), or null",
 "to":"YYYY-MM-DD in Gregorian years (summary only), or null",
 "items":[{"name":"product name as printed","code":"product code digits","qty":0,"total":0}],
 "grandQty":0,
 "grandTotal":0}
For a summary report fill only type, from, to, items, grandQty and grandTotal; use null for a number you cannot read.
For a campaign report fill only type, month, campaigns and grandTotal; use null for a number you cannot read.
Blank cells are 0. Include every product row, including shipping rows. Numbers without commas.`

const n = (v: unknown) => { const x = typeof v === 'string' ? Number(v.replace(/,/g, '')) : Number(v); return Number.isFinite(x) ? Math.round(x) : NaN }

/** ตัวเลขที่ว่าง/อ่านไม่ได้ = NaN (ห้ามกลายเป็น 0 เงียบ ๆ) */
const strict = (v: unknown) => v == null || v === '' ? NaN : n(v)
/** เดือนเป็น YYYY-MM ค.ศ. · รับปีพุทธ (2569-11 หรือ 69-11) ด้วย */
function toMonth(v: unknown): string | null {
  const m = typeof v === 'string' ? v.trim().match(/^(\d{4}|\d{2})-(\d{1,2})(?:-\d{1,2})?$/) : null
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return null
  const y = Number(m[1]) < 100 ? Number(m[1]) + 2500 : Number(m[1])
  return `${y > 2400 ? y - 543 : y}-${m[2].padStart(2, '0')}`
}

/** วันที่ YYYY-MM-DD · ปีพุทธ 4 หลักแปลงเป็น ค.ศ. · ใช้ไม่ได้ = null */
function toDate(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const m = v.trim().match(/^(\d{4})-(\d{2}-\d{2})$/)
  if (!m) return null
  try { return validDate(`${Number(m[1]) > 2400 ? Number(m[1]) - 543 : m[1]}-${m[2]}`) } catch { return null }
}
const orNull = (x: number) => Number.isFinite(x) ? x : null

/** แปลงผล JSON จาก AI ให้เป็นรูปแบบเดียว (ไม่เชื่อชนิดข้อมูลจาก AI) */
export function normalize(raw: unknown): ReadReport {
  const r = (raw ?? {}) as Record<string, any>
  const type = r.type === 'daily' || r.type === 'summary' || r.type === 'campaign' ? r.type : 'other'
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
    month: type === 'campaign' ? toMonth(r.month) : null,
    campaigns: type === 'campaign' && Array.isArray(r.campaigns)
      ? r.campaigns.map((c: any) => ({ name: String(c?.name ?? '').replace(/\s+/g, ' ').trim(), total: strict(c?.total) })).filter((c: CampaignRow) => c.name && !/^grand\s*total$/i.test(c.name)) : [],
    grandTotal: type !== 'campaign' && type !== 'summary' ? null : orNull(strict(r.grandTotal)),
    from: type === 'summary' ? toDate(r.from) : null,
    to: type === 'summary' ? toDate(r.to) : null,
    items: type === 'summary' && Array.isArray(r.items)
      ? r.items.map((i: any) => ({ name: String(i?.name ?? '').replace(/\s+/g, ' ').trim(), code: String(i?.code ?? '').replace(/\D/g, '') || null, qty: orNull(strict(i?.qty)), total: strict(i?.total) })).filter((i: { name: string }) => i.name && !/^grand\s*total$/i.test(i.name)) : [],
    grandQty: type === 'summary' ? orNull(strict(r.grandQty)) : null,
  }
}

/** ตรวจรูปยอดขายตามแคมเปญ: ผลรวมทุกแถวต้องเท่า Grand Total (ไม่ตรง = แจ้งเตือน แต่ยังบันทึกตามที่เห็นในรูป) */
export function checkCampaign(r: ReadReport, today: string) {
  const blocking: string[] = [], warnings: string[] = []
  if (!r.month) blocking.push('อ่านเดือนบนหัวรูปไม่ได้')
  else if (r.month > today.slice(0, 7)) blocking.push(`เดือนในรูป (${r.month}) เป็นเดือนในอนาคต`)
  if (!r.campaigns.length) blocking.push('ไม่พบแถวแคมเปญ')
  for (const c of r.campaigns) if (!Number.isFinite(c.total)) blocking.push(`อ่านยอดของ "${c.name}" ไม่ได้`)
  if (new Set(r.campaigns.map(c => c.name)).size !== r.campaigns.length) blocking.push('มีชื่อแคมเปญซ้ำกันในรูป')
  if (blocking.length) return { blocking, warnings }
  const sum = r.campaigns.reduce((s, c) => s + c.total, 0)
  if (r.grandTotal === null) warnings.push('อ่านแถว Grand Total ไม่ได้')
  else if (sum !== r.grandTotal) warnings.push(`ผลรวมทุกแคมเปญ ${sum.toLocaleString('th-TH')} ไม่ตรงกับ Grand Total ${r.grandTotal.toLocaleString('th-TH')} ในรูป`)
  return { blocking, warnings }
}

/** ตรวจรูปสรุปหลายวัน: ต้องลงตัวกับ Grand Total ก่อน ไม่งั้นผลเทียบกับ CRM จะผิดเพราะอ่านรูปผิด */
export function checkSummary(r: ReadReport, today: string) {
  const blocking: string[] = [], warnings: string[] = []
  if (!r.from || !r.to || r.from > r.to) blocking.push('อ่านช่วงวันที่บนหัวรูปไม่ได้')
  else if (r.to > today) blocking.push(`วันที่ในรูป (${r.to}) เป็นวันในอนาคต`)
  if (!r.items.length) blocking.push('ไม่พบแถวสินค้า')
  for (const i of r.items) if (!Number.isFinite(i.total)) blocking.push(`อ่านยอดของ "${i.name}" ไม่ได้`)
  if (r.grandTotal === null) blocking.push('อ่านแถว Grand Total ไม่ได้')
  if (blocking.length) return { blocking, warnings }
  const sum = r.items.reduce((s, i) => s + i.total, 0)
  if (sum !== r.grandTotal) blocking.push(`ผลรวมทุกสินค้า ${sum.toLocaleString('th-TH')} ไม่ตรงกับ Grand Total ${r.grandTotal!.toLocaleString('th-TH')} ในรูป`)
  const qty = r.items.some(i => i.qty === null) ? null : r.items.reduce((s, i) => s + i.qty!, 0)
  if (qty === null || r.grandQty === null || qty !== r.grandQty) warnings.push('จำนวนชุดในรูปอ่านได้ไม่ลงตัว ดูยอดเงินเป็นหลัก')
  return { blocking, warnings }
}

/** ตรวจว่าตัวเลขในรูปลงตัวกันเอง · blocking = ห้ามบันทึก · warnings = บันทึกได้แต่แจ้ง */
export function check(r: ReadReport, today: string) {
  if (r.type === 'campaign') return checkCampaign(r, today)
  if (r.type === 'summary') return checkSummary(r, today)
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
    : /q10|โคคิว|คิวเท็น|โคควิ|ควิเห็น|ซิกเนเจอร์/.test(s) ? 'โคคิวเท็น ซิกเนเจอร์' : /มิล|มัล|multi|ออยล์|โฮลิสติก/.test(s) ? 'มิลติออยล์ โฮลิสติก' : null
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

const CODES = new Set(PRODUCTS.map(p => p.code))
/** รูปสรุปที่ผ่าน checkSummary แล้ว → รายงานช่วงวัน · ใช้รหัสในรูปก่อน ถ้าไม่รู้จักค่อยจับคู่จากชื่อ */
export function toRange(r: ReadReport): RangeReport {
  const items = r.items.map((i): RangeItem => ({ code: i.code && CODES.has(i.code) ? i.code : (i.total > 0 && productCode(i.name, i.total)) || i.code || `NEW:${i.name}`, name: i.name, qty: i.qty, total: i.total }))
  return { from: r.from!, to: r.to!, items, grandQty: r.grandQty, grandTotal: r.grandTotal! }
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

interface Attempt { report: ReadReport; blocking: string[]; warnings: string[]; model: string }
/** ผลนี้ใช้ได้เลย ไม่ต้องลองรุ่นถัดไป · รูปแคมเปญที่ยอดรวมไม่ตรงให้ลองอ่านซ้ำก่อน */
const settled = (a: Attempt) => a.report.type === 'daily' || a.report.type === 'summary' ? !a.blocking.length : a.report.type === 'campaign' ? !a.blocking.length && !a.warnings.length : true
/** เลือกผลที่ดีกว่าเมื่อยังไม่มีผลที่ลงตัว · เคยอ่านเป็นแคมเปญได้แล้ว ไม่ให้รุ่นถัดไปที่อ่านแย่กว่ามาทับ */
export function betterAttempt(prev: Attempt | null, next: Attempt) {
  return prev?.report.type === 'campaign' && !prev.blocking.length && !(next.report.type === 'campaign' && settled(next)) ? prev : next
}

/** อ่านด้วยรุ่นแรก ถ้าตัวเลขไม่ลงตัวลองรุ่นถัดไป · คืนผลที่ผ่านการตรวจ หรือผลสุดท้ายพร้อมปัญหา */
export async function readAndCheck(image: Uint8Array, mime: string, today: string) {
  let last: Attempt | null = null
  for (const model of MODELS) {
    try {
      const report = await readImage(image, mime, model)
      const c = check(report, today)
      last = betterAttempt(last, { report, ...c, model })
      if (settled(last)) return last
    } catch (e) {
      if (!last && model === MODELS.at(-1)) throw e
    }
  }
  if (!last) throw new Error('อ่านรูปไม่สำเร็จ')
  return last
}
