import ExcelJS from 'exceljs'
import { sheetRows } from '@/lib/security/excel'
import { SHEET_ID, parseDailyAds, type Grids } from './model'

export async function readDailyAds() {
  const response = await fetch(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=xlsx`, { cache: 'no-store', signal: AbortSignal.timeout(20000) })
  if (!response.ok || !response.headers.get('content-type')?.includes('spreadsheetml')) throw new Error('อ่าน Google Sheets ไม่สำเร็จ กรุณาตรวจสิทธิ์เข้าถึงชีตต้นทาง')
  const bytes = Buffer.from(await response.arrayBuffer())
  if (bytes.length > 10 * 1024 * 1024) throw new Error('ไฟล์ต้นทางใหญ่เกิน 10 MB')
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(bytes as never)
  const grids: Grids = {}
  for (const sheet of workbook.worksheets) grids[sheet.name] = sheetRows(sheet)
  return parseDailyAds(grids)
}
