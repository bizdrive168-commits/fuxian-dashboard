import { NextRequest, NextResponse } from 'next/server'
import { readExcel, sheetRows } from '@/lib/security/excel'
import { getDb } from '@/lib/tiktok/db'
import { campaigns, products, videos, creators } from '@/lib/tiktok/db/schema'
import { and, gte, lte, inArray } from 'drizzle-orm'

export const maxDuration = 60

// ── helpers ────────────────────────────────────────────────────────────────────

function num(v: unknown): number {
  if (v == null || v === '-' || v === '') return 0
  const n = parseFloat(String(v).replace(/,/g, ''))
  return isNaN(n) ? 0 : n
}
function int(v: unknown): number { return Math.round(num(v)) }

function addDays(dateStr: string, n: number): string {
  const d = new Date(dateStr)
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

function datesInRange(from: string, to: string): string[] {
  const dates: string[] = []
  let cur = from
  while (cur <= to) { dates.push(cur); cur = addDays(cur, 1) }
  return dates
}

// ── POST: Upload TikTok Ads creative data Excel ────────────────────────────────

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    const dateFrom = (formData.get('dateFrom') as string) || '2026-06-08'
    const dateTo   = (formData.get('dateTo')   as string) || '2026-06-14'

    if (!file) return NextResponse.json({ error: 'ไม่พบไฟล์' }, { status: 400 })

    const wb = await readExcel(file)
    const ws = wb.worksheets[0]
    if (!ws) return NextResponse.json({ error: 'ไม่พบ sheet ในไฟล์' }, { status: 400 })
    const rows = sheetRows(ws)

    // headers on row 0
    const dataRows = rows.slice(1).filter(r => r[0] != null)
    if (dataRows.length === 0) {
      return NextResponse.json({ error: 'ไม่พบข้อมูลในไฟล์' }, { status: 400 })
    }

    // ── Aggregate per entity ──────────────────────────────────────────────────

    type CampAgg  = { name: string; spend: number; orders: number; gmv: number; impressions: number; clicks: number }
    type ProdAgg  = { name: string; spend: number; orders: number; gmv: number; impressions: number; clicks: number }
    type VideoAgg = { name: string; account: string; postTime: string; spend: number; orders: number; gmv: number; impressions: number; clicks: number; v2s: number; v6s: number; v25: number; v50: number; v75: number; v100: number; count: number }
    type CreatorAgg = { name: string; spend: number; orders: number; gmv: number; impressions: number; clicks: number; videoCount: number }

    const campMap:    Map<string, CampAgg>    = new Map()
    const prodMap:    Map<string, ProdAgg>    = new Map()
    const videoMap:   Map<string, VideoAgg>   = new Map()
    const creatorMap: Map<string, CreatorAgg> = new Map()

    for (const row of dataRows) {
      const campId   = String(row[1] ?? '').trim()
      const campName = String(row[0] ?? '').trim()
      const prodId   = String(row[2] ?? '').trim()
      const adType   = String(row[3] ?? '').trim()
      const vidName  = String(row[4] ?? '').trim()
      const vidId    = String(row[5] ?? '').trim()
      const account  = String(row[6] ?? '').trim()
      const postTime = String(row[7] ?? '').trim()
      const spend    = num(row[10])
      const orders   = int(row[11])
      const gmv      = num(row[13])
      const impr     = int(row[15])
      const clicks   = int(row[16])
      const v2s      = num(row[19])
      const v6s      = num(row[20])
      const v25      = num(row[21])
      const v50      = num(row[22])
      const v75      = num(row[23])
      const v100     = num(row[24])

      if (!campId) continue

      // campaigns
      if (!campMap.has(campId)) campMap.set(campId, { name: campName, spend: 0, orders: 0, gmv: 0, impressions: 0, clicks: 0 })
      const c = campMap.get(campId)!
      c.spend += spend; c.orders += orders; c.gmv += gmv; c.impressions += impr; c.clicks += clicks

      // products
      if (prodId && prodId !== 'nan' && prodId !== '') {
        if (!prodMap.has(prodId)) prodMap.set(prodId, { name: `สินค้า ${prodId.slice(-8)}`, spend: 0, orders: 0, gmv: 0, impressions: 0, clicks: 0 })
        const p = prodMap.get(prodId)!
        p.spend += spend; p.orders += orders; p.gmv += gmv; p.impressions += impr; p.clicks += clicks
      }

      // videos
      if (adType === 'วิดีโอ' && vidId && vidId !== 'N/A' && vidId !== 'nan') {
        if (!videoMap.has(vidId)) videoMap.set(vidId, { name: vidName.slice(0, 120), account, postTime, spend: 0, orders: 0, gmv: 0, impressions: 0, clicks: 0, v2s: 0, v6s: 0, v25: 0, v50: 0, v75: 0, v100: 0, count: 0 })
        const v = videoMap.get(vidId)!
        v.spend += spend; v.orders += orders; v.gmv += gmv; v.impressions += impr; v.clicks += clicks
        if (v2s > 0) { v.v2s += v2s; v.v6s += v6s; v.v25 += v25; v.v50 += v50; v.v75 += v75; v.v100 += v100; v.count++ }
      }

      // creators
      if (account && account !== '-' && account !== 'N/A' && account !== 'nan') {
        if (!creatorMap.has(account)) creatorMap.set(account, { name: account, spend: 0, orders: 0, gmv: 0, impressions: 0, clicks: 0, videoCount: 0 })
        const cr = creatorMap.get(account)!
        cr.spend += spend; cr.orders += orders; cr.gmv += gmv; cr.impressions += impr; cr.clicks += clicks
        if (adType === 'วิดีโอ') cr.videoCount++
      }
    }

    // ── Write to DB ──────────────────────────────────────────────────────────

    const db = getDb()
    const now = new Date().toISOString()
    const dates = datesInRange(dateFrom, dateTo)
    const nDays = dates.length || 1

    // Delete ONLY the records matching this file's campaign/product/video/creator IDs
    // within the date range — preserves data from other uploads untouched
    const campIds  = [...campMap.keys()].filter(id => { const c = campMap.get(id)!; return c.gmv > 0 || c.spend > 0 })
    const prodIds  = [...prodMap.keys()]
    const vidIds   = [...videoMap.keys()]
    const creatIds = [...creatorMap.keys()]

    if (campIds.length > 0) {
      await db.delete(campaigns).where(and(
        inArray(campaigns.campaignId, campIds),
        gte(campaigns.date, dateFrom),
        lte(campaigns.date, dateTo),
      ))
    }
    if (prodIds.length > 0) {
      await db.delete(products).where(and(
        inArray(products.productId, prodIds),
        gte(products.date, dateFrom),
        lte(products.date, dateTo),
      ))
    }
    if (vidIds.length > 0) {
      await db.delete(videos).where(and(
        inArray(videos.videoId, vidIds),
        gte(videos.date, dateFrom),
        lte(videos.date, dateTo),
      ))
    }
    if (creatIds.length > 0) {
      await db.delete(creators).where(and(
        inArray(creators.creatorId, creatIds),
        gte(creators.date, dateFrom),
        lte(creators.date, dateTo),
      ))
    }

    // insert campaigns — spread across days for trend chart
    for (const [campId, c] of campMap) {
      if (c.gmv === 0 && c.spend === 0) continue
      for (const date of dates) {
        await db.insert(campaigns).values({
          platform: 'tiktok',
          campaignId: campId,
          campaignName: c.name,
          campaignStatus: 'active',
          date,
          adSpend:        parseFloat((c.spend      / nDays).toFixed(2)),
          gmv:            parseFloat((c.gmv        / nDays).toFixed(2)),
          orders:         Math.round(c.orders      / nDays),
          impressions:    Math.round(c.impressions / nDays),
          clicks:         Math.round(c.clicks      / nDays),
          ctr:            c.impressions > 0 ? parseFloat(((c.clicks / c.impressions) * 100).toFixed(4)) : 0,
          roas:           c.spend > 0 ? parseFloat((c.gmv / c.spend).toFixed(4)) : 0,
          costPerOrder:   c.orders > 0 ? parseFloat((c.spend / c.orders).toFixed(2)) : 0,
          conversionRate: c.clicks > 0 ? parseFloat(((c.orders / c.clicks) * 100).toFixed(4)) : 0,
          currency: 'THB',
          createdAt: now,
          updatedAt: now,
        })
      }
    }

    // insert products — top 30 by GMV, one aggregate record at dateFrom
    const topProds = [...prodMap.entries()].sort((a, b) => b[1].gmv - a[1].gmv).slice(0, 30)
    for (const [prodId, p] of topProds) {
      await db.insert(products).values({
        platform: 'tiktok',
        productId: prodId,
        productName: p.name,
        date: dateFrom,
        adSpend: parseFloat(p.spend.toFixed(2)),
        gmv: parseFloat(p.gmv.toFixed(2)),
        orders: p.orders,
        impressions: p.impressions,
        clicks: p.clicks,
        roas: p.spend > 0 ? parseFloat((p.gmv / p.spend).toFixed(4)) : 0,
        conversionRate: p.clicks > 0 ? parseFloat(((p.orders / p.clicks) * 100).toFixed(4)) : 0,
        currency: 'THB',
        createdAt: now,
        updatedAt: now,
      })
    }

    // insert videos — top 50 by GMV
    const topVideos = [...videoMap.entries()].sort((a, b) => b[1].gmv - a[1].gmv).slice(0, 50)
    for (const [vidId, v] of topVideos) {
      const n = v.count || 1
      await db.insert(videos).values({
        platform: 'tiktok',
        videoId: vidId,
        videoName: v.name || `Video ${vidId.slice(-8)}`,
        postTime: v.postTime || null,
        date: dateFrom,
        adSpend: parseFloat(v.spend.toFixed(2)),
        gmv: parseFloat(v.gmv.toFixed(2)),
        orders: v.orders,
        impressions: v.impressions,
        clicks: v.clicks,
        ctr: v.impressions > 0 ? parseFloat(((v.clicks / v.impressions) * 100).toFixed(4)) : 0,
        roas: v.spend > 0 ? parseFloat((v.gmv / v.spend).toFixed(4)) : 0,
        viewRate2s:  parseFloat((v.v2s  / n).toFixed(4)),
        viewRate6s:  parseFloat((v.v6s  / n).toFixed(4)),
        viewRate25:  parseFloat((v.v25  / n).toFixed(4)),
        viewRate50:  parseFloat((v.v50  / n).toFixed(4)),
        viewRate75:  parseFloat((v.v75  / n).toFixed(4)),
        viewRate100: parseFloat((v.v100 / n).toFixed(4)),
        createdAt: now,
        updatedAt: now,
      })
    }

    // insert creators — top 30 by GMV
    const topCreators = [...creatorMap.entries()].sort((a, b) => b[1].gmv - a[1].gmv).slice(0, 30)
    for (const [creatorId, cr] of topCreators) {
      if (cr.gmv === 0 && cr.spend === 0) continue
      await db.insert(creators).values({
        platform: 'tiktok',
        creatorId,
        creatorName: cr.name,
        tiktokAccount: creatorId,
        date: dateFrom,
        gmv: parseFloat(cr.gmv.toFixed(2)),
        orders: cr.orders,
        impressions: cr.impressions,
        clicks: cr.clicks,
        ctr: cr.impressions > 0 ? parseFloat(((cr.clicks / cr.impressions) * 100).toFixed(4)) : 0,
        conversionRate: cr.clicks > 0 ? parseFloat(((cr.orders / cr.clicks) * 100).toFixed(4)) : 0,
        roas: cr.spend > 0 ? parseFloat((cr.gmv / cr.spend).toFixed(4)) : 0,
        numberOfVideos: cr.videoCount,
        createdAt: now,
        updatedAt: now,
      })
    }

    return NextResponse.json({
      success: true,
      summary: {
        dateRange: `${dateFrom} ถึง ${dateTo}`,
        campaigns: campMap.size,
        products:  topProds.length,
        videos:    topVideos.length,
        creators:  topCreators.length,
        totalAdSpend: parseFloat([...campMap.values()].reduce((s, c) => s + c.spend, 0).toFixed(2)),
        totalGMV:     parseFloat([...campMap.values()].reduce((s, c) => s + c.gmv,   0).toFixed(2)),
        totalOrders:  [...campMap.values()].reduce((s, c) => s + c.orders, 0),
      },
    })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

export async function DELETE() {
  const db = getDb()
  await db.delete(campaigns)
  await db.delete(products)
  await db.delete(videos)
  await db.delete(creators)
  return NextResponse.json({ success: true })
}
