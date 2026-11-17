export const SHEET_ID = '1xm3-iZeG5EFJUv4vmXR3kpy8I-rQa-VBfp3aOplow5k'
export const SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`
export const REPORT_MONTH = '2026-10'
export const channels = ['Facebook', 'Line', 'Tiktok', 'Shopee', 'Lazada', 'CRM'] as const
export type Channel = typeof channels[number]
export type Grid = unknown[][]
export type Grids = Record<string, Grid>
export interface DailyAdsRow {
  date: string; channel: Channel; sales: number | null; ads: number | null
  orders: number | null; visitors: number | null; cvr: number | null
  transfer: number | null; cod: number | null
  calls: number | null; answered: number | null; missed: number | null
  issues: string[]
  conversionValue?: number | null; adOrders?: number | null; newMessages?: number | null
  oldMessages?: number | null; talkSeconds?: number | null; size?: number | null; note?: string
}
export interface ReceiptRow { date: string; goship: number | null; tiktok: number | null; shopee: number | null; lazada: number | null; returned?: number | null; note?: string }
export interface DailyAdsReport {
  source: string; month: string; fetchedAt: string; lastDate: string | null
  targets: Record<Channel, number>; previous: Record<Channel, number | null>
  dailyMinimum: number; rows: DailyAdsRow[]; receipts: ReceiptRow[]
}
export function numeric(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v !== 'string' || !/^-?\d[\d,]*(\.\d+)?$/.test(v.trim())) return null
  const n = Number(v.replaceAll(',', ''))
  return Number.isFinite(n) ? n : null
}
export function ratio(a: number | null, b: number | null) { return a !== null && b !== null && b > 0 ? a / b : null }
// The older deployed dashboard returns MM-DD; this report is explicitly limited to one month/year.
export function metricDate(date: string, month: string) { return /^\d{2}-\d{2}$/.test(date) ? `${month.slice(0, 4)}-${date}` : date.slice(0, 10) }
function addKnown(a: number | null, b: number | null) { return a === null && b === null ? null : (a ?? 0) + (b ?? 0) }
export function deriveRow(input: DailyAdsRow): DailyAdsRow {
  const r = { ...input, issues: [] as string[] }
  const social = r.channel === 'Facebook' || r.channel === 'Line', crm = r.channel === 'CRM'
  if (social) r.sales = addKnown(r.transfer, r.cod) ?? r.sales
  if (r.channel === 'Facebook' && r.newMessages != null && r.oldMessages != null) r.visitors = r.newMessages + r.oldMessages
  if (crm || r.channel === 'Line') r.ads = null
  r.cvr = ratio(r.orders, crm ? r.answered : r.visitors)
  if (r.sales === null) r.issues.push('ยังไม่กรอกยอดขาย')
  if (r.orders === null) r.issues.push('ยังไม่กรอกออเดอร์')
  if (!crm && r.channel !== 'Line' && r.ads === null) r.issues.push('ยังไม่กรอกค่า Ads')
  if (social && (r.transfer === null || r.cod === null)) r.issues.push('ยอดโอน/COD ยังไม่ครบ')
  if (crm && (r.calls === null || r.answered === null || r.missed === null)) r.issues.push('ข้อมูลโทรยังไม่ครบ')
  if (crm && r.calls !== null && r.answered !== null && r.missed !== null && r.calls !== r.answered + r.missed) r.issues.push('รับสาย + ไม่รับสาย ไม่เท่ากับโทรรวม')
  if (r.sales !== null && r.sales > 0 && r.orders === 0) r.issues.push('มียอดขายแต่ออเดอร์เป็น 0')
  if (['Tiktok', 'Shopee', 'Facebook'].includes(r.channel) && r.visitors === null) r.issues.push('ยังไม่กรอกผู้เข้าชม/ข้อความ')
  return r
}
export function parseDailyAds(grids: Grids, fetchedAt = new Date().toISOString()): DailyAdsReport {
  for (const name of [...channels, 'รวม', 'CODรับจริง']) {
    if (!grids[name]?.length) throw new Error(`ไม่พบแท็บ ${name} ในชีตต้นทาง`)
  }
  // Fail closed if someone changes the workbook structure rather than silently reading a different metric.
  for (const name of channels) if (grids[name][0]?.[0] !== 'Date') throw new Error(`หัวตาราง ${name} เปลี่ยนไป กรุณาตรวจแหล่งข้อมูล`)
  if (grids.Facebook[0][6] !== 'Real sale' || grids.Tiktok[0][5] !== 'Real sale' || grids.CRM[0][11] !== 'Total') throw new Error('โครงสร้างคอลัมน์ยอดขายเปลี่ยนไป')
  const rows: DailyAdsRow[] = []
  const receipts: ReceiptRow[] = []
  const targets = {} as Record<Channel, number>
  const previous = {} as Record<Channel, number | null>
  channels.forEach((name, i) => {
    const target = numeric(grids['รวม'][1]?.[i + 1])
    if (target === null || target < 0) throw new Error(`ไม่พบเป้าขาย ${name}`)
    targets[name] = target
    previous[name] = numeric(grids['รวม'][2]?.[i + 1])
  })
  for (let day = 1; day <= 31; day++) {
    const date = `${REPORT_MONTH}-${String(day).padStart(2, '0')}`
    for (const channel of channels) {
      const raw = grids[channel].find((r, i) => i > 0 && numeric(r[0]) === day) ?? []
      const n = (i: number) => numeric(raw[i])
      const social = channel === 'Facebook' || channel === 'Line'
      const crm = channel === 'CRM'
      const transfer = social ? n(channel === 'Facebook' ? 4 : 1) : null
      const cod = social ? n(channel === 'Facebook' ? 5 : 2) : null
      const sales = social ? addKnown(transfer, cod) : n(crm ? 11 : 5)
      const orders = n(channel === 'Facebook' || crm ? 7 : channel === 'Line' ? 3 : channel === 'Tiktok' ? 8 : 6)
      const ads = social && channel === 'Line' || crm ? null : n(1)
      const visitors = channel === 'Facebook' ? n(12) : channel === 'Tiktok' || channel === 'Shopee' ? n(7) : null
      const calls = crm ? n(1) : null, answered = crm ? n(2) : null, missed = crm ? n(4) : null
      rows.push(deriveRow({ date, channel, sales, ads, orders, visitors, cvr: ratio(orders, crm ? answered : visitors), transfer, cod, calls, answered, missed, issues: [],
        conversionValue: !crm && channel !== 'Line' ? n(2) : null,
        adOrders: !social && !crm ? n(4) : null,
        newMessages: channel === 'Facebook' ? n(10) : null, oldMessages: channel === 'Facebook' ? n(11) : null,
        talkSeconds: crm && n(6) !== null ? Math.round(n(6)! * 86400) : null, size: crm ? n(9) : null, note: channel === 'Facebook' && typeof raw[16] === 'string' ? raw[16] : '' }))
    }
    const receipt = grids['CODรับจริง'].find((r, i) => i > 0 && numeric(r[0]) === day) ?? []
    receipts.push({ date, goship: numeric(receipt[4]), tiktok: addKnown(numeric(receipt[7]), numeric(receipt[8])), shopee: numeric(receipt[10]), lazada: numeric(receipt[13]), returned: numeric(receipt[3]) })
  }
  const active = rows.filter(r => r.sales !== null || r.ads !== null || r.calls !== null)
  return { source: SHEET_URL, month: REPORT_MONTH, fetchedAt, lastDate: active.at(-1)?.date ?? null, targets, previous, dailyMinimum: 75000, rows, receipts }
}
export function summarize(report: DailyAdsReport, from: string, to: string) {
  const rows = report.rows.filter(r => report.lastDate !== null && r.date >= from && r.date <= to && r.date <= report.lastDate)
  const sum = (rs: DailyAdsRow[], key: 'sales' | 'ads' | 'orders' | 'transfer' | 'calls' | 'answered' | 'missed') => rs.reduce((s, r) => s + (r[key] ?? 0), 0)
  const totals = channels.map(channel => {
    const selected = rows.filter(r => r.channel === channel)
    const sales = sum(selected, 'sales'), ads = sum(selected, 'ads'), orders = sum(selected, 'orders')
    return { channel, sales, ads, orders, aov: ratio(sales, orders), mer: ratio(sales, ads), target: report.targets[channel], knownSales: selected.filter(r => r.sales !== null).length, missing: selected.filter(r => r.issues.length).length }
  })
  const daily = [...new Set(rows.map(r => r.date))].map(date => {
    const selected = rows.filter(r => r.date === date)
    return { date, sales: sum(selected, 'sales'), ads: sum(selected, 'ads'), complete: selected.every(r => r.issues.length === 0) }
  })
  const receiptRows = report.receipts.filter(r => r.date >= from && r.date <= to)
  const cashByChannel = (key: 'goship' | 'tiktok' | 'shopee' | 'lazada') => ({ amount: receiptRows.reduce((s, r) => s + (r[key] ?? 0), 0), days: receiptRows.filter(r => r[key] !== null).length })
  const sales = sum(rows, 'sales'), ads = sum(rows, 'ads')
  return { totals, daily, sales, ads, mer: ratio(sales, ads), target: Object.values(report.targets).reduce((s, v) => s + v, 0), issues: rows.filter(r => r.issues.length), crm: { calls: sum(rows, 'calls'), answered: sum(rows, 'answered'), missed: sum(rows, 'missed') }, cash: { goship: cashByChannel('goship'), tiktok: cashByChannel('tiktok'), shopee: cashByChannel('shopee'), lazada: cashByChannel('lazada'), transfer: sum(rows, 'transfer') } }
}
