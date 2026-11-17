import { NextRequest, NextResponse } from 'next/server'
import { validateToken } from '@/lib/tiktok/services/tiktokAdsApiService'

export async function POST(request: NextRequest) {

  const { platform, appKey, appSecret, accessToken, advertiserId } = await request.json()

  if (platform === 'mock') {
    return NextResponse.json({ success: true, message: '🎭 Mock API connected successfully' })
  }

  if (platform === 'tiktok_ads') {
    if (!accessToken || !advertiserId) {
      return NextResponse.json({
        success: false,
        message: 'กรุณากรอก Access Token และ Advertiser ID',
      }, { status: 400 })
    }

    const result = await validateToken({ advertiserId, accessToken })

    if (result.valid) {
      return NextResponse.json({
        success: true,
        message: `✅ เชื่อมต่อ TikTok Ads สำเร็จ! Advertiser: ${result.advertiserName || advertiserId}`,
      })
    } else {
      return NextResponse.json({
        success: false,
        message: result.error || 'เชื่อมต่อไม่สำเร็จ',
      }, { status: 400 })
    }
  }

  if (!appKey || !appSecret || !accessToken) {
    return NextResponse.json({
      success: false,
      message: 'กรุณากรอก App Key, App Secret และ Access Token',
    }, { status: 400 })
  }

  return NextResponse.json({
    success: false,
    message: `Platform "${platform}" ยังไม่ได้ implement API จริง — ใช้ Mock API สำหรับ Demo`,
  }, { status: 400 })
}
