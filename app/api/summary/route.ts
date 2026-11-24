// สรุปภาพรวมสำหรับประชุมรายสัปดาห์ — 6 ช่วงในคำขอเดียว
// "7 วัน" นับเมื่อวานเป็นวันที่ 1 ย้อนไป 7 วัน (ไม่เอาวันนี้มาปน เพราะวันนี้ยังไม่จบวัน
// เอามาเทียบแล้วเปอร์เซ็นต์เปลี่ยนแปลงเพี้ยนหมด) ส่วนยอดวันนี้/เมื่อวานแยกโชว์ต่างหาก
// เพิ่มวันเดียวกันของเดือนก่อน (13 ส.ค. เทียบ 13 ก.ค.) ไว้ดูเทียบเดือนต่อเดือน
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { calcProfit, feeRatesFor, grossMarginRate } from '@/lib/utils/profitCalc'

const MARKETPLACES = ['shopee', 'lazada', 'tiktok']
const DAY_MS = 86_400_000

/** เที่ยงคืน "วันนี้" ตามเวลาไทย ปักหมุดเป็น UTC ให้ตรงกับที่ collector เก็บ (new Date('2026-08-06')) */
function thaiTodayUtc(): Date {
  const th = new Date(Date.now() + 7 * 3600_000)
  return new Date(Date.UTC(th.getUTCFullYear(), th.getUTCMonth(), th.getUTCDate()))
}

/** วันเดียวกันของเดือนก่อน — วันที่เกินท้ายเดือนให้หดลงมา (31 ก.ค. → 30 มิ.ย., 31 มี.ค. → 28 ก.พ.) */
function monthAgo(d: Date): Date {
  const lastDayPrevMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0)).getUTCDate()
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, Math.min(d.getUTCDate(), lastDayPrevMonth)))
}

interface Bucket {
  gmv: number
  adSpend: number
  orders: number
  days: number
  /** ยอดยกเลิก/คืนเงินจริงของช่วง (ตามวันที่สั่งซื้อ) — null = ช่องนี้ยังไม่มีข้อมูลยกเลิก ใช้ % ประมาณการแทน */
  refund: number | null
}

const emptyBucket = (): Bucket => ({ gmv: 0, adSpend: 0, orders: 0, days: 0, refund: null })

/** ต้องได้ค่าเท่ากับที่แดชบอร์ดคิด: กำไร = ยอดขาย − ค่าธรรมเนียม − ต้นทุน − ค่าแอด */
function summarise(b: Bucket, platform: string) {
  const rates = feeRatesFor(platform)
  const p = calcProfit(b.gmv, b.adSpend, rates, b.refund ?? undefined)
  const margin = grossMarginRate(rates)
  return {
    gmv: b.gmv,
    adSpend: b.adSpend,
    orders: b.orders,
    days: b.days,
    netProfit: p.netProfit,
    netProfitMargin: p.netProfitMargin,
    aov: b.orders > 0 ? b.gmv / b.orders : 0,
    costPerOrder: b.orders > 0 ? b.adSpend / b.orders : 0,
    mer: b.adSpend > 0 ? b.gmv / b.adSpend : 0,
    // ค่าแอดสูงสุดที่ยังไม่ขาดทุน ถ้ายอดขายเท่าเดิม
    adSpendCeiling: b.gmv * margin,
    breakEvenMer: margin > 0 ? 1 / margin : 0,
  }
}
export type SummaryTotals = ReturnType<typeof summarise>

export async function GET(req: NextRequest) {
  try {
    const platform = req.nextUrl.searchParams.get('platform')
    const platforms = platform && platform !== 'all' && MARKETPLACES.includes(platform)
      ? [platform]
      : MARKETPLACES

    const today = thaiTodayUtc()
    const at = (n: number) => new Date(today.getTime() + n * DAY_MS)
    const endOf = (d: Date) => new Date(d.getTime() + DAY_MS - 1)

    const windows = {
      today:     { from: at(0),   to: endOf(at(0)) },
      yesterday: { from: at(-1),  to: endOf(at(-1)) },
      // วันเดียวกันของเดือนก่อน — ไว้เทียบวันนี้/เมื่อวานแบบเดือนต่อเดือน
      todayLastMonth:     { from: monthAgo(at(0)),  to: endOf(monthAgo(at(0))) },
      yesterdayLastMonth: { from: monthAgo(at(-1)), to: endOf(monthAgo(at(-1))) },
      week:      { from: at(-7),  to: endOf(at(-1)) },   // เมื่อวาน = วันที่ 1 ย้อนไป 7 วัน
      prevWeek:  { from: at(-14), to: endOf(at(-8)) },
    }

    // ดึงรวดเดียวตั้งแต่วันที่เก่าสุดที่ต้องใช้ (เมื่อวานของเดือนก่อน ~1 เดือน) แล้วมาแบ่งช่วงเอง
    // — ยิง DB ทีละช่วงไม่คุ้ม แถวรายวัน 3 ช่อง × ~32 วันเป็นหลักร้อยแถวเท่านั้น
    const earliest = new Date(Math.min(
      windows.prevWeek.from.getTime(),
      windows.yesterdayLastMonth.from.getTime(),
    ))
    const rows = await prisma.dailyMetric.findMany({
      where: { date: { gte: earliest, lte: windows.today.to }, platform: { in: platforms } },
      orderBy: { date: 'asc' },
    })

    // เงินคืน/ยกเลิกจริงต่อช่วง — อยู่คนละที่กับ dailyMetric (snapshot ของ cancel-sync)
    // หักออกจากกำไรแล้ว (24 พ.ย. 69 เจ้าของให้ใช้ยอดหลังหักยกเลิก): ออเดอร์ที่ยกเลิกไม่นับเป็นยอดขาย
    // ค่าธรรมเนียมคิดตามฐานของแต่ละช่อง (FeeRates.feeBase) · ช่องที่ไม่มี snapshot ยังใช้ % ประมาณการ
    const snaps = await Promise.all(platforms.map(async (p) => {
      const row = await prisma.syncLog.findFirst({
        where: { platform: p, dataType: 'cancellation_snapshot' },
        orderBy: { createdAt: 'desc' },
      })
      if (!row?.syncStatus) return null
      try { return JSON.parse(row.syncStatus) } catch { return null }
    }))
    const cancelByDay = new Map<string, number>()
    const cancelPlatforms = new Set<string>()
    platforms.forEach((p, i) => {
      if (!Array.isArray(snaps[i]?.daily)) return
      cancelPlatforms.add(p)
      for (const d of snaps[i].daily) {
        const k = `${p}:${String(d.date).slice(0, 10)}`
        cancelByDay.set(k, (cancelByDay.get(k) ?? 0) + (Number(d.refund) || 0))
      }
    })
    const dayRefund = (platform: string, date: unknown): number | undefined =>
      cancelPlatforms.has(platform) ? (cancelByDay.get(`${platform}:${new Date(date as any).toISOString().slice(0, 10)}`) ?? 0) : undefined

    const keys = ['today', 'yesterday', 'todayLastMonth', 'yesterdayLastMonth', 'week', 'prevWeek'] as const
    const buckets: Record<string, Record<string, Bucket>> = {}
    for (const p of platforms) {
      buckets[p] = {}
      for (const k of keys) buckets[p][k] = emptyBucket()
    }

    for (const r of rows as any[]) {
      const t = new Date(r.date).getTime()
      const b = buckets[r.platform]
      if (!b) continue
      for (const k of keys) {
        const w = windows[k]
        if (t >= w.from.getTime() && t <= w.to.getTime()) {
          b[k].gmv += r.gmv ?? 0
          b[k].adSpend += r.adSpend ?? 0
          b[k].orders += r.orders ?? 0
          b[k].days += 1
          const rf = dayRefund(r.platform, r.date)
          if (rf !== undefined) b[k].refund = (b[k].refund ?? 0) + rf
        }
      }
    }

    const channels = platforms.map(p => ({
      platform: p,
      ...Object.fromEntries(keys.map(k => [k, summarise(buckets[p][k], p)])),
    })) as Array<{ platform: string } & Record<typeof keys[number], SummaryTotals>>

    // วันที่ขาดทุน — ต้องรวมทุกช่องของวันนั้นก่อนค่อยตัดสิน
    // (ถ้านับแยกช่อง วันที่ Lazada ติดลบนิดเดียวจะถูกนับทั้งที่ทั้งวันรวมแล้วกำไร)
    const profitByDate = new Map<string, number>()
    for (const r of rows as any[]) {
      const day = new Date(r.date).toISOString().slice(0, 10)
      const p = calcProfit(r.gmv ?? 0, r.adSpend ?? 0, feeRatesFor(r.platform), dayRefund(r.platform, r.date))
      profitByDate.set(day, (profitByDate.get(day) ?? 0) + p.netProfit)
    }
    const lossDays = Object.fromEntries(keys.map(k => {
      const w = windows[k]
      const days = [...profitByDate.entries()].filter(([d]) => {
        const t = new Date(`${d}T00:00:00.000Z`).getTime()
        return t >= w.from.getTime() && t <= w.to.getTime()
      })
      return [k, { loss: days.filter(([, v]) => v < 0).length, total: days.length }]
    }))

    // รวมทุกช่อง: บวกกำไรที่คิดแยกรายช่องแล้ว (ค่าธรรมเนียมแต่ละช่องไม่เท่ากัน บวก GMV ก่อนคิดไม่ได้)
    const total = Object.fromEntries(keys.map(k => {
      const parts = channels.map(c => c[k])
      const gmv = parts.reduce((s, x) => s + x.gmv, 0)
      const adSpend = parts.reduce((s, x) => s + x.adSpend, 0)
      const orders = parts.reduce((s, x) => s + x.orders, 0)
      const netProfit = parts.reduce((s, x) => s + x.netProfit, 0)
      const adSpendCeiling = parts.reduce((s, x) => s + x.adSpendCeiling, 0)
      return [k, {
        gmv, adSpend, orders, netProfit,
        days: Math.max(...parts.map(x => x.days), 0),
        netProfitMargin: gmv > 0 ? (netProfit / gmv) * 100 : 0,
        aov: orders > 0 ? gmv / orders : 0,
        costPerOrder: orders > 0 ? adSpend / orders : 0,
        mer: adSpend > 0 ? gmv / adSpend : 0,
        adSpendCeiling,
        breakEvenMer: adSpendCeiling > 0 ? gmv / adSpendCeiling : 0,
      }]
    })) as Record<typeof keys[number], SummaryTotals>

    const iso = (d: Date) => d.toISOString().slice(0, 10)

    const refunds = Object.fromEntries(keys.map(k => {
      const fromKey = iso(windows[k].from)
      const toKey = iso(windows[k].to)
      let cases = 0, amount = 0
      for (const snap of snaps) {
        for (const d of (snap?.daily ?? [])) {
          if (d.date >= fromKey && d.date <= toKey) {
            cases += d.cases ?? 0
            amount += d.refund ?? 0
          }
        }
      }
      return [k, { cases, amount: parseFloat(amount.toFixed(2)) }]
    }))

    return Response.json({
      windows: Object.fromEntries(keys.map(k => [k, { from: iso(windows[k].from), to: iso(windows[k].to) }])),
      total,
      channels,
      lossDays,
      refunds,
      platform: platform ?? 'all',
    })
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 })
  }
}
