import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db/prisma'

export async function GET(req: NextRequest) {
  try {
    const status = req.nextUrl.searchParams.get('status') ?? ''
    const type = req.nextUrl.searchParams.get('type') ?? ''
    const sort = req.nextUrl.searchParams.get('sort') ?? 'adSpend'
    const search = req.nextUrl.searchParams.get('search') ?? ''

    const where: any = {}
    if (status) where.campaignStatus = status
    if (type) where.campaignType = type
    if (search) where.campaignName = { contains: search }

    const campaigns = await prisma.adsCampaign.findMany({
      where,
      orderBy: { [sort]: 'desc' },
    })

    return Response.json({ campaigns })
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 })
  }
}
