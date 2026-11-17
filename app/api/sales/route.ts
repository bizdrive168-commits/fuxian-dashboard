import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { parseDateRangeFromRequest, type DateRangeKey } from '@/lib/utils/dateRange'

export async function GET(req: NextRequest) {
  try {
    const page = parseInt(req.nextUrl.searchParams.get('page') ?? '1')
    const pageSize = 20
    const { from, to } = parseDateRangeFromRequest(req)

    const [metrics, allMetrics, orders, orderCount, allCampaigns] = await Promise.all([
      prisma.dailyMetric.findMany({ where: { date: { gte: from, lte: to } }, orderBy: { date: 'asc' } }),
      prisma.dailyMetric.findMany({}),
      prisma.order.findMany({
        where: { createTime: { gte: from, lte: to } },
        orderBy: { createTime: 'desc' },
        take: pageSize,
        skip: (page - 1) * pageSize,
        include: { orderItems: { take: 3 } },
      }),
      prisma.order.count({ where: { createTime: { gte: from, lte: to } } }),
      prisma.adsCampaign.findMany({}),
    ])

    const totals = metrics.reduce((acc, m) => ({
      gmv: acc.gmv + m.gmv,
      netSales: acc.netSales + m.netSales,
      orders: acc.orders + m.orders,
      paidOrders: acc.paidOrders + m.paidOrders,
      cancelledOrders: acc.cancelledOrders + m.cancelledOrders,
      returnedOrders: acc.returnedOrders + m.returnedOrders,
      unitsSold: acc.unitsSold + m.unitsSold,
      adSpend: 0,
    }), { gmv: 0, netSales: 0, orders: 0, paidOrders: 0, cancelledOrders: 0, returnedOrders: 0, unitsSold: 0, adSpend: 0 })

    // Distribute proportionally: filtered GMV / all-time GMV × total campaign adSpend
    const campaignAdSpend = (allCampaigns as any[]).reduce((s, c) => s + (c.adSpend ?? 0), 0)
    const allTimeGMV = (allMetrics as any[]).reduce((s, m) => s + (m.gmv ?? 0), 0) || 1
    totals.adSpend = campaignAdSpend > 0
      ? parseFloat((totals.gmv / allTimeGMV * campaignAdSpend).toFixed(2))
      : 0

    const dailyData = metrics.map(m => ({
      date: m.date instanceof Date ? m.date.toISOString().slice(5, 10) : String(m.date).slice(5, 10),
      gmv: m.gmv,
      netSales: m.netSales,
      orders: m.orders,
      cancelledOrders: m.cancelledOrders,
      returnedOrders: m.returnedOrders,
      averageOrderValue: m.averageOrderValue,
      adSpend: campaignAdSpend > 0 ? parseFloat((m.gmv / allTimeGMV * campaignAdSpend).toFixed(2)) : 0,
    }))

    return Response.json({ totals, dailyData, orders, orderCount, page, pageSize })
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 })
  }
}
