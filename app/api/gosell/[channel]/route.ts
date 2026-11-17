import { NextRequest, NextResponse } from 'next/server'
import {
  getChannelKPIs,
  getDailyTrend,
  getTopProducts,
  getOrderStatusBreakdown,
  getChannelLTVBreakdown,
  type DateRange,
} from '@/lib/gosell/gosellService'

function parseDateRange(req: NextRequest): DateRange {
  const p = req.nextUrl.searchParams
  const range = p.get('range') ?? 'all'
  const today = new Date()
  const fmt = (d: Date) => d.toISOString().slice(0, 10)

  if (range === 'custom') {
    const from = p.get('from'); const to = p.get('to')
    if (from && to) return { from, to }
  }

  const to = fmt(today)
  if (range === 'today') return { from: to, to }
  if (range === '7d') { const d = new Date(today); d.setDate(d.getDate() - 6); return { from: fmt(d), to } }
  if (range === '30d') { const d = new Date(today); d.setDate(d.getDate() - 29); return { from: fmt(d), to } }
  if (range === '3m') { const d = new Date(today); d.setMonth(d.getMonth() - 3); return { from: fmt(d), to } }
  if (range === '6m') { const d = new Date(today); d.setMonth(d.getMonth() - 6); return { from: fmt(d), to } }
  return null
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ channel: string }> }
) {
  try {
    const { channel } = await params
    const decoded = decodeURIComponent(channel)
    const dr = parseDateRange(req)

    const [kpis, trend, topProducts, statusBreakdown, ltv] = await Promise.all([
      getChannelKPIs(decoded, dr),
      getDailyTrend(decoded, dr),
      getTopProducts(decoded, 10, dr),
      getOrderStatusBreakdown(decoded, dr),
      getChannelLTVBreakdown(decoded),
    ])

    return NextResponse.json({ channel: decoded, kpis, trend, topProducts, statusBreakdown, ltv })
  } catch (err) {
    console.error('[api/gosell/channel] error:', err)
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
