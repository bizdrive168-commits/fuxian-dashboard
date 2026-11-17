import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/tiktok/db'
import { apiConnections } from '@/lib/tiktok/db/schema'
import { eq, and } from 'drizzle-orm'
import { encryptValue, maskSecret } from '@/lib/tiktok/utils/maskSecret'
import { format } from 'date-fns'

function now() { return format(new Date(), "yyyy-MM-dd'T'HH:mm:ss") }

export async function GET(request: NextRequest) {

  const rows = await getDb().select().from(apiConnections).where(eq(apiConnections.userId, 1))

  const safe = rows.map(r => ({
    ...r,
    appSecretEncrypted: maskSecret(r.appSecretEncrypted),
    accessTokenEncrypted: maskSecret(r.accessTokenEncrypted),
    refreshTokenEncrypted: maskSecret(r.refreshTokenEncrypted),
  }))

  return NextResponse.json({ data: safe })
}

export async function POST(request: NextRequest) {

  const body = await request.json()
  const { platform, appKey, appSecret, accessToken, refreshToken, shopId, advertiserId, businessId, apiBaseUrl, tokenExpiredAt } = body

  if (!platform) return NextResponse.json({ error: 'Platform is required' }, { status: 400 })

  const existing = await getDb().select().from(apiConnections)
    .where(and(eq(apiConnections.userId, 1), eq(apiConnections.platform, platform)))
    .limit(1)

  const resolvedAdvertiserId = advertiserId || null
  const data = {
    userId: 1,
    platform,
    appKey: platform === 'tiktok_ads' ? (resolvedAdvertiserId || appKey || null) : (appKey || null),
    appSecretEncrypted: appSecret ? encryptValue(appSecret) : null,
    accessTokenEncrypted: accessToken ? encryptValue(accessToken) : null,
    refreshTokenEncrypted: refreshToken ? encryptValue(refreshToken) : null,
    shopId: shopId || null,
    advertiserId: resolvedAdvertiserId,
    businessId: businessId || null,
    apiBaseUrl: apiBaseUrl || null,
    connectionStatus: (platform === 'mock' || (platform === 'tiktok_ads' && accessToken)) ? 'connected' : 'not_connected',
    tokenExpiredAt: tokenExpiredAt || null,
    updatedAt: now(),
  }

  if (existing.length > 0) {
    await getDb().update(apiConnections).set(data).where(eq(apiConnections.id, existing[0].id))
  } else {
    await getDb().insert(apiConnections).values({ ...data, createdAt: now() })
  }

  return NextResponse.json({ success: true })
}

export async function DELETE(request: NextRequest) {

  const { searchParams } = new URL(request.url)
  const platform = searchParams.get('platform')
  if (!platform) return NextResponse.json({ error: 'Platform required' }, { status: 400 })

  await getDb().delete(apiConnections)
    .where(and(eq(apiConnections.userId, 1), eq(apiConnections.platform, platform)))

  return NextResponse.json({ success: true })
}
