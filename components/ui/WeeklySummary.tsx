'use client'
// สรุปภาพรวมสำหรับประชุมประจำสัปดาห์
// "7 วัน" นับเมื่อวานเป็นวันที่ 1 ย้อนไป 7 วัน — วันนี้ยังไม่จบวัน เอามาเทียบแล้ว %เปลี่ยนแปลงเพี้ยน
// จึงแยกโชว์ยอดวันนี้/เมื่อวานเป็นคอลัมน์ต่างหาก ไม่เอาไปรวมในช่วงที่ใช้เทียบ
import { Fragment, useEffect, useState } from 'react'
import { TrendingUp, TrendingDown, Minus, CalendarRange } from 'lucide-react'
import { formatCurrency, formatNumber } from '@/lib/utils/formatCurrency'

interface Totals {
  gmv: number
  adSpend: number
  orders: number
  days: number
  netProfit: number
  netProfitMargin: number
  aov: number
  costPerOrder: number
  mer: number
  adSpendCeiling: number
  breakEvenMer: number
}

type WindowKey = 'today' | 'yesterday' | 'todayLastMonth' | 'yesterdayLastMonth' | 'week' | 'prevWeek'

interface SummaryData {
  windows: Record<WindowKey, { from: string; to: string }>
  total: Record<WindowKey, Totals>
  channels: Array<{ platform: string } & Record<WindowKey, Totals>>
  lossDays: Record<WindowKey, { loss: number; total: number }>
  refunds: Record<WindowKey, { cases: number; amount: number }>
}

const CHANNEL_NAME: Record<string, string> = { shopee: 'Shopee', lazada: 'Lazada', tiktok: 'TikTok' }
const CHANNEL_COLOR: Record<string, string> = { shopee: '#EE4D2D', lazada: '#0F146E', tiktok: '#111827' }

type Dir = 'up' | 'down' | 'neutral'

const baht = (v: number) => formatCurrency(v)
const num = (v: number) => formatNumber(v)
const times = (v: number) => `${v.toFixed(2)} เท่า`
const pct = (v: number) => `${v.toFixed(1)}%`

/** วันที่แบบ "30 ก.ค." — ใส่ T00:00 กัน timezone ดึงวันถอยหลังไป 1 วัน */
function thaiDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })
}

function changePct(now: number, before: number): number | null {
  if (!Number.isFinite(now) || !Number.isFinite(before)) return null
  if (before <= 0) return null   // ฐานเป็น 0 หรือติดลบ → %เปลี่ยนแปลงพลิกเครื่องหมาย ใช้ส่วนต่างแทน
  return ((now - before) / before) * 100
}

/** เกณฑ์ "ขยับพอที่จะคุยกัน" — ต่ำกว่านี้ปล่อยเป็นสีเทา ไม่ระบายเขียว/แดง
 *  ไม่งั้นทั้งตารางจะมีสีเต็มไปหมดจนแยกไม่ออกว่าเรื่องไหนต้องคุยจริง */
const SIGNIFICANT_PCT = 5      // %
const SIGNIFICANT_POINT = 2    // จุด

/** เปลี่ยนแปลงเทียบช่วงก่อน
 *  - metric ที่เป็น % อยู่แล้ว เทียบเป็น "จุด" (18.4% → 20.5% คือ +2.1 จุด ไม่ใช่ +11.4%)
 *  - ถ้าช่วงก่อนเป็น 0 หรือติดลบ (อาทิตย์ก่อนขาดทุน) เปอร์เซ็นต์จะพลิกเครื่องหมาย → โชว์ส่วนต่างเป็นบาทแทน
 */
function Delta({ now, before, good, mode = 'pct', unit }:
  { now: number; before: number; good: Dir; mode?: 'pct' | 'point'; unit?: (v: number) => string }) {
  const diff = now - before
  let text: string | null = null
  let dir = 0

  if (mode === 'point') {
    if (!Number.isFinite(diff)) return <span className="text-[11px] text-gray-400">—</span>
    text = `${diff > 0 ? '+' : ''}${diff.toFixed(1)} จุด`
    dir = diff
  } else {
    const c = changePct(now, before)
    if (c === null) {
      if (before === 0 && now === 0) return <span className="text-[11px] text-gray-400">—</span>
      // ไม่มีฐานให้หาร — บอกเป็นส่วนต่างจริงแทนเปอร์เซ็นต์มั่ว
      text = `${diff > 0 ? '+' : ''}${unit ? unit(Math.abs(diff)) : formatNumber(Math.abs(diff))}`
      if (diff < 0) text = `−${unit ? unit(Math.abs(diff)) : formatNumber(Math.abs(diff))}`
      dir = diff
    } else {
      text = `${c > 0 ? '+' : ''}${Math.abs(c) >= 100 ? c.toFixed(0) : c.toFixed(1)}%`
      dir = c
    }
  }

  const threshold = mode === 'point' ? SIGNIFICANT_POINT : SIGNIFICANT_PCT
  const minor = Math.abs(dir) < threshold
  const better = good === 'neutral' ? null : good === 'up' ? dir > 0 : dir < 0
  const tone = minor || better === null
    ? 'bg-gray-100 text-gray-600'
    : better ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
  const Icon = Math.abs(dir) < 0.05 ? Minus : dir > 0 ? TrendingUp : TrendingDown
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${tone}`}>
      <Icon size={11} />{text}
    </span>
  )
}

/** คำสั่งงบต่อช่องทาง — ตัดสินจาก "ยังจ่ายค่าแอดได้อีกเท่าไหร่ก่อนกำไรเป็นศูนย์" */
function budgetAction(w: Totals, p: Totals) {
  if (w.days < 7) return { label: 'ข้อมูลไม่ครบ', why: `มีข้อมูลแค่ ${w.days}/7 วัน ยังตัดสินไม่ได้`, tone: 'bg-gray-100 text-gray-600' }
  if (w.adSpend === 0) return { label: 'ยังไม่ได้ยิงแอด', why: 'ไม่มีค่าโฆษณาในช่วงนี้', tone: 'bg-gray-100 text-gray-600' }

  const headroom = w.adSpendCeiling / w.adSpend      // >1 = ยังมีที่ให้จ่าย
  const smallBase = w.orders < 30
  const profitDown = p.netProfit > 0 && w.netProfit < p.netProfit

  if (headroom < 1) return { label: 'ลดงบ', why: `ค่าแอดเกินเพดานแล้ว ${baht(w.adSpend - w.adSpendCeiling)}`, tone: 'bg-red-100 text-red-700' }
  if (headroom < 1.2) return { label: 'ลดงบ', why: 'เฉียดจุดคุ้มทุน ยอดตกอีกนิดก็ขาดทุน', tone: 'bg-red-100 text-red-700' }
  if (headroom < 1.6) return {
    label: profitDown ? 'คงงบ ดูอีกอาทิตย์' : 'คงงบไว้',
    why: profitDown ? 'ยังปลอดภัย แต่กำไรกำลังหด' : 'ระยะห่างจากคุ้มทุนกำลังพอดี',
    tone: 'bg-amber-100 text-amber-700',
  }
  return {
    label: 'เพิ่มงบได้',
    why: smallBase
      ? `ยังเหลือช่อง ${baht(w.adSpendCeiling - w.adSpend)} แต่ฐานเล็ก (${w.orders} ออเดอร์) ค่อย ๆ เพิ่ม`
      : `ยังจ่ายได้อีก ${baht(w.adSpendCeiling - w.adSpend)} ก่อนถึงจุดคุ้มทุน`,
    tone: 'bg-green-100 text-green-700',
  }
}

interface Row {
  label: string
  hint?: string
  pick: (t: Totals) => number
  fmt: (v: number) => string
  good: Dir
  strong?: boolean
  /** แถวที่คิดจากค่าแอด — ค่าแอดของวันนี้เข้าระบบช้ากว่ายอดขาย ห้ามโชว์เลขมั่ว */
  needsAdSpend?: boolean
  /** ตัวเลขที่เป็น % อยู่แล้ว ต้องเทียบเป็น "จุด" ไม่ใช่ % ของ % */
  point?: boolean
  group?: string
}

/** ค่า "วันเดียวกันเดือนก่อน" + badge เทียบกับวันนี้/เมื่อวาน
 *  วันนั้นไม่มีข้อมูลในระบบ (เพิ่งเริ่มเก็บทีหลัง) = "—" ไม่ใช่ 0 — 0 จะอ่านเป็น "ขายไม่ได้เลย" ผิด ๆ
 *  ฝั่งวันนี้/เมื่อวานยังไม่ถูกซิงค์เข้ามา (days = 0) ก็ยังเทียบไม่ได้ — ไม่งั้น badge ขึ้น −100% ทั้งตาราง */
function LastMonthCell({ row, current, lastMonth, hideDelta = false }:
  { row: Row; current: Totals; lastMonth: Totals; hideDelta?: boolean }) {
  if (lastMonth.days === 0) {
    return <span className="text-gray-300" title="ยังไม่มีข้อมูลวันนั้นในระบบ">—</span>
  }
  return (
    <>
      <span className="text-gray-500">{row.fmt(row.pick(lastMonth))}</span>
      {!hideDelta && current.days > 0 && (
        <span className="block mt-0.5">
          <Delta
            now={row.pick(current)}
            before={row.pick(lastMonth)}
            good={row.good}
            mode={row.point ? 'point' : 'pct'}
            unit={row.fmt}
          />
        </span>
      )}
    </>
  )
}

const ROWS: Row[] = [
  { group: 'เงินเข้ากระเป๋าจริง', label: 'ยอดขายมาร์เก็ตเพลส', pick: t => t.gmv, fmt: baht, good: 'up', strong: true },
  { label: 'กำไรสุทธิ', hint: 'หักค่าธรรมเนียม ต้นทุน และค่าแอดแล้ว', pick: t => t.netProfit, fmt: baht, good: 'up', strong: true, needsAdSpend: true },
  { label: 'กำไรคิดเป็น % ของยอดขาย', pick: t => t.netProfitMargin, fmt: pct, good: 'up', needsAdSpend: true, point: true },

  { group: 'ห่างจากขาดทุนแค่ไหน', label: 'ค่าแอด 1 บาท ได้ยอดกลับมา', pick: t => t.mer, fmt: times, good: 'up', needsAdSpend: true },
  { label: 'จุดคุ้มทุน (ต่ำกว่านี้ = ขาดทุน)', pick: t => t.breakEvenMer, fmt: times, good: 'neutral' },
  // ไม้บรรทัดเดียวที่ใช้ได้ทุกช่อง — ไม่ต้องจำว่า Shopee 2.34 / Lazada 2.56 / TikTok 2.18
  { label: 'ห่างจากจุดคุ้มทุน', hint: 'ต่ำกว่า 1.00 เท่า = ขาดทุน', pick: t => (t.breakEvenMer > 0 ? t.mer / t.breakEvenMer : 0), fmt: times, good: 'up', strong: true, needsAdSpend: true },
  { label: 'ค่าโฆษณาคิดเป็น % ของยอดขาย', hint: 'เกินเพดานเมื่อไหร่ = ขาดทุน', pick: t => (t.gmv > 0 ? (t.adSpend / t.gmv) * 100 : 0), fmt: pct, good: 'down', needsAdSpend: true, point: true },

  { group: 'ค่าโฆษณา & ออเดอร์', label: 'ค่าโฆษณา', pick: t => t.adSpend, fmt: baht, good: 'neutral', needsAdSpend: true },
  { label: 'ค่าโฆษณาต่อ 1 ออเดอร์', hint: 'ยิ่งน้อยยิ่งดี', pick: t => t.costPerOrder, fmt: baht, good: 'down', needsAdSpend: true },
  { label: 'จำนวนออเดอร์', pick: t => t.orders, fmt: num, good: 'up' },
  { label: 'ยอดเฉลี่ยต่อออเดอร์', pick: t => t.aov, fmt: baht, good: 'up' },
  { label: 'กำไรสุทธิต่อ 1 ออเดอร์', pick: t => (t.orders > 0 ? t.netProfit / t.orders : 0), fmt: baht, good: 'up', needsAdSpend: true },
]

export function WeeklySummary({ platform }: { platform: string }) {
  const [data, setData] = useState<SummaryData | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setFailed(false)
    fetch(`/api/summary?platform=${platform}`)
      .then(r => r.json())
      .then(json => {
        if (!alive) return
        if (json?.error || !json?.total) { setFailed(true); setData(null) }
        else setData(json)
      })
      .catch(() => { if (alive) setFailed(true) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [platform])

  if (loading) {
    return (
      <div className="glass-card p-5 text-sm text-gray-500">กำลังรวมตัวเลขสรุป...</div>
    )
  }
  if (failed || !data) {
    return (
      <div className="glass-card p-5 text-sm text-gray-500">ยังสรุปภาพรวมไม่ได้ — ลองรีเฟรชอีกครั้ง</div>
    )
  }

  const { total, channels, windows, lossDays, refunds } = data
  // เทียบกันได้ก็ต่อเมื่อทั้ง 2 ช่วงมีจำนวนวันเท่ากัน — ช่องที่ซิงค์ค้างจะทำให้ทุกแถวตกพร้อมกัน
  // ทั้งที่ร้านไม่ได้แย่จริง ต้องบอกก่อนที่ที่ประชุมจะอ่านผิด
  const incomplete = channels.filter(c => c.week.days !== 7 || c.prevWeek.days !== 7)
  // ช่องที่มียอดขายทั้งอาทิตย์แต่ค่าแอดเป็น 0 = ค่าแอดยังไม่เข้า กำไรจะสูงเกินจริง
  const adMissingWeek = channels.filter(c => c.week.gmv > 0 && c.week.adSpend === 0)
  const week = total.week
  const prev = total.prevWeek
  const profitChange = changePct(week.netProfit, prev.netProfit)
  // ค่าแอดของวันนี้เข้าระบบช้ากว่ายอดขาย (TikTok/Lazada รายงานย้อนหลัง)
  // ถ้าช่องไหนมียอดขายแล้วแต่ค่าแอดยังเป็น 0 = ยังไม่ครบ อย่าโชว์กำไร/ROAS ของวันนี้
  const adPendingToday = channels
    .filter(c => c.today.gmv > 0 && c.today.adSpend === 0)
    .map(c => CHANNEL_NAME[c.platform] ?? c.platform)
  // ช่องที่เพิ่งเริ่มเก็บข้อมูล (Lazada/TikTok เริ่มกลางเดือน ก.ค.) — วันเดือนก่อนบางวันไม่มีในระบบ
  // ตัวเลขรวมของคอลัมน์เดือนก่อนจะต่ำกว่าจริง ต้องบอกไม่งั้นอ่านเป็น "เดือนนี้โตแรง" ผิด ๆ
  const lastMonthMissing = channels
    .filter(c => c.week.gmv > 0 && (c.todayLastMonth.days === 0 || c.yesterdayLastMonth.days === 0))
    .map(c => CHANNEL_NAME[c.platform] ?? c.platform)
  const weekLabel = `${thaiDate(windows.week.from)} – ${thaiDate(windows.week.to)}`
  const prevLabel = `${thaiDate(windows.prevWeek.from)} – ${thaiDate(windows.prevWeek.to)}`
  const showChannels = channels.length > 1

  const headline = [
    { label: 'ยอดขาย 7 วัน', value: baht(week.gmv), now: week.gmv, before: prev.gmv, good: 'up' as Dir },
    { label: 'กำไรสุทธิ 7 วัน', value: baht(week.netProfit), now: week.netProfit, before: prev.netProfit, good: 'up' as Dir },
    { label: 'ค่าโฆษณา 7 วัน', value: baht(week.adSpend), now: week.adSpend, before: prev.adSpend, good: 'neutral' as Dir },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="kicker">สรุปภาพรวม</span>
        <span className="text-xs text-gray-500">{weekLabel} · เวลาไทย · รายงานนี้ไม่เปลี่ยนตามฟิลเตอร์ด้านบน</span>
      </div>

      {(incomplete.length > 0 || adMissingWeek.length > 0) && (
        <div className="rounded-xl bg-amber-50 border border-amber-300 px-4 py-3 text-xs text-amber-800 space-y-1">
          {incomplete.length > 0 && (
            <div>
              ⚠️ <b>เทียบสองช่วงยังไม่ตรงกัน</b> —{' '}
              {incomplete.map(c =>
                `${CHANNEL_NAME[c.platform] ?? c.platform} มีข้อมูล ${c.week.days}/7 วัน (ช่วงก่อน ${c.prevWeek.days}/7)`
              ).join(' · ')}
              {' '}ตัวเลขของช่องนั้นจะต่ำกว่าความจริง ไม่ได้แปลว่าขายแย่ลง
            </div>
          )}
          {adMissingWeek.length > 0 && (
            <div>
              ⚠️ <b>ค่าโฆษณายังไม่เข้าระบบ</b> — {adMissingWeek.map(c => CHANNEL_NAME[c.platform] ?? c.platform).join(' / ')}
              {' '}มียอดขายแต่ค่าแอดเป็น 0 กำไรที่โชว์จะสูงกว่าความจริง
            </div>
          )}
        </div>
      )}

      {/* 3 ตัวเลขที่ต้องตอบให้ได้ก่อนใคร */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {headline.map(h => (
          <div key={h.label} className="glass-card p-4">
            <div className="text-[11px] text-gray-500 mb-1">{h.label}</div>
            <div className="flex items-end justify-between gap-2">
              <span className="text-xl font-black text-gray-900">{h.value}</span>
              <Delta now={h.now} before={h.before} good={h.good} />
            </div>
            <div className="text-[11px] text-gray-400 mt-1">เทียบ {prevLabel}</div>
          </div>
        ))}
      </div>

      {/* ตารางหลัก */}
      <div className="glass-card p-5">
        <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
          <h3 className="text-sm font-bold text-gray-800">ตัวเลขหลัก</h3>
          <span className="inline-flex items-center gap-1 text-[11px] text-gray-500">
            <CalendarRange size={11} /> 7 วันล่าสุด {weekLabel} · เทียบ {prevLabel}
          </span>
        </div>
        <p className="text-xs text-gray-500 mb-3">
          ช่อง “วันนี้” ยังเดินอยู่ ไม่ได้เอาไปรวมในตัวเลข 7 วัน เพื่อให้เทียบกันได้ตรง ๆ
          {' '}· “เดือนก่อน” คือวันเดียวกันของเดือนที่แล้ว (เต็มวัน — วันนี้ที่ยังไม่จบวันเทียบแล้วจะดูต่ำไว้ก่อน)
          {adPendingToday.length > 0 && (
            <span className="block text-amber-700 mt-0.5">
              ค่าโฆษณาวันนี้ของ {adPendingToday.join(' / ')} ยังไม่เข้าระบบ — แถวที่คิดจากค่าแอดจึงยังไม่โชว์ของวันนี้
            </span>
          )}
          {lastMonthMissing.length > 0 && (
            <span className="block text-amber-700 mt-0.5">
              {lastMonthMissing.join(' / ')} ยังไม่มีข้อมูลของวันนั้นในเดือนก่อน (เพิ่งเริ่มเก็บ) — ตัวเลข “เดือนก่อน” จะต่ำกว่าจริง
            </span>
          )}
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[920px]">
            <thead>
              <tr className="text-gray-500 border-b border-gray-200">
                <th className="text-left py-2 pr-3 font-medium">รายการ</th>
                <th className="text-right py-2 px-3 font-medium">
                  วันนี้<span className="block text-[10px] font-normal">{thaiDate(windows.today.from)}</span>
                </th>
                <th className="text-right py-2 px-3 font-medium">
                  เดือนก่อน<span className="block text-[10px] font-normal">{thaiDate(windows.todayLastMonth.from)}</span>
                </th>
                <th className="text-right py-2 px-3 font-medium">
                  เมื่อวาน<span className="block text-[10px] font-normal">{thaiDate(windows.yesterday.from)}</span>
                </th>
                <th className="text-right py-2 px-3 font-medium">
                  เดือนก่อน<span className="block text-[10px] font-normal">{thaiDate(windows.yesterdayLastMonth.from)}</span>
                </th>
                <th className="text-right py-2 px-3 font-medium">7 วันล่าสุด</th>
                <th className="text-right py-2 px-3 font-medium">7 วันก่อนหน้า</th>
                <th className="text-right py-2 pl-3 font-medium">เปลี่ยนแปลง</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map(r => (
                <Fragment key={r.label}>
                {r.group && (
                  <tr>
                    <td colSpan={8} className="pt-3 pb-1">
                      <span className="text-[11px] font-bold text-gray-400 tracking-wide">{r.group}</span>
                    </td>
                  </tr>
                )}
                <tr className="border-b border-gray-100 table-row-hover">
                  <td className="py-2 pr-3">
                    <span className={r.strong ? 'font-bold text-gray-900' : 'text-gray-700'}>{r.label}</span>
                    {r.hint && <span className="block text-[10px] text-gray-400">{r.hint}</span>}
                  </td>
                  <td className="text-right py-2 px-3 text-gray-500">
                    {r.needsAdSpend && adPendingToday.length > 0
                      ? <span className="text-gray-300" title="ค่าโฆษณาของวันนี้ยังเข้าระบบไม่ครบ">รอค่าแอด</span>
                      : r.fmt(r.pick(total.today))}
                  </td>
                  <td className="text-right py-2 px-3">
                    <LastMonthCell
                      row={r}
                      current={total.today}
                      lastMonth={total.todayLastMonth}
                      hideDelta={!!r.needsAdSpend && adPendingToday.length > 0}
                    />
                  </td>
                  <td className="text-right py-2 px-3 text-gray-700">{r.fmt(r.pick(total.yesterday))}</td>
                  <td className="text-right py-2 px-3">
                    <LastMonthCell row={r} current={total.yesterday} lastMonth={total.yesterdayLastMonth} />
                  </td>
                  {/* globals.css ตั้ง td { font-weight:500 } แบบไม่มี layer → ตัวหนาบน td ไม่ติด ต้องห่อ span */}
                  <td className="text-right py-2 px-3">
                    <span className={r.strong ? 'font-black text-gray-900' : 'font-bold text-gray-800'}>
                      {r.fmt(r.pick(total.week))}
                    </span>
                  </td>
                  <td className="text-right py-2 px-3 text-gray-500">{r.fmt(r.pick(total.prevWeek))}</td>
                  <td className="text-right py-2 pl-3">
                    <Delta
                      now={r.pick(total.week)}
                      before={r.pick(total.prevWeek)}
                      good={r.good}
                      mode={r.point ? 'point' : 'pct'}
                      unit={r.fmt}
                    />
                  </td>
                </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>

        {/* เงินคืน/ยกเลิก — เพิ่งมีข้อมูลจริงครั้งแรก (เดิม KPI นี้เป็น 0 ตายตัว)
            ยังไม่ได้หักจากกำไรด้านบน เพราะแพลตฟอร์มคืนค่าคอมฯ ให้บางส่วนตอนยกเลิก */}
        {(refunds?.week?.amount ?? 0) > 0 && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs">
            <span className="text-amber-800">
              เงินคืน/ยกเลิกใน 7 วันนี้ <b>{baht(refunds.week.amount)}</b> ({num(refunds.week.cases)} เคส)
              <span className="block text-[10px] text-amber-700 mt-0.5">
                ยังไม่ได้หักออกจากกำไรด้านบน — กำไรจริงจะน้อยกว่าที่โชว์
                {total.week.gmv > 0 && ` (คิดเป็น ${((refunds.week.amount / total.week.gmv) * 100).toFixed(1)}% ของยอดขาย)`}
              </span>
            </span>
            <Delta now={refunds.week.amount} before={refunds.prevWeek?.amount ?? 0} good="down" unit={baht} />
          </div>
        )}

        {/* วันที่ขาดทุน — รวมทุกช่องของวันนั้นแล้วค่อยตัดสิน */}
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-soft border border-line px-3 py-2 text-xs">
          <span className="text-gray-600">วันที่ขาดทุนใน 7 วันล่าสุด</span>
          <span className="flex items-center gap-2">
            <b className={lossDays.week.loss > 0 ? 'text-red-600' : 'text-green-700'}>
              {lossDays.week.loss} / {lossDays.week.total} วัน
            </b>
            <Delta now={lossDays.week.loss} before={lossDays.prevWeek.loss} good="down" unit={v => `${v} วัน`} />
          </span>
        </div>

        {/* เพดานค่าแอด — เจ้าของขอไม่ขาดทุน ต้องเห็นเส้นนี้ทุกครั้ง */}
        <div className="mt-2 rounded-xl bg-soft border border-line p-3 text-xs text-gray-600 leading-relaxed">
          ยอดขาย 7 วันเท่านี้ ค่าโฆษณาสูงสุดที่ยัง <b className="text-gray-900">ไม่ขาดทุน</b> คือ{' '}
          <b className="text-gray-900">{baht(week.adSpendCeiling)}</b> (เฉลี่ย {baht(week.adSpendCeiling / 7)}/วัน)
          {' · '}ตอนนี้ใช้ไป <b className="text-gray-900">{baht(week.adSpend)}</b>
          {week.adSpendCeiling > week.adSpend
            ? <> — ยังเหลือช่องอีก <b className="text-green-700">{baht(week.adSpendCeiling - week.adSpend)}</b></>
            : <> — <b className="text-red-600">เกินมาแล้ว {baht(week.adSpend - week.adSpendCeiling)}</b></>}
        </div>
      </div>

      {/* แยกช่องทาง — เห็นเฉพาะตอนดูรวม */}
      {showChannels && (
        <div className="glass-card p-5">
          <h3 className="text-sm font-bold text-gray-800 mb-1">แยกตามช่องทาง (7 วันล่าสุด)</h3>
          <p className="text-xs text-gray-500 mb-3">
            ตัวเลขในวงเล็บคือเทียบกับ 7 วันก่อนหน้า · “คุ้มทุนที่” คือค่าแอด 1 บาทต้องได้ยอดกลับมากี่บาทถึงจะเสมอตัว
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[860px]">
              <thead>
                <tr className="text-gray-500 border-b border-gray-200">
                  <th className="text-left py-2 pr-3 font-medium">ช่องทาง</th>
                  <th className="text-right py-2 px-3 font-medium">ยอดขาย</th>
                  <th className="text-right py-2 px-3 font-medium">ค่าโฆษณา</th>
                  <th className="text-right py-2 px-3 font-medium">ออเดอร์</th>
                  <th className="text-right py-2 px-3 font-medium">ได้กลับมา<span className="block text-[10px] font-normal">/ คุ้มทุนที่</span></th>
                  <th className="text-right py-2 px-3 font-medium">เพดานค่าแอด<span className="block text-[10px] font-normal">/ ใช้ไปแล้ว</span></th>
                  <th className="text-right py-2 px-3 font-medium">กำไรสุทธิ</th>
                  <th className="text-left py-2 pl-3 font-medium">ควรทำอะไร</th>
                </tr>
              </thead>
              <tbody>
                {[...channels]
                  .sort((a, b) => b.week.netProfit - a.week.netProfit)
                  .map(c => {
                    const w = c.week
                    const p = c.prevWeek
                    const safe = w.adSpend === 0 || w.mer >= w.breakEvenMer
                    return (
                      <tr key={c.platform} className="border-b border-gray-100 table-row-hover">
                        <td className="py-2 pr-3">
                          <span className="inline-flex items-center gap-1.5 font-bold text-gray-800">
                            <span className="w-2 h-2 rounded-full" style={{ background: CHANNEL_COLOR[c.platform] }} />
                            {CHANNEL_NAME[c.platform] ?? c.platform}
                          </span>
                        </td>
                        <td className="text-right py-2 px-3">
                          <span className="font-bold text-gray-900">{baht(w.gmv)}</span>
                          <span className="block"><Delta now={w.gmv} before={p.gmv} good="up" /></span>
                        </td>
                        <td className="text-right py-2 px-3">
                          <span className="text-gray-700">{baht(w.adSpend)}</span>
                          <span className="block"><Delta now={w.adSpend} before={p.adSpend} good="neutral" /></span>
                        </td>
                        <td className="text-right py-2 px-3 text-gray-700">{num(w.orders)}</td>
                        <td className="text-right py-2 px-3">
                          <span className={`font-bold ${safe ? 'text-gray-900' : 'text-red-600'}`}>
                            {w.adSpend > 0 ? times(w.mer) : '—'}
                          </span>
                          <span className="block text-[10px] text-gray-400">คุ้มทุน {times(w.breakEvenMer)}</span>
                        </td>
                        <td className="text-right py-2 px-3">
                          <span className="text-gray-700">{baht(w.adSpendCeiling)}</span>
                          <span className="block text-[10px] text-gray-400">
                            {w.adSpendCeiling > 0 ? `ใช้ไป ${Math.round((w.adSpend / w.adSpendCeiling) * 100)}%` : '—'}
                          </span>
                        </td>
                        <td className="text-right py-2 px-3">
                          <span className={`font-black ${w.netProfit >= 0 ? 'text-gray-900' : 'text-red-600'}`}>
                            {baht(w.netProfit)}
                          </span>
                          <span className="block"><Delta now={w.netProfit} before={p.netProfit} good="up" unit={baht} /></span>
                        </td>
                        <td className="py-2 pl-3">
                          {(() => {
                            const a = budgetAction(w, p)
                            return (
                              <>
                                <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${a.tone}`}>{a.label}</span>
                                <span className="block text-[10px] text-gray-500 mt-0.5 max-w-[190px]">{a.why}</span>
                              </>
                            )
                          })()}
                        </td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* สรุปเป็นประโยคเดียว — เอาไว้อ่านออกเสียงในที่ประชุม */}
      <div className="glass-card p-4 text-xs text-gray-600 leading-relaxed">
        7 วันล่าสุด ({weekLabel}) ขายได้ <b className="text-gray-900">{baht(week.gmv)}</b> จ่ายค่าแอด{' '}
        <b className="text-gray-900">{baht(week.adSpend)}</b> เหลือกำไรสุทธิ{' '}
        <b className={week.netProfit >= 0 ? 'text-green-700' : 'text-red-600'}>{baht(week.netProfit)}</b>
        {profitChange !== null && (
          <> — {profitChange >= 0 ? 'มากกว่า' : 'น้อยกว่า'}อาทิตย์ก่อน{' '}
            <b className={profitChange >= 0 ? 'text-green-700' : 'text-red-600'}>
              {Math.abs(profitChange).toFixed(1)}%
            </b>
          </>
        )}
        {channels.some(c => c.week.days < 7) && (
          <span className="block mt-1 text-amber-700">
            ⚠️ ข้อมูลไม่ครบ 7 วัน:{' '}
            {channels.filter(c => c.week.days < 7)
              .map(c => `${CHANNEL_NAME[c.platform] ?? c.platform} ${c.week.days}/7 วัน`)
              .join(' · ')}
            {' '}— ช่องนั้นซิงค์ไม่ครบ ตัวเลขจะต่ำกว่าความจริง
          </span>
        )}
      </div>
    </div>
  )
}
