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
      if (lines[i].includes('ลำดับ') && lines[i].includes('ชื่อสินค้า')) { hi = i; break }
    }
    if (hi < 0) return NextResponse.json({ error: 'ไม่พบ header ใน GMV Max CSV' }, { status: 400 })

    type ProdRow = { itemId: string; itemName: string; impressions: number; clicks: number; ctr: number; orders: number; unitsSold: number; gmv: number; adSpend: number; roas: number }
    const products: ProdRow[] = []

    for (const line of lines.slice(hi + 1)) {
      if (!line.trim()) continue
      const c = parseCSVLine(line)
      if (!c[0] || isNaN(parseInt(c[0]))) continue
      const itemName = (c[1] ?? '').trim()
      if (!itemName || itemName === 'Shop GMV Max') continue
      products.push({
        itemId:    (c[2] ?? `prod_${c[0]}`).trim(),
        itemName,
        impressions: Math.round(num(c[3])),
        clicks:      Math.round(num(c[4])),
        ctr:         num(c[5]),
        orders:      Math.round(num(c[6])),
        unitsSold:   Math.round(num(c[12])),
        gmv:         num(c[14]),
        adSpend:     num(c[16]),
        roas:        num(c[17]),
      })
    }

    if (products.length === 0) return NextResponse.json({ error: 'ไม่พบข้อมูลในไฟล์' }, { status: 400 })

    const itemIds = products.map(p => p.itemId)
    await prisma.product.deleteMany({
      where: { platform: 'shopee', itemId: { in: itemIds } },
    })

    const now = new Date().toISOString()
    await prisma.product.createMany({
      data: products.map(p => ({
        platform: 'shopee', shopId: 'fuxianofficial',
        itemId:    p.itemId,
        itemName:  p.itemName,
        status:    'active',
        stock:     0, price: 0,
        impressions: p.impressions, clicks: p.clicks, ctr: p.ctr,
        orders: p.orders, unitsSold: p.unitsSold,
        gmv: p.gmv, adSpend: p.adSpend, roas: p.roas,
        conversionRate: p.clicks > 0 ? parseFloat((p.orders / p.clicks * 100).toFixed(4)) : 0,
        createdAt: now, updatedAt: now,
      })),
    })

    const totalGMV     = products.reduce((s, p) => s + p.gmv, 0)
    const totalAdSpend = products.reduce((s, p) => s + p.adSpend, 0)

    return NextResponse.json({
      success: true,
      summary: { products: products.length, totalGMV, totalAdSpend },
    })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 })
  }
}
