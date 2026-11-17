import { channels, deriveRow, REPORT_MONTH, SHEET_URL, type Channel, type DailyAdsReport, type DailyAdsRow, type ReceiptRow } from './model'

export const numberFields = ['sales', 'ads', 'orders', 'visitors', 'transfer', 'cod', 'calls', 'answered', 'missed', 'conversionValue', 'adOrders', 'newMessages', 'oldMessages', 'talkSeconds', 'size'] as const
export type NumberField = typeof numberFields[number]
export const receiptFields = ['goship', 'tiktok', 'shopee', 'lazada', 'returned'] as const
export class InputError extends Error {}
export class ConflictError extends Error {}
export function validMonth(value: unknown): string {
  if (typeof value !== 'string' || !/^(20\d{2})-(0[1-9]|1[0-2])$/.test(value)) throw new InputError('เดือนต้องอยู่ในรูป YYYY-MM')
  return value
}
export function monthDays(month: string) { validMonth(month); return new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate() }
export function validDate(value: unknown): string {
  if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw new InputError('วันที่ไม่ถูกต้อง')
  return value
}
export function blankReport(month: string): DailyAdsReport {
  const targets = { Facebook: 1200000, Line: 200000, Tiktok: 500000, Shopee: 600000, Lazada: 60000, CRM: 250000 }
  const rows: DailyAdsRow[] = [], receipts: ReceiptRow[] = []
  for (let i = 1; i <= monthDays(month); i++) {
    const date = `${month}-${String(i).padStart(2, '0')}`
    for (const channel of channels) rows.push(deriveRow({ date, channel, sales: null, ads: null, orders: null, visitors: null, cvr: null, transfer: null, cod: null, calls: null, answered: null, missed: null, issues: [] }))
    receipts.push({ date, goship: null, tiktok: null, shopee: null, lazada: null })
  }
  return { source: month === REPORT_MONTH ? SHEET_URL : '', month, fetchedAt: '', lastDate: null, targets, previous: { Facebook: null, Line: null, Tiktok: null, Shopee: null, Lazada: null, CRM: null }, dailyMinimum: 75000, rows, receipts }
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InputError('รูปแบบข้อมูลไม่ถูกต้อง')
  return value as Record<string, unknown>
}
function number(value: unknown, integer = false): number | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e10 || (integer && !Number.isSafeInteger(value))) throw new InputError('กรอกตัวเลขตั้งแต่ 0 ขึ้นไป; จำนวนรายการต้องเป็นจำนวนเต็ม')
  return value
}
function note(value: unknown) { if (value === undefined) return ''; if (typeof value !== 'string' || value.length > 2000) throw new InputError('หมายเหตุต้องไม่เกิน 2,000 ตัวอักษร'); return value.trim() }
export interface Edit { kind: 'entry' | 'receipt' | 'settings'; key: string; month: string; expectedRevision: number; data: Record<string, unknown> }
export function validateEdit(input: unknown): Edit {
  const body = object(input), raw = object(body.data)
  if (!Number.isSafeInteger(body.expectedRevision) || Number(body.expectedRevision) < 0) throw new InputError('กรุณาโหลดข้อมูลล่าสุดก่อนบันทึก')
  const expectedRevision = Number(body.expectedRevision)
  if (body.kind === 'settings') {
    const month = validMonth(body.month), rawTargets = object(raw.targets), targets = {} as Record<Channel, number>
    for (const c of channels) { const n = number(rawTargets[c]); if (n === null) throw new InputError('กรอกเป้าครบทุกช่องทาง'); targets[c] = n }
    const dailyMinimum = number(raw.dailyMinimum)
    if (dailyMinimum === null) throw new InputError('กรอกขั้นต่ำรายวัน')
    return { kind: 'settings', key: month, month, expectedRevision, data: { targets, dailyMinimum } }
  }
  const date = validDate(body.date), month = date.slice(0, 7)
  const data: Record<string, unknown> = { date, note: note(raw.note) }
  if (body.kind === 'receipt') {
    for (const f of receiptFields) data[f] = number(raw[f])
    return { kind: 'receipt', key: date, month, expectedRevision, data }
  }
  if (body.kind !== 'entry' || !channels.includes(body.channel as Channel)) throw new InputError('เลือกช่องทางให้ถูกต้อง')
  data.channel = body.channel
  const integers: readonly string[] = ['orders', 'visitors', 'calls', 'answered', 'missed', 'adOrders', 'newMessages', 'oldMessages', 'talkSeconds']
  for (const f of numberFields) data[f] = number(raw[f], integers.includes(f))
  if (body.channel === 'CRM' && data.calls !== null && data.answered !== null && data.missed !== null && Number(data.calls) !== Number(data.answered) + Number(data.missed)) throw new InputError('รับสาย + ไม่รับสาย ต้องเท่ากับโทรรวม')
  return { kind: 'entry', key: `${date}:${body.channel}`, month, expectedRevision, data }
}
export interface SavedEdit { kind: string; key: string; data: Record<string, unknown>; revision: number; updatedAt: string; actor: string }
export function composeReport(base: DailyAdsReport, edits: SavedEdit[]): DailyAdsReport {
  const report = structuredClone(base)
  for (const edit of edits) {
    if (edit.kind === 'entry') report.rows = report.rows.map(r => `${r.date}:${r.channel}` === edit.key ? deriveRow({ ...r, ...edit.data }) : r)
    if (edit.kind === 'receipt') report.receipts = report.receipts.map(r => r.date === edit.key ? { ...r, ...edit.data } : r)
    if (edit.kind === 'settings') { report.targets = edit.data.targets as DailyAdsReport['targets']; report.dailyMinimum = Number(edit.data.dailyMinimum) }
  }
  report.lastDate = report.rows.filter(r => r.sales !== null || r.ads !== null || r.calls !== null || r.orders !== null).map(r => r.date).sort().at(-1) ?? null
  return report
}
