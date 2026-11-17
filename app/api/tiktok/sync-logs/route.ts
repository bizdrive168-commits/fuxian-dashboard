import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/tiktok/db'
import { syncLogs } from '@/lib/tiktok/db/schema'
import { desc } from 'drizzle-orm'

export async function GET(request: NextRequest) {

  const data = await getDb().select().from(syncLogs).orderBy(desc(syncLogs.createdAt)).limit(100)
  return NextResponse.json({ data })
}

export async function DELETE(request: NextRequest) {

  await getDb().delete(syncLogs)
  return NextResponse.json({ success: true })
}
