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
      if (lines[i].includes('ลำดับ') && lines[i].includes('Keywords')) { hi = i; break }
    }
    if (hi < 0) return NextResponse.json({ error: 'ไม่พบ header ใน Keywords CSV' }, { status: 400 })

    type KwRow = { campaignName: string; keyword: string; matchType: string; impressions: number; clicks: number; ctr: number; orders: number; gmv: number; adSpend: number; roas: number }
    const keywords: KwRow[] = []

    for (const line of lines.slice(hi + 1)) {
      if (!line.trim()) continue
      const c = parseCSVLine(line)
      if (!c[0] || isNaN(parseInt(c[0]))) continue
      const keyword = (c[8] ?? '').trim()
      if (!keyword || keyword === '-') continue
      const gmv     = num(c[23])
      const adSpend = num(c[25])
      const roas    = num(c[26])
      keywords.push({
        campaignName: (c[1] ?? '').trim(),
        keyword,
        matchType:   (c[9] ?? 'Broad Match').trim(),
        impressions: Math.round(num(c[12])),
        clicks:      Math.round(num(c[13])),
        ctr:         num(c[14]),
        orders:      Math.round(num(c[15])),
        gmv, adSpend, roas,
      })
    }

    if (keywords.length === 0) return NextResponse.json({ error: 'ไม่พบข้อมูลในไฟล์' }, { status: 400 })

    const kwList = keywords.map(k => k.keyword)
    await prisma.adsKeyword.deleteMany({
      where: { platform: 'shopee', keyword: { in: kwList } },
    })

    const now = new Date().toISOString()
    await prisma.adsKeyword.createMany({
      data: keywords.map(k => ({
        platform: 'shopee', shopId: 'fuxianofficial',
        campaignId: k.campaignName,
        keyword:    k.keyword,
        matchType:  k.matchType,
        impressions: k.impressions, clicks: k.clicks, ctr: k.ctr,
        orders: k.orders, gmv: k.gmv, roas: k.roas,
        rawDataJson: JSON.stringify({ adSpend: k.adSpend }),
        createdAt: now, updatedAt: now,
      })),
    })

    const totalGMV     = keywords.reduce((s, k) => s + k.gmv, 0)
    const totalAdSpend = keywords.reduce((s, k) => s + k.adSpend, 0)

    return NextResponse.json({
      success: true,
      summary: { keywords: keywords.length, totalGMV, totalAdSpend },
    })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 })
  }
}
