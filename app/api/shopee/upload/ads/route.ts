import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'

export const maxDuration = 60

function num(v: unknown): number {
  if (v == null || v === '') return 0
  return parseFloat(String(v).replace(/,/g, '').replace('%', '')) || 0
}

function parseCSVLine(line: string): string[] {
  const result: string[] = []
  let cur = ''; let inQ = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') { if (inQ && line[i + 1] === '"') { cur += '"'; i++ } else inQ = !inQ }
    else if (ch === ',' && !inQ) { result.push(cur.trim()); cur = '' }
    else cur += ch
  }
  result.push(cur.trim())
  return result
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    if (!file) return NextResponse.json({ error: 'ไม่พบไฟล์' }, { status: 400 })

    const text = (await file.text()).replace(/^﻿/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
    const lines = text.split('\n').filter(l => l.trim())

    let hi = -1
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes('ลำดับ') && lines[i].includes('ชื่อโฆษณา')) { hi = i; break }
    }
    if (hi < 0) return NextResponse.json({ error: 'ไม่พบ header ใน Ads CSV' }, { status: 400 })

    const H = parseCSVLine(lines[hi])
    const col = (kw: string) => H.findIndex(h => h.includes(kw))
    const idxImp    = col('การมองเห็น')
    const idxClicks = col('จำนวนคลิก')
    const idxCTR    = col('อัตราการคลิก')
    const idxOrders = col('การสั่งซื้อ')
    const idxGMV    = col('ยอดขาย')
    const idxSpend  = col('ค่าโฆษณา')
    const idxROAS   = col('ยอดขาย/รายจ่าย')
    const idxCPO    = col('ราคาต่อการสั่งซื้อ')

    const campaigns: Array<{ name: string; status: string; type: string; impressions: number; clicks: number; ctr: number; orders: number; gmv: number; adSpend: number; roas: number; cpo: number }> = []

    for (const line of lines.slice(hi + 1)) {
      if (!line.trim()) continue
      const c = parseCSVLine(line)
      if (isNaN(parseInt(c[0]))) continue
      campaigns.push({
        name:        c[1]?.trim() || `Campaign ${c[0]}`,
        status:      c[2]?.trim().includes('ดำเนินการ') ? 'active' : c[2]?.trim() || 'active',
        type:        c[3]?.trim() || 'search_ads',
        impressions: Math.round(num(c[idxImp])),
        clicks:      Math.round(num(c[idxClicks])),
        ctr:         num(c[idxCTR]),
        orders:      Math.round(num(c[idxOrders])),
        gmv:         num(c[idxGMV]),
        adSpend:     num(c[idxSpend]),
        roas:        num(c[idxROAS]),
        cpo:         num(c[idxCPO]),
      })
    }

    if (campaigns.length === 0) return NextResponse.json({ error: 'ไม่พบข้อมูลในไฟล์' }, { status: 400 })

    const names = campaigns.map(c => c.name)
    await prisma.adsCampaign.deleteMany({
      where: { platform: 'shopee', campaignName: { in: names } },
    })

    const now = new Date().toISOString()
    await prisma.adsCampaign.createMany({
      data: campaigns.map((c, i) => ({
        platform: 'shopee', shopId: 'fuxianofficial',
        campaignId:     `shopee_${i}_${Date.now()}`,
        campaignName:   c.name,
        campaignType:   c.type,
        campaignStatus: c.status,
        adSpend: c.adSpend, gmv: c.gmv, orders: c.orders,
        impressions: c.impressions, clicks: c.clicks, ctr: c.ctr,
        roas: c.roas, costPerOrder: c.cpo, currency: 'THB',
        createdAt: now, updatedAt: now,
      })),
    })

    const totalAdSpend = campaigns.reduce((s, c) => s + c.adSpend, 0)
    const totalGMV     = campaigns.reduce((s, c) => s + c.gmv, 0)

    return NextResponse.json({
      success: true,
      summary: { campaigns: campaigns.length, totalAdSpend, totalGMV,
        roas: totalAdSpend > 0 ? parseFloat((totalGMV / totalAdSpend).toFixed(2)) : 0 },
    })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 })
  }
}
