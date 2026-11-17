import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db/prisma'

export async function GET(req: NextRequest) {
  try {
    const search = req.nextUrl.searchParams.get('search') ?? ''
    const category = req.nextUrl.searchParams.get('category') ?? ''
    const page = parseInt(req.nextUrl.searchParams.get('page') ?? '1')
    const pageSize = 20
    const sortBy = req.nextUrl.searchParams.get('sort') ?? 'gmv'

    const where: any = {}
    if (search) where.itemName = { contains: search }
    if (category) where.categoryName = category

    const [products, total, categories] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy: { [sortBy]: 'desc' },
        take: pageSize,
        skip: (page - 1) * pageSize,
      }),
      prisma.product.count({ where }),
      prisma.product.groupBy({ by: ['categoryName'], _count: true }),
    ])

    const lowStock = await prisma.product.findMany({
      where: { stock: { lte: 10 } },
      orderBy: { stock: 'asc' },
      take: 10,
    })

    return Response.json({ products, total, page, pageSize, lowStock, categories })
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 })
  }
}
