import { NextRequest, NextResponse } from 'next/server'
import { readExcel, sheetRows } from '@/lib/security/excel'
import { prisma } from '@/lib/db/prisma'

export const maxDuration = 60

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    if (!file) return NextResponse.json({ error: 'ไม่พบไฟล์' }, { status: 400 })

    const wb = await readExcel(file)
    const ws = wb.getWorksheet('Transaction Report')
    if (!ws) return NextResponse.json({ error: 'ไม่พบ sheet "Transaction Report"' }, { status: 400 })

    const rows = sheetRows(ws)

    // find header row
    const hi = rows.findIndex(r => Array.isArray(r) && r[3] && String(r[3]).includes('รหัสคำสั่งซื้อ'))
    if (hi < 0) return NextResponse.json({ error: 'ไม่พบ header ใน Transaction Report' }, { status: 400 })

    // col 0=วันที่, 3=orderId, 4=รูปแบบ(เงินเข้า/เงินออก), 5=จำนวนเงิน
    const incomeRows = (rows.slice(hi + 1) as unknown[][]).filter(r => r && r[4] === 'เงินเข้า')
    if (incomeRows.length === 0) return NextResponse.json({ error: 'ไม่พบรายการเงินเข้า' }, { status: 400 })

    // group net sales by date (YYYY-MM-DD) — handle multiple date formats
    function toYMD(raw: string): string | null {
      const s = raw.trim()
      // YYYY-MM-DD or YYYY-MM-DD HH:MM:SS
      const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
      if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`
      // DD/MM/YYYY or DD-MM-YYYY
      const dmy = s.match(/^(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})/)
      if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
      return null
    }
    const byDate: Record<string, number> = {}
    for (const r of incomeRows) {
      const dateStr = toYMD(String(r[0] ?? ''))
      if (!dateStr) continue
      byDate[dateStr] = (byDate[dateStr] ?? 0) + (Number(r[5]) || 0)
    }

    const dates = Object.keys(byDate).sort()
    if (dates.length === 0) return NextResponse.json({ error: 'ไม่พบข้อมูลในไฟล์' }, { status: 400 })

    const minDate = new Date(`${dates[0]}T00:00:00.000Z`)
    const maxDate = new Date(`${dates[dates.length - 1]}T00:00:00.000Z`)

    // fetch existing DailyMetric rows in this range
    const existing: any[] = await prisma.dailyMetric.findMany({
      where: { platform: 'shopee', date: { gte: minDate, lte: maxDate } },
    })

    // delete them all
    await prisma.dailyMetric.deleteMany({
      where: { platform: 'shopee', date: { gte: minDate, lte: maxDate } },
    })

    const now = new Date().toISOString()

    if (existing.length > 0) {
      // re-insert with updated netSales
      await prisma.dailyMetric.createMany({
        data: existing.map((row: any) => {
          const ds = (row.date instanceof Date ? row.date : new Date(row.date))
            .toISOString().slice(0, 10)
          return {
            ...row,
            id: undefined,
            createdAt: row.createdAt ?? now,
            updatedAt: now,
            netSales: byDate[ds] ?? row.netSales ?? 0,
          }
        }),
      })
    } else {
      // no existing daily rows — create from income data only
      await prisma.dailyMetric.createMany({
        data: dates.map(ds => ({
          platform: 'shopee', shopId: 'fuxianofficial',
          date: new Date(`${ds}T00:00:00.000Z`),
          netSales: byDate[ds],
          gmv: 0, adSpend: 0, orders: 0, paidOrders: 0,
          cancelledOrders: 0, returnedOrders: 0, unitsSold: 0,
          impressions: 0, clicks: 0, ctr: 0, roas: 0,
          costPerOrder: 0, averageOrderValue: 0, conversionRate: 0,
          currency: 'THB', createdAt: now, updatedAt: now,
        })),
      })
    }

    // also update Order.netAmount for matching orderIds
    const orderIdAmounts: Record<string, number> = {}
    for (const r of incomeRows) {
      const oid = String(r[3] ?? '').trim()
      if (oid) orderIdAmounts[oid] = (orderIdAmounts[oid] ?? 0) + (Number(r[5]) || 0)
    }
    const existingOrders: any[] = await prisma.order.findMany({
      where: { orderId: { in: Object.keys(orderIdAmounts) } },
    })
    for (const o of existingOrders) {
      const net = orderIdAmounts[o.orderId]
      if (net != null) {
        await prisma.order.update({ where: { id: o.id }, data: { netAmount: net, updatedAt: now } })
      }
    }

    const totalNet = Object.values(byDate).reduce((s, v) => s + v, 0)

    return NextResponse.json({
      success: true,
      summary: {
        days: dates.length,
        transactions: incomeRows.length,
        ordersUpdated: existingOrders.length,
        totalNet,
        dateRange: `${dates[0]} ถึง ${dates[dates.length - 1]}`,
      },
    })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 })
  }
}
