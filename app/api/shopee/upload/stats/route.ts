import { NextRequest, NextResponse } from 'next/server'
import { readExcel, sheetRows } from '@/lib/security/excel'
import { prisma } from '@/lib/db/prisma'

export const maxDuration = 60

function num(v: unknown): number {
  if (v == null || v === '') return 0
  return parseFloat(String(v).replace(/,/g, '').replace('%', '')) || 0
}

function parseThaiDate(str: string): Date | null {
  const m = str.match(/(\d{2})[-/](\d{2})[-/](\d{4})/)
  if (!m) return null
  return new Date(`${m[3]}-${m[2]}-${m[1]}T00:00:00.000Z`)
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    if (!file) return NextResponse.json({ error: 'ไม่พบไฟล์' }, { status: 400 })

    const wb = await readExcel(file)
    const ws = wb.getWorksheet('ทั้งหมด')
    if (!ws) return NextResponse.json({ error: 'ไม่พบ sheet "ทั้งหมด"' }, { status: 400 })

    const rows = sheetRows(ws)
    let hi = -1
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] as unknown[]
      const c0 = String(r?.[0] ?? '').trim()
      const c1 = String(r?.[1] ?? '')
      if ((c0 === 'วันที่' || c0 === 'Date') && (c1.includes('ยอดขาย') || c1.includes('GMV') || c1.includes('Sales'))) {
        hi = i; break
      }
    }
    if (hi < 0) return NextResponse.json({ error: 'ไม่พบ header ใน Sheet ทั้งหมด' }, { status: 400 })

    const H = (rows[hi] as unknown[]).map(h => String(h ?? ''))

    // Find column by trying multiple keyword variants
    function ci(...kws: string[]): number {
      for (const kw of kws) {
        const idx = H.findIndex(h => h && h.includes(kw))
        if (idx >= 0) return idx
      }
      return -1
    }

    const cGMV      = ci('ยอดขายทั้งหมด', 'GMV', 'ยอดขาย')
    const cOrders   = ci('คำสั่งซื้อทั้งหมด', 'คำสั่งซื้อ', 'Orders')
    const cNetSales = ci('ยอดขายที่ไม่รวมส่วนลด', 'ยอดขายสุทธิ', 'Net Sales', 'netSales')
    const cAOV      = ci('ยอดขายเฉลี่ยต่อคำสั่งซื้อ', 'ยอดขายเฉลี่ย', 'AOV', 'Avg Order')
    const cVisitors = ci('จำนวนผู้เยี่ยมชม', 'ผู้เยี่ยมชม', 'Visitors', 'Unique Visitors')
    const cClicks   = ci('จำนวนคลิก', 'คลิก', 'Clicks')
    const cCVR      = ci('อัตราการซื้อสินค้า', 'อัตราการแปลง', 'CVR', 'Conversion')
    const cCancelled= ci('คำสั่งซื้อที่ยกเลิก', 'ยกเลิก', 'Cancelled')
    const cReturned = ci('คำสั่งซื้อที่คืนเงิน', 'คืนเงิน', 'Returned', 'Refund')

    const records = (rows.slice(hi + 1) as unknown[][]).flatMap(row => {
      if (!row?.[0]) return []
      const dateStr = String(row[0]).trim()
      if (dateStr.length > 12) return []
      const date = parseThaiDate(dateStr)
      if (!date) return []
      const gmv = cGMV >= 0 ? num(row[cGMV]) : 0
      if (gmv === 0) return []
      const orders = cOrders >= 0 ? Math.round(num(row[cOrders])) : 0
      return [{ date, gmv, orders,
        netSales:         cNetSales  >= 0 ? num(row[cNetSales])         : 0,
        averageOrderValue:cAOV       >= 0 ? num(row[cAOV])              : (orders > 0 ? gmv / orders : 0),
        impressions:      cVisitors  >= 0 ? Math.round(num(row[cVisitors])) : 0,
        clicks:           cClicks    >= 0 ? Math.round(num(row[cClicks]))   : 0,
        conversionRate:   cCVR       >= 0 ? num(row[cCVR])             : 0,
        cancelledOrders:  cCancelled >= 0 ? Math.round(num(row[cCancelled])): 0,
        returnedOrders:   cReturned  >= 0 ? Math.round(num(row[cReturned])) : 0,
      }]
    })

    if (records.length === 0) return NextResponse.json({ error: 'ไม่พบข้อมูลในไฟล์' }, { status: 400 })

    const minDate = records.reduce((m, r) => r.date < m ? r.date : m, records[0].date)
    const maxDate = records.reduce((m, r) => r.date > m ? r.date : m, records[0].date)

    await prisma.dailyMetric.deleteMany({
      where: { platform: 'shopee', date: { gte: minDate, lte: maxDate } },
    })

    const now = new Date().toISOString()
    await prisma.dailyMetric.createMany({
      data: records.map(r => ({
        platform: 'shopee', shopId: 'fuxianofficial',
        date: r.date, gmv: r.gmv, netSales: r.netSales,
        adSpend: 0, orders: r.orders, paidOrders: r.orders,
        cancelledOrders: r.cancelledOrders, returnedOrders: r.returnedOrders,
        unitsSold: r.orders, impressions: r.impressions, clicks: r.clicks,
        ctr: r.impressions > 0 ? parseFloat((r.clicks / r.impressions * 100).toFixed(4)) : 0,
        roas: 0, costPerOrder: 0, averageOrderValue: r.averageOrderValue,
        conversionRate: r.conversionRate, currency: 'THB',
        createdAt: now, updatedAt: now,
      })),
    })

    return NextResponse.json({
      success: true,
      summary: {
        days: records.length,
        dateRange: `${minDate.toISOString().slice(0, 10)} ถึง ${maxDate.toISOString().slice(0, 10)}`,
        totalGMV: records.reduce((s, r) => s + r.gmv, 0),
        totalOrders: records.reduce((s, r) => s + r.orders, 0),
      },
    })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 })
  }
}
