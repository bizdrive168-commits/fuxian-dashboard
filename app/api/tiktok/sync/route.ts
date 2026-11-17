import { NextRequest, NextResponse } from 'next/server'
import { autoSync, syncMockData } from '@/lib/tiktok/services/syncService'

export async function POST(request: NextRequest) {

  const body = await request.json().catch(() => ({}))
  const platform = body.platform || 'mock'
  const months = Math.min(parseInt(body.months || '6', 10), 6)

  const result = await autoSync(1, platform, "admin", months)
  return NextResponse.json(result)
}
