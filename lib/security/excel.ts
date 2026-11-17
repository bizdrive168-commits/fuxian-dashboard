import ExcelJS from 'exceljs'

const MAX_EXCEL_BYTES = 10 * 1024 * 1024

function cellValue(value: ExcelJS.CellValue): unknown {
  if (value && typeof value === 'object') {
    if ('result' in value) return value.result ?? null
    if ('richText' in value) return value.richText.map((part) => part.text).join('')
    if ('text' in value) return value.text
  }
  return value ?? null
}

export async function readExcel(file: File): Promise<ExcelJS.Workbook> {
  if (file.size <= 0 || file.size > MAX_EXCEL_BYTES) {
    throw new Error('ไฟล์ Excel ต้องมีขนาดไม่เกิน 10 MB')
  }
  if (!/\.(xlsx|xlsm)$/i.test(file.name)) {
    throw new Error('รองรับเฉพาะไฟล์ .xlsx หรือ .xlsm')
  }
  const workbook = new ExcelJS.Workbook()
  const bytes = Buffer.from(await file.arrayBuffer())
  await workbook.xlsx.load(bytes as any)
  return workbook
}

export function sheetRows(sheet: ExcelJS.Worksheet): unknown[][] {
  const rows: unknown[][] = []
  sheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
    const values = Array.isArray(row.values) ? row.values.slice(1).map(cellValue) : []
    rows[rowNumber - 1] = values
  })
  return rows
}

export function excelSerialDate(value: number): string | null {
  if (!Number.isFinite(value) || value <= 0) return null
  const milliseconds = Math.round((value - 25569) * 86_400_000)
  const date = new Date(milliseconds)
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10)
}
