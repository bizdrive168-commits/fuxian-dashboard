import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/tiktok/db'
import { settings } from '@/lib/tiktok/db/schema'
import { eq } from 'drizzle-orm'
import { format } from 'date-fns'

function now() { return format(new Date(), "yyyy-MM-dd'T'HH:mm:ss") }

export async function GET(request: NextRequest) {

  const [row] = await getDb().select().from(settings).where(eq(settings.userId, 1)).limit(1)
  return NextResponse.json({ data: row || null })
}

export async function PUT(request: NextRequest) {

  const body = await request.json()
  const [existing] = await getDb().select().from(settings).where(eq(settings.userId, 1)).limit(1)

  if (existing) {
    await getDb().update(settings).set({ ...body, updatedAt: now() }).where(eq(settings.userId, 1))
  } else {
    await getDb().insert(settings).values({ userId: 1, ...body, createdAt: now(), updatedAt: now() })
  }

  return NextResponse.json({ success: true })
}
