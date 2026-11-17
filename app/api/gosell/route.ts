import { NextRequest, NextResponse } from 'next/server'
import {
  getOverviewKPIs,
  getDailyTrend,
  getTopProducts,
  getOrderStatusBreakdown,
  getChannelList,
  getLTVBreakdown,
  hasData,
  type DateRange,
} from '@/lib/gosell/gosellService'

function parseDateRange(req: NextRequest): DateRange {
  const p = req.nextUrl.searchParams
  const range = p.get('range') ?? 'all'
  const today = new Date()
  const fmt = (d: Date) => d.toISOString().slice(0, 10)

  if (range === 'custom') {
    const from = p.get('from')
    const to = p.get('to')
    if (from && to) return { from, to }
  }

  const to = fmt(today)
  if (range === 'today') return { from: to, to }
  if (range === '7d') { const d = new Date(today); d.setDate(d.getDate() - 6); return { from: fmt(d), to } }
  if (range === '30d') { const d = new Date(today); d.setDate(d.getDate() - 29); return { from: fmt(d), to } }
  if (range === '3m') { const d = new Date(today); d.setMonth(d.getMonth() - 3); return { from: fmt(d), to } }
  if (range === '6m') { const d = new Date(today); d.setMonth(d.getMonth() - 6); return { from: fmt(d), to } }
  return null // 'all' — no filter
}

export async function GET(req: NextRequest) {
  try {
    const dataExists = await hasData()
    if (!dataExists) {
      return NextResponse.json({
        hasData: false, channels: [],
        kpis: { totalGMV: 0, totalOrders: 0, totalCustomers: 0, aov: 0, cancelRate: 0, channels: [] },
        trend: [], topProducts: [], statusBreakdown: [],
      })
    }

    const dr = parseDateRange(req)
    const [kpis, trend, topProducts, statusBreakdown, channels, ltv] = await Promise.all([
      getOverviewKPIs(dr),
      getDailyTrend(undefined, dr),
      getTopProducts(undefined, 10, dr),
      getOrderStatusBreakdown(undefined, dr),
      getChannelList(),
      getLTVBreakdown(),
    ])

    return NextResponse.json({ hasData: true, kpis, trend, topProducts, statusBreakdown, channels, ltv })
  } catch (err) {
    console.error('[api/gosell] error:', err)
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
