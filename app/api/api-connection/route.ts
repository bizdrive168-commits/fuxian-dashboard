import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { maskSecret } from '@/lib/utils/maskSecret'
import { shopeeApi } from '@/lib/services/shopeeApiService'

const DEFAULT_USER_ID = 1

export async function GET() {
  const conn = await prisma.apiConnection.findFirst({ where: { userId: DEFAULT_USER_ID } })
  if (!conn) return Response.json({ connection: null })

  return Response.json({
    connection: {
      ...conn,
      partnerKeyEncrypted: conn.partnerKeyEncrypted ? maskSecret(conn.partnerKeyEncrypted) : null,
      accessTokenEncrypted: conn.accessTokenEncrypted ? maskSecret(conn.accessTokenEncrypted) : null,
      refreshTokenEncrypted: conn.refreshTokenEncrypted ? maskSecret(conn.refreshTokenEncrypted) : null,
    },
  })
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const existing = await prisma.apiConnection.findFirst({ where: { userId: DEFAULT_USER_ID } })

  const data = {
    userId: DEFAULT_USER_ID,
    platform: body.platform ?? 'mock',
    partnerId: body.partnerId ? String(body.partnerId) : null,
    partnerKeyEncrypted: body.partnerKey ? Buffer.from(body.partnerKey).toString('base64') : (existing?.partnerKeyEncrypted ?? null),
    accessTokenEncrypted: body.accessToken ? Buffer.from(body.accessToken).toString('base64') : (existing?.accessTokenEncrypted ?? null),
    refreshTokenEncrypted: body.refreshToken ? Buffer.from(body.refreshToken).toString('base64') : (existing?.refreshTokenEncrypted ?? null),
    shopId: body.shopId ? String(body.shopId) : null,
    merchantId: body.merchantId ? String(body.merchantId) : null,
    apiBaseUrl: body.apiBaseUrl ?? null,
    region: body.region ?? 'TH',
    connectionStatus: body.platform === 'mock' ? 'connected' : 'not_connected',
  }

  const conn = existing
    ? await prisma.apiConnection.update({ where: { id: existing.id }, data })
    : await prisma.apiConnection.create({ data })

  return Response.json({ success: true, connection: { ...conn, partnerKeyEncrypted: null, accessTokenEncrypted: null } })
}

export async function PUT(req: NextRequest) {
  const body = await req.json()
  const conn = await prisma.apiConnection.findFirst({ where: { userId: DEFAULT_USER_ID } })
  if (!conn) return Response.json({ error: 'No connection found' }, { status: 404 })

  if (body.action === 'test') {
    if (conn.platform === 'mock') {
      await prisma.apiConnection.update({ where: { id: conn.id }, data: { connectionStatus: 'connected' } })
      return Response.json({ success: true, message: 'Mock API connected successfully' })
    }
    try {
      const info = await shopeeApi.getShopInfo(conn)
      await prisma.apiConnection.update({ where: { id: conn.id }, data: { connectionStatus: 'connected' } })
      return Response.json({ success: true, message: `เชื่อมต่อสำเร็จ: ${info.shop_name}` })
    } catch (e: any) {
      await prisma.apiConnection.update({ where: { id: conn.id }, data: { connectionStatus: 'failed' } })
      return Response.json({ success: false, message: e.message })
    }
  }

  if (body.action === 'disconnect') {
    await prisma.apiConnection.update({ where: { id: conn.id }, data: { connectionStatus: 'not_connected', accessTokenEncrypted: null, refreshTokenEncrypted: null } })
    return Response.json({ success: true })
  }

  return Response.json({ error: 'Unknown action' }, { status: 400 })
}
