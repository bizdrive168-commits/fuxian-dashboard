import { NextRequest, NextResponse } from 'next/server'
import { getTopCampaigns } from '@/lib/tiktok/services/dashboardService'
import { getDateRange } from '@/lib/tiktok/utils/dateRange'

export async function GET(request: NextRequest) {

  const { searchParams } = new URL(request.url)
  const rangeKey = (searchParams.get('range') || 'last_7_days') as Parameters<typeof getDateRange>[0]
  const fromParam = searchParams.get('from')
  const toParam = searchParams.get('to')
  const date = fromParam && toParam ? { from: fromParam, to: toParam } : getDateRange(rangeKey)

  const data = await getTopCampaigns(date, 100)
  return NextResponse.json({ data, date })
}
