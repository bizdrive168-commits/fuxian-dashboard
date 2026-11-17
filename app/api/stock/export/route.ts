import { getReports } from '@/lib/stock/store'
import { stockCsv } from '@/lib/stock/export'
import { buildStockReport, stockFilters } from '@/lib/stock/reporting'
import { stockReportTables, type StockReportView } from '@/lib/stock/report-tables'
import { csvCell } from '@/lib/stock/model'
import {canReadStock} from '@/lib/stock/read-access'
export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  if(!await canReadStock(request))return Response.json({error:'กรุณาเข้าสู่ระบบเพื่อดาวน์โหลดข้อมูลสต็อก'},{status:401,headers:{'Cache-Control':'private, no-store'}})
  try {
    const params=new URL(request.url).searchParams,reports=await getReports()
    if(params.get('format')==='xlsx'){
      const {stockWorkbook}=await import('@/lib/stock/workbook')
      const result=await stockWorkbook(reports,params)
      return new Response(new Uint8Array(result.buffer),{headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="fuxian-stock-report.xlsx"','Cache-Control':'no-store'}})
    }
    const mode=params.get('mode')||''
    if(['stock','index','daily','orders','monthly','lots'].includes(mode)){
      const table=stockReportTables(buildStockReport(reports,stockFilters(params)))[mode as StockReportView]
      return new Response('\uFEFF'+[table.headers,...table.rows].map(r=>r.map(csvCell).join(',')).join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="fuxian-${mode}.csv"`,'Cache-Control':'no-store'}})
    }
    return new Response(stockCsv(reports,params), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="fuxian-stock-history.csv"', 'Cache-Control': 'no-store' } })
  } catch(error) { const message=error instanceof Error?error.message:'';const valid=/กรุณา|วันที่|เดือน|วันเริ่ม|ตัวกรอง/.test(message);return Response.json({ error:valid?message:'ดาวน์โหลดไม่สำเร็จ กรุณาลองใหม่' }, { status:valid?400:503 }) }
}
