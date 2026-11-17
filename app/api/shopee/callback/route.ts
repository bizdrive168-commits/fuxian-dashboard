import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { exchangeToken } from '@/lib/services/shopeeApiService'

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl
  const code = searchParams.get('code')
  const shopId = searchParams.get('shop_id')

  if (!code || !shopId) {
    return NextResponse.redirect(new URL('/api-connection?error=missing_params', req.url))
  }

  const conn = await prisma.apiConnection.findFirst({ where: { userId: 1 } })
  if (!conn?.partnerId || !conn?.partnerKeyEncrypted) {
    return NextResponse.redirect(new URL('/api-connection?error=no_credentials', req.url))
  }

  try {
    const partnerId = parseInt(conn.partnerId)
    const partnerKey = Buffer.from(conn.partnerKeyEncrypted, 'base64').toString('utf8')
    const tokens = await exchangeToken(partnerId, partnerKey, code, parseInt(shopId))

    await prisma.apiConnection.update({
      where: { id: conn.id },
      data: {
        shopId,
        platform: 'shopee',
        accessTokenEncrypted: Buffer.from(tokens.access_token).toString('base64'),
        refreshTokenEncrypted: Buffer.from(tokens.refresh_token).toString('base64'),
        connectionStatus: 'connected',
      },
    })

    return NextResponse.redirect(new URL('/api-connection?success=1', req.url))
  } catch (e: any) {
    const msg = encodeURIComponent(e.message)
    return NextResponse.redirect(new URL(`/api-connection?error=${msg}`, req.url))
  }
}
