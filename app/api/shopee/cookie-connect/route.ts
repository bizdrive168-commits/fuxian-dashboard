import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { SITE_ORIGIN } from '@/lib/site-url'

// ส่งกลับหน้าเชื่อมต่อบนชื่อเว็บหลักเสมอ (เดิมใช้ NEXTAUTH_URL ซึ่งตั้งไว้สมัยชื่อ pearl)
const BASE_URL = SITE_ORIGIN
const SHOPEE_BASE = 'https://seller.shopee.co.th'

// Bookmarklet does a form POST here (form submit bypasses CORS)
export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const cookies = formData.get('cookies')?.toString() ?? ''
    const origin = formData.get('origin')?.toString() ?? ''

    if (!cookies) {
      return NextResponse.redirect(`${BASE_URL}/api-connection?error=no_cookies`)
    }

    // Parse shop_id from cookie string or origin URL
    const shopIdFromUrl = origin.match(/shopid[=_](\d+)/i)?.[1]
      ?? origin.match(/\/shop\/(\d+)/)?.[1]
    const shopIdFromCookie = cookies.match(/SPC_SI=([^;]+)/)?.[1]

    // Call Shopee internal API to verify session and get shop info
    const verifyRes = await fetch(`${SHOPEE_BASE}/api/v2/account/shop_info/`, {
      headers: {
        Cookie: cookies,
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
        Referer: 'https://seller.shopee.co.th/portal/shop/info',
        Accept: 'application/json',
      },
    }).catch(() => null)

    let shopId = shopIdFromUrl ?? shopIdFromCookie ?? ''
    let shopName = ''

    if (verifyRes?.ok) {
      const json = await verifyRes.json().catch(() => ({}))
      shopId = shopId || String(json?.data?.shopid ?? json?.shopid ?? json?.shop_id ?? '')
      shopName = json?.data?.name ?? json?.name ?? json?.shop_name ?? ''
    }

    // If first endpoint didn't work, try wallet endpoint (known to work from monitor)
    if (!shopName) {
      const walletRes = await fetch(`${SHOPEE_BASE}/api/pas/v1/wallet/get/`, {
        headers: {
          Cookie: cookies,
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
          Referer: 'https://seller.shopee.co.th/portal/marketing/pas/index',
          Accept: 'application/json',
        },
      }).catch(() => null)

      if (walletRes?.ok) {
        const walletJson = await walletRes.json().catch(() => ({}))
        if (walletJson?.code === 0) shopName = 'Shopee Seller'
      }
    }

    const cookieBase64 = Buffer.from(cookies).toString('base64')

    const existing = await prisma.apiConnection.findFirst({ where: { userId: 1 } })
    const data = {
      userId: 1,
      platform: 'shopee_cookie',
      shopId: shopId || null,
      connectionStatus: 'connected',
      accessTokenEncrypted: cookieBase64,
      partnerKeyEncrypted: null,
      partnerId: null,
    }

    if (existing) {
      await prisma.apiConnection.update({ where: { id: existing.id }, data })
    } else {
      await prisma.apiConnection.create({ data })
    }

    const shopParam = shopName ? `&shop=${encodeURIComponent(shopName)}` : ''
    const idParam = shopId ? `&shopid=${shopId}` : ''
    return NextResponse.redirect(`${BASE_URL}/api-connection?success=1${shopParam}${idParam}`)
  } catch (e: any) {
    return NextResponse.redirect(`${BASE_URL}/api-connection?error=${encodeURIComponent(e.message)}`)
  }
}
