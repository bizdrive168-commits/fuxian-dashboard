'use client'
// สรุปภาพรวมรายสัปดาห์ของแท็บ Facebook — คิดคนละสูตรกับมาร์เก็ตเพลส
// Facebook ไม่มีค่าคอมมิชชั่น/ค่าธุรกรรมแพลตฟอร์ม เหลือแค่ต้นทุนสินค้า (ดู lib/utils/ownCogs.ts)
//   → กำไร = ยอดขายจริง(บอท) − ต้นทุนสินค้า − ค่าแอด   และจุดคุ้มทุน = 1 ÷ 0.70 = 1.43 เท่า
// ห้ามใช้ calcProfit() ของมาร์เก็ตเพลส จะหักค่าคอมฯ ที่ไม่มีจริงจนกลายเป็นขาดทุนปลอม
//
// "ยอดขายจริง" มาจากบอทสรุปยอดในกลุ่ม Telegram — บางวันบอทไม่ได้สรุป (ไม่ได้แปลว่าขายไม่ได้)
// จึงนับเฉพาะวันที่อยู่ใน salesDays และบอกความครบไว้ข้าง ๆ เสมอ
import { useEffect, useMemo, useState } from 'react'
import { TrendingUp, TrendingDown, Minus, CalendarRange } from 'lucide-react'
import { formatCurrency, formatNumber } from '@/lib/utils/formatCurrency'
import { OWN_COGS_PCT, OWN_GIFT_PCT } from '@/lib/utils/ownCogs'

const FB = '#1877F2'
const DAY_MS = 86_400_000
// ต้นทุนสินค้า + ของแถม รวมกัน (หักเป็น % ของยอดขายทั้งคู่)
const COGS = (OWN_COGS_PCT + OWN_GIFT_PCT) / 100
const BREAK_EVEN = 1 / (1 - COGS)

interface DailyRow {
  date: string
  spend?: number
  adRevenue?: number
  sales: number
  purchases?: number
  messaging?: number
}

interface Period {
  spend: number
  adRevenue: number
  sales: number          // เฉพาะวันที่บอทสรุปยอด
  salesDays: number      // บอทสรุปกี่วัน
  days: number           // มีข้อมูลแอดกี่วัน
  purchases: number
  messaging: number
}

const baht = (v: number) => formatCurrency(v)
const num = (v: number) => formatNumber(v)
const times = (v: number) => `${v.toFixed(2)} เท่า`

/** วันที่ตามเวลาไทยแบบ YYYY-MM-DD (snapshot เก็บเป็นสตริงวันที่ไทย) */
function ymdThai(offsetDays: number): string {
  const th = new Date(Date.now() + 7 * 3600_000 + offsetDays * DAY_MS)
  return th.toISOString().slice(0, 10)
}

function thaiLabel(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })
}

function collect(daily: DailyRow[], salesDays: string[], from: string, to: string): Period {
  const rows = daily.filter(d => d.date >= from && d.date <= to)
  const withSales = rows.filter(d => salesDays.includes(d.date))
  return {
    spend: rows.reduce((s, d) => s + (d.spend ?? 0), 0),
    adRevenue: rows.reduce((s, d) => s + (d.adRevenue ?? 0), 0),
    sales: withSales.reduce((s, d) => s + (d.sales ?? 0), 0),
    salesDays: withSales.length,
    days: rows.length,
    purchases: rows.reduce((s, d) => s + (d.purchases ?? 0), 0),
    messaging: rows.reduce((s, d) => s + (d.messaging ?? 0), 0),
  }
}

const profitOf = (p: Period) => p.sales - p.sales * COGS - p.spend

function Delta({ now, before, good, disabled, unit }:
  { now: number; before: number; good: 'up' | 'down' | 'neutral'; disabled?: boolean; unit?: (v: number) => string }) {
  if (disabled) {
    return <span className="text-[11px] text-gray-400" title="ข้อมูล 2 ช่วงไม่ครบเท่ากัน เทียบไม่ได้">เทียบไม่ได้</span>
  }
  const diff = now - before
  let text: string
  let dir: number
  if (before > 0) {
    const c = (diff / before) * 100
    text = `${c > 0 ? '+' : ''}${Math.abs(c) >= 100 ? c.toFixed(0) : c.toFixed(1)}%`
    dir = c
  } else {
    if (diff === 0) return <span className="text-[11px] text-gray-400">—</span>
    text = `${diff > 0 ? '+' : '−'}${unit ? unit(Math.abs(diff)) : num(Math.abs(diff))}`
    dir = diff
  }
  const flat = Math.abs(dir) < 0.05
  const better = good === 'neutral' ? null : good === 'up' ? dir > 0 : dir < 0
  const tone = flat || better === null
    ? 'bg-gray-100 text-gray-600'
    : better ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
  const Icon = flat ? Minus : dir > 0 ? TrendingUp : TrendingDown
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${tone}`}>
      <Icon size={11} />{text}
    </span>
  )
}

/** snapshot มาจากพ่อ (page) — ก้อนนี้ ~700KB โหลดซ้ำอีกรอบไม่คุ้ม
 *  ส่ง snapshot = undefined หมายถึงยังโหลดไม่เสร็จ, null = โหลดแล้วแต่ไม่มีข้อมูล */
export function FacebookWeeklySummary({ snapshot }: { snapshot?: any }) {
  const [snap, setSnap] = useState<any>(snapshot ?? null)
  const [loading, setLoading] = useState(snapshot === undefined)

  useEffect(() => {
    // ถ้าพ่อส่งมาให้แล้วก็ใช้เลย ไม่ต้องยิงซ้ำ
    if (snapshot !== undefined) {
      setSnap(snapshot)
      setLoading(false)
      return
    }
    let alive = true
    fetch('/api/facebook')
      .then(r => r.json())
      .then(j => { if (alive) { setSnap(j.snapshot ?? null); setLoading(false) } })
      .catch(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [snapshot])

  const view = useMemo(() => {
    if (!snap?.daily) return null
    const daily: DailyRow[] = snap.daily
    const salesDays: string[] = snap.salesDays ?? []
    const windows = {
      today:     { from: ymdThai(0),   to: ymdThai(0) },
      yesterday: { from: ymdThai(-1),  to: ymdThai(-1) },
      week:      { from: ymdThai(-7),  to: ymdThai(-1) },   // เมื่อวาน = วันที่ 1 ย้อนไป 7 วัน
      prevWeek:  { from: ymdThai(-14), to: ymdThai(-8) },
    }
    return {
      windows,
      today: collect(daily, salesDays, windows.today.from, windows.today.to),
      yesterday: collect(daily, salesDays, windows.yesterday.from, windows.yesterday.to),
      week: collect(daily, salesDays, windows.week.from, windows.week.to),
      prevWeek: collect(daily, salesDays, windows.prevWeek.from, windows.prevWeek.to),
    }
  }, [snap])

  if (loading) return <div className="glass-card p-5 text-sm text-gray-500">กำลังรวมตัวเลขสรุป...</div>
  if (!view) return <div className="glass-card p-5 text-sm text-gray-500">ยังสรุปภาพรวม Facebook ไม่ได้ — รอซิงค์รอบถัดไป</div>

  const { week, prevWeek, today, yesterday, windows } = view
  // ยอดขายจริงเทียบกันได้ก็ต่อเมื่อบอทสรุปยอดครบเท่ากันทั้ง 2 ช่วง
  const salesComparable = week.salesDays > 0 && week.salesDays === prevWeek.salesDays
  // บอทไม่ได้สรุปยอดเลยในช่วงนี้ → ยอดจริง = 0 ไม่ได้แปลว่าขายไม่ได้
  // ถ้าปล่อยให้คิดกำไร (0 − ค่าแอด) จะกลายเป็นขาดทุนก้อนโตที่ไม่มีอยู่จริง
  const noBotSales = week.salesDays === 0
  const weekLabel = `${thaiLabel(windows.week.from)} – ${thaiLabel(windows.week.to)}`
  const prevLabel = `${thaiLabel(windows.prevWeek.from)} – ${thaiLabel(windows.prevWeek.to)}`

  const realRoas = (p: Period) => (p.spend > 0 ? p.sales / p.spend : 0)
  const claimRoas = (p: Period) => (p.spend > 0 ? p.adRevenue / p.spend : 0)

  const rows: Array<{
    label: string; hint?: string; pick: (p: Period) => number; fmt: (v: number) => string
    good: 'up' | 'down' | 'neutral'; strong?: boolean; salesBased?: boolean; group?: string
  }> = [
    { group: 'ยอดขาย — 2 ตัวเลขนี้คนละเรื่องกัน', label: 'ยอดขายจริง (ระบบออเดอร์ / สรุปยอด)', pick: p => p.sales, fmt: baht, good: 'up', strong: true, salesBased: true },
    { label: 'ยอดที่แอดเคลม (Facebook นับเอง)', hint: 'มักสูงกว่ายอดจริง ใช้ดูแนวโน้มเท่านั้น', pick: p => p.adRevenue, fmt: baht, good: 'up' },
    { label: 'ค่าโฆษณา', pick: p => p.spend, fmt: baht, good: 'neutral' },

    { group: 'ห่างจากขาดทุนแค่ไหน', label: 'ได้กลับมาจริง (ยอดจริง ÷ ค่าแอด)', pick: realRoas, fmt: times, good: 'up', salesBased: true },
    { label: 'จุดคุ้มทุน (ต่ำกว่านี้ = ขาดทุน)', hint: `Facebook หักต้นทุนสินค้า ${OWN_COGS_PCT}% + ของแถม ${OWN_GIFT_PCT}% ไม่มีค่าคอมฯ แพลตฟอร์ม`, pick: () => BREAK_EVEN, fmt: times, good: 'neutral' },
    { label: 'ได้กลับมาตามที่แอดเคลม', pick: claimRoas, fmt: times, good: 'up' },
    { label: 'กำไรสุทธิ', hint: `ยอดจริง − ต้นทุนสินค้า ${OWN_COGS_PCT}% − ของแถม ${OWN_GIFT_PCT}% − ค่าแอด`, pick: profitOf, fmt: baht, good: 'up', strong: true, salesBased: true },

    { group: 'ทักแชท & การซื้อ', label: 'คนทักแชท', pick: p => p.messaging, fmt: num, good: 'up' },
    { label: 'ค่าแอดต่อการทัก 1 ครั้ง', hint: 'ยิ่งน้อยยิ่งดี', pick: p => (p.messaging > 0 ? p.spend / p.messaging : 0), fmt: baht, good: 'down' },
    { label: 'ซื้อ (แอดเคลม)', pick: p => p.purchases, fmt: num, good: 'up' },
    { label: 'ค่าแอดต่อ 1 การซื้อ', pick: p => (p.purchases > 0 ? p.spend / p.purchases : 0), fmt: baht, good: 'down' },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="kicker" style={{ background: `linear-gradient(135deg, ${FB}, #3b5998)` }}>สรุปภาพรวม</span>
        <span className="text-xs text-gray-500">ตัวเลขสำหรับประชุมประจำสัปดาห์ — 7 วันนับจากเมื่อวานย้อนหลัง</span>
      </div>

      {noBotSales ? (
        <div className="rounded-xl bg-amber-50 border border-amber-300 px-4 py-3 text-xs text-amber-800">
          ⚠️ <b>ยังไม่มียอดขายจริงในช่วงนี้</b> — ไม่มียอดจากระบบออเดอร์หรือสรุปยอดในกลุ่ม Telegram เลยตลอด 14 วันที่ผ่านมา
          {' '}แถวที่คิดจากยอดจริง (รวมถึงกำไรสุทธิ) จึงขึ้นเป็น “—” แทนที่จะโชว์ 0 หรือขาดทุนที่ไม่มีอยู่จริง
          {' '}· ตัวเลขที่ยังใช้ได้คือค่าแอด/ทักแชท/ยอดที่แอดเคลม
        </div>
      ) : !salesComparable && (
        <div className="rounded-xl bg-amber-50 border border-amber-300 px-4 py-3 text-xs text-amber-800">
          ⚠️ <b>ยอดขายจริงเทียบสองช่วงไม่ได้</b> — มียอดจริง {week.salesDays}/7 วันในช่วงนี้ และ {prevWeek.salesDays}/7 วันในช่วงก่อน
          {' '}วันที่ไม่มีข้อมูลไม่ได้แปลว่าขายไม่ได้ แถวที่คิดจากยอดจริงจึงยังไม่โชว์ %เปลี่ยนแปลง
        </div>
      )}

      <div className="glass-card p-5">
        <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
          <h3 className="text-sm font-bold text-gray-800">ตัวเลขหลัก</h3>
          <span className="inline-flex items-center gap-1 text-[11px] text-gray-500">
            <CalendarRange size={11} /> 7 วันล่าสุด {weekLabel} · เทียบ {prevLabel}
          </span>
        </div>
        <p className="text-xs text-gray-500 mb-3">
          ช่อง “วันนี้” ยังเดินอยู่ ไม่ได้เอาไปรวมในตัวเลข 7 วัน · ตารางนี้ไม่ผูกกับฟิลเตอร์ด้านบน
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[640px]">
            <thead>
              <tr className="text-gray-500 border-b border-gray-200">
                <th className="text-left py-2 pr-3 font-medium">รายการ</th>
                <th className="text-right py-2 px-3 font-medium">วันนี้</th>
                <th className="text-right py-2 px-3 font-medium">เมื่อวาน</th>
                <th className="text-right py-2 px-3 font-medium">7 วันล่าสุด</th>
                <th className="text-right py-2 px-3 font-medium">7 วันก่อนหน้า</th>
                <th className="text-right py-2 pl-3 font-medium">เปลี่ยนแปลง</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.label} className="border-b border-gray-100 table-row-hover">
                  <td className="py-2 pr-3">
                    {r.group && <span className="block text-[11px] font-bold text-gray-400 pt-2 pb-1">{r.group}</span>}
                    <span className={r.strong ? 'font-bold text-gray-900' : 'text-gray-700'}>{r.label}</span>
                    {r.hint && <span className="block text-[10px] text-gray-400">{r.hint}</span>}
                  </td>
                  <td className="text-right py-2 px-3 text-gray-500">
                    {r.salesBased && today.salesDays === 0 ? '—' : r.fmt(r.pick(today))}
                  </td>
                  <td className="text-right py-2 px-3 text-gray-700">
                    {r.salesBased && yesterday.salesDays === 0 ? '—' : r.fmt(r.pick(yesterday))}
                  </td>
                  {/* globals.css ตั้ง td { font-weight:500 } แบบไม่มี layer → ตัวหนาบน td ไม่ติด ต้องห่อ span */}
                  <td className="text-right py-2 px-3">
                    <span className={r.strong ? 'font-black text-gray-900' : 'font-bold text-gray-800'}>
                      {r.salesBased && noBotSales ? <span className="text-gray-400">—</span> : r.fmt(r.pick(week))}
                    </span>
                    {r.salesBased && !noBotSales && week.salesDays < 7 && (
                      <span className="block text-[10px] text-amber-600">จาก {week.salesDays}/7 วัน</span>
                    )}
                  </td>
                  <td className="text-right py-2 px-3 text-gray-500">
                    {r.salesBased && prevWeek.salesDays === 0 ? '—' : r.fmt(r.pick(prevWeek))}
                  </td>
                  <td className="text-right py-2 pl-3">
                    <Delta
                      now={r.pick(week)}
                      before={r.pick(prevWeek)}
                      good={r.good}
                      disabled={r.salesBased && !salesComparable}
                      unit={r.fmt}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-3 rounded-xl bg-soft border border-line p-3 text-xs text-gray-600 leading-relaxed">
          {noBotSales ? (
            <>
              ยังคำนวณเพดานค่าแอดไม่ได้ เพราะไม่มียอดขายจริงมาเทียบ — 7 วันล่าสุดจ่ายค่าแอดไป{' '}
              <b className="text-gray-900">{baht(week.spend)}</b> และแอดเคลมยอดไว้{' '}
              <b className="text-gray-900">{baht(week.adRevenue)}</b>{' '}
              (ถ้ายอดเคลมใกล้เคียงของจริง เพดานที่ยังไม่ขาดทุนคือ {baht(week.adRevenue * (1 - COGS))})
            </>
          ) : (
            <>
              ยอดขายจริง 7 วันเท่านี้ ค่าโฆษณาสูงสุดที่ยัง <b className="text-gray-900">ไม่ขาดทุน</b> คือ{' '}
              <b className="text-gray-900">{baht(week.sales * (1 - COGS))}</b>
              {' · '}ตอนนี้ใช้ไป <b className="text-gray-900">{baht(week.spend)}</b>
              {week.sales * (1 - COGS) > week.spend
                ? <> — ยังเหลือช่องอีก <b className="text-green-700">{baht(week.sales * (1 - COGS) - week.spend)}</b></>
                : <> — <b className="text-red-600">เกินมาแล้ว {baht(week.spend - week.sales * (1 - COGS))}</b></>}
              {week.salesDays < 7 && <span className="block mt-1 text-amber-700">คิดจากยอดจริงที่มีแค่ {week.salesDays}/7 วัน — ของจริงน่าจะสูงกว่านี้</span>}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
