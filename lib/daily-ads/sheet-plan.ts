import { REPORT_MONTH, SHEET_ID, type Channel } from './model'
import type { Edit } from './entries'
export interface SheetJob { kind: Edit['kind']; key: string; month: string; revision: number; data: Record<string, unknown>; actor: string }
export interface SheetCell { sheet: string; row: number; column: number; value: number | string | null; formula?: boolean; totalTiktok?: boolean }
export const inputColumns: Record<Channel, Record<string, number>> = {
  Facebook: { ads: 2, conversionValue: 3, transfer: 5, cod: 6, orders: 8, newMessages: 11, oldMessages: 12, visitors: 13 },
  Line: { transfer: 2, cod: 3, orders: 4 },
  Tiktok: { ads: 2, conversionValue: 3, adOrders: 5, sales: 6, visitors: 8, orders: 9 },
  Shopee: { ads: 2, conversionValue: 3, adOrders: 5, sales: 6, orders: 7, visitors: 8 },
  Lazada: { ads: 2, conversionValue: 3, adOrders: 5, sales: 6, orders: 7 },
  CRM: { calls: 2, answered: 3, missed: 5, talkSeconds: 7, orders: 8, size: 10, sales: 12 },
}
export function sheetPlan(job: SheetJob): SheetCell[] {
  if (job.month !== REPORT_MONTH) throw new Error('เดือนนี้ยังไม่ได้ผูก Google Sheets กรุณาติดต่อผู้ดูแล')
  const cells: SheetCell[] = []
  if (job.kind === 'settings') {
    const targets = job.data.targets as Record<Channel, number>
    ;(['Facebook', 'Line', 'Tiktok', 'Shopee', 'Lazada', 'CRM'] as const).forEach((c, i) => cells.push({ sheet: 'รวม', row: 2, column: i + 2, value: targets[c] }))
    cells.push({ sheet: 'รวม', row: 4, column: 2, value: `ห้ามต่ำกว่า ${Number(job.data.dailyMinimum).toLocaleString('en-US')} บาท รวมทุกช่องทาง` })
    return cells
  }
  const date = String(job.data.date), day = Number(date.slice(-2)), row = day + 1
  if (date.slice(0, 7) !== REPORT_MONTH || !/^\d{4}-\d{2}-(0[1-9]|[12]\d|3[01])$/.test(date)) throw new Error('วันที่ไม่ตรงกับชีตปลายทาง')
  if (job.kind === 'receipt') {
    for (const [field, column] of Object.entries({ goship: 5, tiktok: 8, shopee: 11, lazada: 14, returned: 4 })) cells.push({ sheet: 'CODรับจริง', row, column, value: job.data[field] as number | null, ...(field === 'tiktok' ? { totalTiktok: true } : {}) })
    return cells
  }
  const channel = job.data.channel as Channel
  if (!inputColumns[channel]) throw new Error('ไม่พบช่องทาง')
  for (const [field, column] of Object.entries(inputColumns[channel])) {
    let value = job.data[field] as number | null
    if (field === 'talkSeconds' && value != null) value = value / 86400
    if (channel === 'Facebook' && field === 'visitors' && job.data.newMessages != null && job.data.oldMessages != null) value = Number(job.data.newMessages) + Number(job.data.oldMessages)
    cells.push({ sheet: channel, row, column, value: value ?? null })
  }
  if (channel === 'Facebook' || channel === 'Line') {
    const column = channel === 'Facebook' ? 7 : 6
    const totalOnly = job.data.transfer == null && job.data.cod == null && job.data.sales != null
    cells.push({ sheet: channel, row, column, value: totalOnly ? Number(job.data.sales) : channel === 'Facebook' ? `=SUM(E${row}:F${row})` : `=SUM(B${row}:C${row})`, ...(totalOnly ? {} : { formula: true }) })
  }
  if (channel === 'Facebook') cells.push({ sheet: channel, row, column: 17, value: String(job.data.note ?? '') })
  if (channel === 'Tiktok') cells.push({ sheet: channel, row, column: 10, value: `=IFERROR(I${row}/H${row},"")`, formula: true })
  if (channel === 'CRM') {
    cells.push({ sheet: channel, row, column: 9, value: `=IFERROR(H${row}/C${row},"")`, formula: true })
    cells.push({ sheet: 'รวม', row: day + 4, column: 7, value: `=CRM!L${row}`, formula: true })
  }
  return cells
}
export { SHEET_ID }
