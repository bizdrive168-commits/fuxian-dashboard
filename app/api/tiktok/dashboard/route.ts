import { NextRequest, NextResponse } from 'next/server'
import { getDashboardKPIs, getDailyTrend, getTopCampaigns, getTopProducts, getTopVideos, getTopCreators, getCampaignSpendBreakdown, getProductGMVBreakdown } from '@/lib/tiktok/services/dashboardService'
import { getDateRange } from '@/lib/tiktok/utils/dateRange'

export async function GET(request: NextRequest) {

  const { searchParams } = new URL(request.url)
  const rangeKey = (searchParams.get('range') || 'last_7_days') as Parameters<typeof getDateRange>[0]
  const fromParam = searchParams.get('from')
  const toParam = searchParams.get('to')
  const platform = searchParams.get('platform') || 'all'

  const date = fromParam && toParam ? { from: fromParam, to: toParam } : getDateRange(rangeKey)

  const [kpis, trend, campaigns, products, videos, creators, spendBreakdown, gmvBreakdown] = await Promise.all([
    getDashboardKPIs(date, platform),
    getDailyTrend(date, platform),
    getTopCampaigns(date, 5),
    getTopProducts(date, 5),
    getTopVideos(date, 5),
    getTopCreators(date, 5),
    getCampaignSpendBreakdown(date),
    getProductGMVBreakdown(date),
  ])

  return NextResponse.json({ kpis, trend, campaigns, products, videos, creators, spendBreakdown, gmvBreakdown, date })
}
