import { loadOmsDaily, OMS_SALES_FROM } from '@/lib/targets/store'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { parseDateRangeFromRequest } from '@/lib/utils/dateRange'
import { calculateMetrics } from '@/lib/utils/calculateMetrics'

function adsGmvOf(raw: string | null): number | null {
  if (!raw) return null
  try { const v = JSON.parse(raw)?.adsGmv; return typeof v === 'number' && Number.isFinite(v) ? v : null } catch { return null }
}

export async function GET(req: NextRequest) {
  try {
    const { from, to } = parseDateRangeFromRequest(req)

    // filter ช่องทาง: platform=shopee|lazada|tiktok|facebook
    // "all" = รวมเฉพาะ 3 มาร์เก็ตเพลส (Shopee/Lazada/TikTok) — ไม่รวม Facebook
    // เพราะ Facebook ไม่มีค่าคอมมิชชั่น/ค่าธุรกรรมแพลตฟอร์ม (มีแต่ค่าแอด) คิดกำไรคนละสูตร
    const MARKETPLACES = ['shopee', 'lazada', 'tiktok']
    const platform = req.nextUrl.searchParams.get('platform')
    const pf = platform && platform !== 'all' ? { platform } : { platform: { in: MARKETPLACES } }

    const [metrics, orderStatus, lastSync] = await Promise.all([
      prisma.dailyMetric.findMany({ where: { date: { gte: from, lte: to }, ...pf }, orderBy: { date: 'asc' } }),
      prisma.order.groupBy({ by: ['orderStatus'], _count: true, where: { createTime: { gte: new Date(+from - 7 * 3600_000), lte: new Date(+to - 7 * 3600_000) }, ...pf } }),
      prisma.syncLog.findFirst({ where: { ...pf, dataType: 'daily_metrics' }, orderBy: { createdAt: 'desc' } }),
    ])

    // ยกเลิก/คืนเงินจริงในช่วงที่เลือก — daily_metrics เขียน cancelledOrders/returnedOrders เป็น 0
    // ตายตัวทุกแถว (ดู sync/push) ตัวเลขจริงอยู่ใน snapshot ของ cancel-sync ต้องมาต่อตรงนี้
    const cancelRows = await Promise.all(MARKETPLACES
      .filter(p => !platform || platform === 'all' || platform === p)
      .map(async (p) => {
        const row = await prisma.syncLog.findFirst({
          where: { platform: p, dataType: 'cancellation_snapshot' },
          orderBy: { createdAt: 'desc' },
        })
        if (!row?.syncStatus) return null
        try { return { platform: p, snap: JSON.parse(row.syncStatus) } } catch { return null }
      }))

    const fromKey = from.toISOString().slice(0, 10)
    const toKey = to.toISOString().slice(0, 10)
    // ยอดยกเลิกรายวันต่อช่อง (ตามวันที่สั่งซื้อ) — ใช้หักออกจากกำไรรายวัน · ช่องที่ไม่มี snapshot ไม่อยู่ใน cancelPlatforms
    const cancelByDay = new Map<string, number>()
    const cancelPlatforms = new Set<string>()
    const cancellations = cancelRows.filter(Boolean).reduce((acc, r: any) => {
      if (!Array.isArray(r.snap?.daily)) return acc
      cancelPlatforms.add(r.platform)
      for (const d of r.snap.daily) {
        if (d.date >= fromKey && d.date <= toKey) {
          acc.cases += d.cases ?? 0
          acc.refund += d.refund ?? 0
          const k = `${r.platform}:${String(d.date).slice(0, 10)}`
          cancelByDay.set(k, (cancelByDay.get(k) ?? 0) + (Number(d.refund) || 0))
        }
      }
      return acc
    }, { cases: 0, refund: 0 })

    // วันที่ข้อมูลล่าสุดของแต่ละช่อง — sync พังทีนึงข้อมูลค้างเป็นวัน ๆ โดยไม่มีอะไรฟ้อง
    // lastSync ด้านล่างเป็น syncLog ล่าสุด "ของช่องไหนก็ได้" จึงดูสดทั้งที่บางช่องค้าง
    const freshness = await Promise.all(MARKETPLACES.filter(p => !platform || platform === 'all' || p === platform).map(async (p) => {
      const last = await prisma.dailyMetric.findFirst({ where: { platform: p }, orderBy: { date: 'desc' } })
      const dates = [...new Set(metrics.filter(m => m.platform === p).map(m => new Date(m.date).toISOString().slice(0, 10)))].sort()
      return { platform: p, lastDate: last?.date ?? null, dates, days: dates.length }
    }))

    const totals = metrics.reduce((acc, m) => ({
      gmv: acc.gmv + m.gmv,
      netSales: acc.netSales + m.netSales,
      adSpend: 0,
      orders: acc.orders + m.orders,
      paidOrders: acc.paidOrders + m.paidOrders,
      cancelledOrders: acc.cancelledOrders + m.cancelledOrders,
      returnedOrders: acc.returnedOrders + m.returnedOrders,
      unitsSold: acc.unitsSold + m.unitsSold,
      impressions: acc.impressions + m.impressions,
      clicks: acc.clicks + m.clicks,
    }), { gmv: 0, netSales: 0, adSpend: 0, orders: 0, paidOrders: 0, cancelledOrders: 0, returnedOrders: 0, unitsSold: 0, impressions: 0, clicks: 0 })

    // ── adSpend ──────────────────────────────────────────────────────────────
    // ทุกช่องเก็บ adSpend รายวันใน dailyMetric ตรง ๆ แล้ว (แม่นระดับวัน)
    //
    // เคยมี fallback: ถ้า Shopee ไม่มี adSpend รายวัน ให้กระจาย "ค่าแอดสะสมทั้งหมด"
    // จากตาราง campaigns ตามสัดส่วน GMV — ซึ่งอันตรายมาก เพราะเวลาหน้าโฆษณาดึงไม่ได้
    // สักวัน มันจะเอายอดสะสมทั้งชีวิตมาหารลงในช่วงที่ดูอยู่ ทำให้ค่าแอดพุ่งเป็น 76%
    // ของยอดขายเท่ากันเป๊ะทุกวัน (เจอจริง 9 ส.ค. 2026) — ตัดออก ค่าแอดขาดก็ให้เห็นว่าขาด
    const metricAdSpend = metrics.reduce((s, m) => s + (m.adSpend ?? 0), 0)
    totals.adSpend = parseFloat(metricAdSpend.toFixed(2))

    // ── ตัวเลขที่เคยเป็นค่าปลอม แทนด้วยของจริง ─────────────────────────────────
    // cancelledOrders: เดิม 0 ตายตัว → ใช้จำนวนเคสยกเลิก/คืนเงินจริงในช่วง
    // netSales: เดิมเป็นสำเนา GMV เป๊ะ ๆ → ใช้ GMV หักเงินคืนจริง (ยอดที่เหลือจริง)
    totals.cancelledOrders = cancellations.cases
    totals.netSales = parseFloat((totals.gmv - cancellations.refund).toFixed(2))

    const kpis = {
      ...calculateMetrics(totals),
      refundAmount: parseFloat(cancellations.refund.toFixed(2)),
      // unitsSold ถูกเขียนเท่ากับ orders ตอน sync (ไม่มีข้อมูลจำนวนชิ้นจริงในระบบ)
      // ปล่อยให้ unitsPerOrder = 1.00 คือหลอกคนอ่าน — บอกไปเลยว่ายังไม่มีข้อมูล
      unitsPerOrder: null as number | null,
    }

    // per-day adSpend: ใช้ค่าที่ collector ดึงมาตรง ๆ ทุกช่อง (ไม่มีการเฉลี่ย/เดาแล้ว)
    const dailyData = metrics.map(m => {
      const dayAdSpend = parseFloat((m.adSpend ?? 0).toFixed(2))
      const dayKey = m.date instanceof Date ? m.date.toISOString().slice(0, 10) : String(m.date).slice(0, 10)
      const pfm = (m as any).platform as string
      return {
        date: dayKey,
        // ยอดยกเลิกจริงของวันนั้น — null = ช่องนี้ยังไม่มีข้อมูลยกเลิก (กำไรจะใช้ % ประมาณการแทน)
        cancelAmount: cancelPlatforms.has(pfm) ? parseFloat((cancelByDay.get(`${pfm}:${dayKey}`) ?? 0).toFixed(2)) : null,
        // ต้องส่ง platform ออกไปด้วย ไม่งั้นแท็บ "รวม" คิดกำไรด้วยเรตค่าธรรมเนียม Shopee ทั้งก้อน
        // (feeRatesFor('all') → DEFAULT_FEE_RATES) ทั้งที่ Lazada/TikTok หักคนละ %
        platform: (m as any).platform,
        gmv: m.gmv,
        netSales: m.netSales,
        adSpend: dayAdSpend,
        orders: m.orders,
        roas: dayAdSpend > 0 ? parseFloat((m.gmv / dayAdSpend).toFixed(2)) : 0,
        impressions: m.impressions,
        clicks: m.clicks,
        // ยอดขายที่เกิดจากโฆษณา (ตามที่แพลตฟอร์มแอดนับ) — null = ยังไม่มีข้อมูลของวันนั้น
        adsGmv: adsGmvOf(m.rawDataJson),
      }
    })
    // แท็บ "รวม" นับเฉพาะมาร์เก็ตเพลส แต่ตารางยอดขาย/แอดรายช่องโชว์ Facebook ด้วย → ส่งแยกไป ไม่ปนกับ KPI
    const facebookDaily = (!platform || platform === 'all')
      ? (await prisma.dailyMetric.findMany({ where: { date: { gte: from, lte: to }, platform: 'facebook' }, orderBy: { date: 'asc' } }))
          .map(m => ({ date: m.date instanceof Date ? m.date.toISOString().slice(0, 10) : String(m.date).slice(0, 10), platform: 'facebook', gmv: m.gmv, adSpend: m.adSpend, orders: m.orders, adsGmv: adsGmvOf(m.rawDataJson) }))
      : []
    // ยอดขาย Facebook จริงมาจากระบบออเดอร์ (ตัวเดียวกับหน้า 🎯 เป้ายอดขาย) — daily_metrics ไม่มียอดเพจแล้ว
    if (facebookDaily.length) {
      const oms = await loadOmsDaily(fromKey, toKey)
      if (oms.available) for (const r of facebookDaily) {
        if (r.date < OMS_SALES_FROM) continue
        const v = oms.values.get(`facebook:${r.date}`)
        r.gmv = v?.sales ?? 0; r.orders = v?.orders ?? 0
      }
    }

    return Response.json({
      kpis,
      dailyData,
      facebookDaily,
      // No daily product/campaign history exists. Never mix their cumulative totals into this period.
      campaigns: [],
      products: [],
      period: { from: fromKey, to: toKey, timeZone: 'Asia/Bangkok' },
      coverage: { hasData: metrics.length > 0, expectedDays: Math.round((+to - +from + 1) / 86_400_000) },
      orderStatus: orderStatus.map(s => ({ status: s.orderStatus, count: s._count })),
      adsType: [],
      lastSync,
      freshness,
      cancellations,
      platform: platform ?? 'all',
    })
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 })
  }
}
