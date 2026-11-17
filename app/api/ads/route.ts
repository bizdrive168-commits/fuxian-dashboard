import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { parseDateRangeFromRequest } from '@/lib/utils/dateRange'

export async function GET(req: NextRequest) {
  try {
    const { from, to } = parseDateRangeFromRequest(req)

    const [campaigns, keywords, metrics, allMetrics] = await Promise.all([
      prisma.adsCampaign.findMany({ orderBy: { adSpend: 'desc' } }),
      prisma.adsKeyword.findMany({ orderBy: { gmv: 'desc' }, take: 100 }),
      prisma.dailyMetric.findMany({ where: { date: { gte: from, lte: to } }, orderBy: { date: 'asc' } }),
      prisma.dailyMetric.findMany({}), // all-time for proportional adSpend
    ])

    // Proportional scaling: period GMV / all-time GMV
    const allCampaignAdSpend    = (campaigns as any[]).reduce((s, c) => s + (c.adSpend ?? 0), 0)
    const allCampaignGMV        = (campaigns as any[]).reduce((s, c) => s + (c.gmv ?? 0), 0)
    const allCampaignOrders     = (campaigns as any[]).reduce((s, c) => s + (c.orders ?? 0), 0)
    const allCampaignImpressions= (campaigns as any[]).reduce((s, c) => s + (c.impressions ?? 0), 0)
    const allCampaignClicks     = (campaigns as any[]).reduce((s, c) => s + (c.clicks ?? 0), 0)
    const allTimeGMV = (allMetrics as any[]).reduce((s, m) => s + (m.gmv ?? 0), 0) || 1
    const periodGMV  = (metrics as any[]).reduce((s, m) => s + (m.gmv ?? 0), 0)
    const ratio = allTimeGMV > 0 ? periodGMV / allTimeGMV : 1

    const periodAdSpend = allCampaignAdSpend > 0
      ? parseFloat((ratio * allCampaignAdSpend).toFixed(2))
      : 0

    // Ads-attributed totals from campaign data scaled to period
    const totals = {
      adSpend: periodAdSpend,
      gmv: parseFloat((allCampaignGMV * ratio).toFixed(2)),
      orders: Math.round(allCampaignOrders * ratio),
      impressions: Math.round(allCampaignImpressions * ratio),
      clicks: Math.round(allCampaignClicks * ratio),
    }

    // per-day: adSpend and adsGMV both proportional to day's share of period GMV
    const dailyData = (metrics as any[]).map(m => {
      const dayGMV = m.gmv ?? 0
      const dayShare = periodGMV > 0 ? dayGMV / periodGMV : 0
      const adSpend = parseFloat((periodAdSpend * dayShare).toFixed(2))
      const adsGmv  = parseFloat((totals.gmv * dayShare).toFixed(2))
      return {
        date: (m.date instanceof Date ? m.date.toISOString() : String(m.date)).slice(5, 10),
        adSpend,
        gmv: adsGmv,
        roas: adSpend > 0 ? parseFloat((adsGmv / adSpend).toFixed(2)) : 0,
        ctr: m.ctr ?? 0,
        clicks: m.clicks ?? 0,
        impressions: m.impressions ?? 0,
      }
    })

    // typeBreakdown scaled proportionally to period
    const typeBreakdown = (campaigns as any[]).reduce((acc, c) => {
      const key = c.campaignType || 'cpc'
      if (!acc[key]) acc[key] = { type: key, spend: 0, gmv: 0, orders: 0 }
      acc[key].spend += (c.adSpend ?? 0) * ratio
      acc[key].gmv += (c.gmv ?? 0) * ratio
      acc[key].orders += (c.orders ?? 0) * ratio
      return acc
    }, {} as Record<string, { type: string; spend: number; gmv: number; orders: number }>)

    return Response.json({ campaigns, keywords, totals, dailyData, typeBreakdown: Object.values(typeBreakdown) })
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 })
  }
}
