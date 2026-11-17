import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { buildOAuthUrl } from '@/lib/services/shopeeApiService'

export async function GET(req: NextRequest) {
  const conn = await prisma.apiConnection.findFirst({ where: { userId: 1 } })
  if (!conn?.partnerId || !conn?.partnerKeyEncrypted) {
    return Response.json({ error: 'กรอก Partner ID และ Partner Key ก่อน แล้วกด Save' }, { status: 400 })
  }

  const partnerId = parseInt(conn.partnerId)
  const partnerKey = Buffer.from(conn.partnerKeyEncrypted, 'base64').toString('utf8')
  const baseUrl = process.env.NEXTAUTH_URL ?? req.nextUrl.origin
  const redirectUrl = `${baseUrl}/api/shopee/callback`

  const oauthUrl = buildOAuthUrl(partnerId, partnerKey, redirectUrl)
  return NextResponse.redirect(oauthUrl)
}
