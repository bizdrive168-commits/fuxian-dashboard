import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { parseDateRangeFromRequest, type DateRangeKey } from '@/lib/utils/dateRange'

export async function GET(req: NextRequest) {
  try {
    const status = req.nextUrl.searchParams.get('status') ?? ''
    const search = req.nextUrl.searchParams.get('search') ?? ''
    const page = parseInt(req.nextUrl.searchParams.get('page') ?? '1')
    const pageSize = 20
    const { from, to } = parseDateRangeFromRequest(req)

    const where: any = { createTime: { gte: from, lte: to } }
    if (status) where.orderStatus = status
    if (search) where.orderId = { contains: search }

    const [orders, total, statusBreakdown] = await Promise.all([
      prisma.order.findMany({
        where,
        orderBy: { createTime: 'desc' },
        take: pageSize,
        skip: (page - 1) * pageSize,
        include: { orderItems: { take: 2 } },
      }),
      prisma.order.count({ where }),
      prisma.order.groupBy({
        by: ['orderStatus'],
        _count: true,
        where: { createTime: { gte: from, lte: to } },
      }),
    ])

    const regionBreakdown = await prisma.order.groupBy({
      by: ['buyerRegion'],
      _count: true,
      where: { createTime: { gte: from, lte: to } },
      orderBy: { _count: { buyerRegion: 'desc' } },
      take: 10,
    })

    return Response.json({ orders, total, page, pageSize, statusBreakdown, regionBreakdown })
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 })
  }
}
