import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db/prisma'

// คืน snapshot การยกเลิก/คืนเงินล่าสุดของแต่ละ platform
export async function GET(_req: NextRequest) {
  try {
    const platforms = ['shopee', 'lazada', 'tiktok']
    const out: Record<string, any> = {}
    for (const platform of platforms) {
      const row = await prisma.syncLog.findFirst({
        where: { platform, dataType: 'cancellation_snapshot' },
        orderBy: { createdAt: 'desc' },
      })
      // snapshot JSON เก็บอยู่ในคอลัมน์ syncStatus (ดู sync/push route)
      if (row?.syncStatus) {
        try { out[platform] = { ...JSON.parse(row.syncStatus), updatedAt: row.createdAt } }
        catch { out[platform] = null }
      } else {
        out[platform] = null
      }
    }
    return Response.json(out)
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 })
  }
}
