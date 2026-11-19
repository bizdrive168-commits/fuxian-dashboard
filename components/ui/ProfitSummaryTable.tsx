'use client'
/**
 * ProfitSummaryTable — ตารางกระทบยอดกำไรประจำสัปดาห์ (สำหรับประชุมทุกอาทิตย์)
 *
 * มุมเจ้าของร้าน: ไล่จากยอดขาย → หักค่าธรรมเนียม → หักต้นทุน → หักค่าแอด → กำไรสุทธิ
 * ทุกบรรทัดบวก/ลบกันได้ตรงตามที่ตาเห็น และเทียบ "7 วันก่อนหน้า" ทุกบรรทัด
 *
 * ช่วงเวลาไม่ผูกกับฟิลเตอร์วันที่ด้านบนหน้าจอ — ประชุมทุกอาทิตย์ต้องได้ตัวเลขชุดเดิม
 * "7 วัน" = นับเมื่อวานเป็นวันที่ 1 ย้อนไป 7 วัน (ไม่เอาวันนี้ที่ยังไม่จบวันมาปน)
 * ใช้ /api/summary ที่แบ่งช่วงให้แล้ว — ไม่ต้องคำนวณวันที่ฝั่ง client (นาฬิกาคนละตัวกับ server)
 */
import { useEffect, useMemo, useState } from 'react'
import {
  TrendingUp, TrendingDown, Minus, CalendarRange,
  ChevronDown, ChevronRight, Lightbulb, AlertTriangle,
} from 'lucide-react'
import { formatCurrency, formatNumber } from '@/lib/utils/formatCurrency'
import { calcProfit, feeRatesFor, feeLabelsFor, feeNoteFor } from '@/lib/utils/profitCalc'

/* ─────────── ข้อมูลจาก /api/summary ─────────── */
interface ApiTotals {
  gmv: number; adSpend: number; orders: number; days: number
  netProfit: number; netProfitMargin: number; aov: number
  costPerOrder: number; mer: number; adSpendCeiling: number; breakEvenMer: number
}
type WindowKey = 'today' | 'yesterday' | 'week' | 'prevWeek'
interface ApiSummary {
  windows: Record<WindowKey, { from: string; to: string }>
  total: Record<WindowKey, ApiTotals>
  channels: Array<{ platform: string } & Record<WindowKey, ApiTotals>>
}

const CHANNEL_NAME: Record<string, string> = { shopee: 'Shopee', lazada: 'Lazada', tiktok: 'TikTok' }
const CHANNEL_COLOR: Record<string, string> = { shopee: '#EE4D2D', lazada: '#0F146E', tiktok: '#111827' }

/* ─────────── บรรทัดกำไรที่กระทบยอดได้ ─────────── */
interface Line {
  gmv: number
  commission: number; service: number; transaction: number; affiliate: number
  fees: number; cogs: number
  grossBeforeAds: number     // = เพดานค่าแอด จ่ายเกินนี้ = ขาดทุน
  adSpend: number
  netProfit: number
  orders: number
  days: number
}
const ZERO: Line = {
  gmv: 0, commission: 0, service: 0, transaction: 0, affiliate: 0,
  fees: 0, cogs: 0, grossBeforeAds: 0, adSpend: 0, netProfit: 0, orders: 0, days: 0,
}

/**
 * รวมทีละช่องทางด้วย "เรตของช่องนั้น" แล้วค่อยบวก
 * ห้ามบวก GMV รวมก่อนแล้วคูณเรตเดียว — Shopee 27.25% / Lazada 30.98% / TikTok 24.10% ไม่เท่ากัน
 * (คิดผิดแบบนั้นกำไรต่ำกว่าจริง ~฿3,500 ต่อสัปดาห์)
 */
function buildLine(channels: ApiSummary['channels'], key: WindowKey): Line {
  const l: Line = { ...ZERO }
  for (const c of channels) {
    const t = c[key]
    const p = calcProfit(t.gmv, t.adSpend, feeRatesFor(c.platform))
    l.gmv += p.gmv
    l.commission += p.commissionAmount
    l.service += p.serviceAmount
    l.transaction += p.transactionAmount
    l.affiliate += p.affiliateAmount
    l.cogs += p.cogsAmount
    l.adSpend += p.adSpend
    l.orders += t.orders
    l.days = Math.max(l.days, t.days)
  }
  l.fees = l.commission + l.service + l.transaction + l.affiliate
  l.grossBeforeAds = l.gmv - l.fees - l.cogs
  l.netProfit = l.grossBeforeAds - l.adSpend
  return l
}

/* ─────────── ตัวช่วย ─────────── */
/** หารแล้วคืน null เมื่อหารไม่ได้ — ห้ามคืน 0 เพราะจะถูกอ่านว่า "แย่ที่สุด" */
const div = (a: number, b: number): number | null => (b > 0 ? a / b : null)

const baht = (v: number) => formatCurrency(v)
const num = (v: number) => formatNumber(v)
const times = (v: number) => `${v.toFixed(2)} เท่า`
const sBaht = (v: number) => `${v >= 0 ? '+' : '−'}${formatCurrency(Math.abs(v))}`
const sNum = (v: number) => `${v >= 0 ? '+' : '−'}${formatNumber(Math.abs(v))}`
const sTimes = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`

/** วันที่แบบ "30 ก.ค." — ใส่ T00:00 กัน timezone ดึงวันถอยหลังไป 1 วัน */
const thaiDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })

/** ใช้ |before| เป็นตัวหาร — สัปดาห์ก่อนขาดทุนแล้วสัปดาห์นี้กำไร ต้องได้ + ไม่ใช่ − */
function pctChange(now: number, before: number): number | null {
  if (!Number.isFinite(now) || !Number.isFinite(before) || before === 0) return null
  return ((now - before) / Math.abs(before)) * 100
}

type Dir = 'up' | 'down' | 'neutral'

function ChangeBadge({ pct, good }: { pct: number | null; good: Dir }) {
  if (pct === null) return <span className="text-[10px] text-gray-400">—</span>
  const flat = Math.abs(pct) < 0.05
  const better = good === 'neutral' ? null : good === 'up' ? pct > 0 : pct < 0
  const tone = flat || better === null
    ? 'bg-gray-100 text-gray-600'
    : better ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
  const Icon = flat ? Minus : pct > 0 ? TrendingUp : TrendingDown
  return (
    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold ${tone}`}>
      <Icon size={10} />
      {pct > 0 ? '+' : ''}{Math.abs(pct) >= 100 ? pct.toFixed(0) : pct.toFixed(1)}%
    </span>
  )
}

/* ─────────── นิยามแถว ─────────── */
type Kind = 'top' | 'deduct' | 'detail' | 'subtotal' | 'net' | 'metric'

interface RowDef {
  key: string
  label: string
  hint?: string
  pick: (l: Line) => number | null
  fmt: (v: number) => string
  sfmt: (v: number) => string
  kind: Kind
  /** ทิศทางที่ "ดี" ของตัวเลขบาท — ค่าใช้จ่ายที่โตตามยอดขายให้ neutral ไม่งั้นระบายแดงทั้งที่ไม่ได้แย่ */
  good: Dir
  /** โชว์คอลัมน์ "% ของยอดขาย" ไหม */
  share?: boolean
  /** ทิศทางที่ "ดี" ของสัดส่วน % ต่อยอดขาย — นี่คือช่องที่ตัดสินจริงว่าดีขึ้นหรือแย่ลง */
  shareGood?: Dir
}

function buildRows(single: string | null): RowDef[] {
  const L = single ? feeLabelsFor(single) : null
  const R = single ? feeRatesFor(single) : null
  const feeTotalRate = R ? R.commission + R.service + R.transaction + R.affiliate : null

  return [
    {
      key: 'gmv', kind: 'top', good: 'up', share: true,
      label: 'ยอดขายมาร์เก็ตเพลส', hint: 'ก่อนหักอะไรทั้งสิ้น (GMV)',
      pick: l => l.gmv, fmt: baht, sfmt: sBaht,
    },
    {
      key: 'fees', kind: 'deduct', good: 'neutral', share: true, shareGood: 'down',
      label: 'หัก ค่าธรรมเนียมช่องทาง',
      hint: feeTotalRate != null
        ? `${feeTotalRate.toFixed(2)}% ของยอดขาย — เรตคงที่`
        : 'เรตไม่เท่ากันแต่ละช่อง — คิดแยกช่องแล้วบวก',
      pick: l => l.fees, fmt: baht, sfmt: sBaht,
    },
    {
      key: 'commission', kind: 'detail', good: 'neutral', share: true, shareGood: 'down',
      label: L ? L.commission : 'ค่าคอมมิชชั่นช่องทาง',
      pick: l => l.commission, fmt: baht, sfmt: sBaht,
    },
    {
      key: 'service', kind: 'detail', good: 'neutral', share: true, shareGood: 'down',
      label: L ? L.service : 'ค่าบริการ / โปรแกรมแพลตฟอร์ม',
      pick: l => l.service, fmt: baht, sfmt: sBaht,
    },
    {
      key: 'transaction', kind: 'detail', good: 'neutral', share: true, shareGood: 'down',
      label: L ? L.transaction : 'ค่าธุรกรรม / ค่าชำระเงิน',
      pick: l => l.transaction, fmt: baht, sfmt: sBaht,
    },
    {
      key: 'affiliate', kind: 'detail', good: 'neutral', share: true, shareGood: 'down',
      label: L ? L.affiliate : 'ค่าแอฟฟิลิเอต / ส่วนลดการตลาด',
      pick: l => l.affiliate, fmt: baht, sfmt: sBaht,
    },
    {
      key: 'cogs', kind: 'deduct', good: 'neutral', share: true, shareGood: 'down',
      label: 'หัก ต้นทุนสินค้า', hint: 'ประมาณการ 30% ของยอดขาย (COGS)',
      pick: l => l.cogs, fmt: baht, sfmt: sBaht,
    },
    {
      key: 'gross', kind: 'subtotal', good: 'up', share: true, shareGood: 'up',
      label: '= กำไรก่อนจ่ายค่าโฆษณา', hint: 'คือเพดานค่าแอด — จ่ายเกินนี้เมื่อไหร่ ขาดทุนทันที',
      pick: l => l.grossBeforeAds, fmt: baht, sfmt: sBaht,
    },
    {
      key: 'ad', kind: 'deduct', good: 'neutral', share: true, shareGood: 'down',
      label: 'หัก ค่าโฆษณา', hint: 'จ่ายเพิ่มแล้วกำไรโตด้วย = ดี ดูบรรทัดล่างประกอบ',
      pick: l => l.adSpend, fmt: baht, sfmt: sBaht,
    },
    {
      key: 'net', kind: 'net', good: 'up', share: true, shareGood: 'up',
      label: '= กำไรสุทธิ', hint: 'เงินที่เหลือจริงหลังหักทุกอย่าง',
      pick: l => l.netProfit, fmt: baht, sfmt: sBaht,
    },

    /* ── ต่อ 1 ออเดอร์ ── */
    {
      key: 'orders', kind: 'metric', good: 'up', share: false,
      label: 'จำนวนออเดอร์', pick: l => l.orders, fmt: num, sfmt: sNum,
    },
    {
      key: 'aov', kind: 'metric', good: 'up', share: false,
      label: 'ยอดขายเฉลี่ย / ออเดอร์', hint: 'ยอดขาย ÷ ออเดอร์ (AOV)',
      pick: l => div(l.gmv, l.orders), fmt: baht, sfmt: sBaht,
    },
    {
      key: 'adPerOrder', kind: 'metric', good: 'down', share: false,
      label: 'ค่าโฆษณา / ออเดอร์', hint: 'ยิ่งน้อยยิ่งดี — ตัวนี้ขึ้นก่อนกำไรตกเสมอ',
      pick: l => div(l.adSpend, l.orders), fmt: baht, sfmt: sBaht,
    },
    {
      key: 'netPerOrder', kind: 'metric', good: 'up', share: false,
      label: 'กำไรสุทธิ / ออเดอร์', hint: 'แพ็ค 1 กล่อง เหลือเงินกี่บาท',
      pick: l => div(l.netProfit, l.orders), fmt: baht, sfmt: sBaht,
    },

    /* ── ห่างจากขาดทุนแค่ไหน ── */
    {
      key: 'mer', kind: 'metric', good: 'up', share: false,
      label: 'ค่าแอด 1 บาท ได้ยอดกลับมา', hint: 'ยอดขาย ÷ ค่าโฆษณา',
      pick: l => div(l.gmv, l.adSpend), fmt: times, sfmt: sTimes,
    },
    {
      key: 'breakEven', kind: 'metric', good: 'down', share: false,
      label: 'จุดคุ้มทุน — ต่ำกว่านี้ขาดทุน',
      hint: single ? 'คงที่ตามเรตค่าธรรมเนียมของช่องนี้' : 'ขยับตามสัดส่วนช่องทางที่ขายได้',
      pick: l => div(l.gmv, l.grossBeforeAds), fmt: times, sfmt: sTimes,
    },
    {
      key: 'distance', kind: 'metric', good: 'up', share: false,
      label: 'ห่างจากจุดคุ้มทุน', hint: 'ต่ำกว่า 1.00 เท่า = ขาดทุน · 1.30 ขึ้นไป = ปลอดภัย',
      pick: l => div(l.grossBeforeAds, l.adSpend), fmt: times, sfmt: sTimes,
    },
  ]
}

const LADDER = ['gmv', 'fees', 'cogs', 'gross', 'ad', 'net']
const FEE_DETAIL = ['commission', 'service', 'transaction', 'affiliate']
const PER_ORDER = ['orders', 'aov', 'adPerOrder', 'netPerOrder']
const HEALTH = ['mer', 'breakEven', 'distance']

/* ─────────── สีของตัวเลข ─────────── */
function valueColor(kind: Kind, v: number | null): string | undefined {
  if (kind === 'net') return v != null && v < 0 ? '#ef4444' : '#10B981'
  if (kind === 'subtotal') return '#1B3A8C'
  return undefined
}
function diffColor(good: Dir, diff: number): string {
  if (good === 'neutral' || Math.abs(diff) < 1e-9) return '#526071'
  const better = good === 'up' ? diff > 0 : diff < 0
  return better ? '#10B981' : '#ef4444'
}
function pointsColor(shareGood: Dir | undefined, points: number): string {
  if (!shareGood || Math.abs(points) < 0.05) return '#94a3b8'
  const better = shareGood === 'up' ? points > 0 : points < 0
  return better ? '#10B981' : '#ef4444'
}
/** สีของ "ห่างจากจุดคุ้มทุน" — เกณฑ์ 3 ระดับเหมือนที่ใช้ทั้งโปรเจค */
const safetyColor = (v: number | null) =>
  v == null ? '#94a3b8' : v < 1 ? '#ef4444' : v < 1.3 ? '#eab308' : '#10B981'

/* ─────────── คอมโพเนนต์ ─────────── */
export function ProfitSummaryTable({ platform }: { platform: string }) {
  const [data, setData] = useState<ApiSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [showFees, setShowFees] = useState(false)

  useEffect(() => {
    if (platform === 'facebook') { setLoading(false); return }
    let alive = true
    setLoading(true); setFailed(false)
    fetch(`/api/summary?platform=${platform}`)
      .then(r => r.json())
      .then(json => {
        if (!alive) return
        if (json?.error || !json?.channels) { setFailed(true); setData(null) }
        else setData(json as ApiSummary)
      })
      .catch(() => { if (alive) setFailed(true) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [platform])

  const view = useMemo(() => {
    if (!data) return null
    const cur = buildLine(data.channels, 'week')
    const prev = buildLine(data.channels, 'prevWeek')
    const single = data.channels.length === 1 ? data.channels[0].platform : null
    return {
      cur, prev, single,
      rows: buildRows(single),
      comparable: prev.days > 0 && prev.gmv > 0,
      shortDays: data.channels.filter(c => c.week.days > 0 && c.week.days < 7),
      noAdData: data.channels.filter(c => c.week.gmv > 0 && c.week.adSpend === 0),
    }
  }, [data])

  // Facebook คิดต้นทุนคนละสูตร (ไม่มีค่าคอมฯ/ค่าธุรกรรม) และมี "ยอดขายจริง" กับ "ยอดที่แอดเคลม"
  // สองตัวขัดกัน — ต้องใช้ตารางคนละใบ ไม่ยัดลงตารางนี้
  if (platform === 'facebook') return null

  if (loading) return <div className="glass-card p-5 text-sm text-gray-500">กำลังโหลด...</div>
  if (failed || !view) {
    return (
      <div className="glass-card p-5 text-sm text-gray-500">
        ยังสรุปภาพรวมไม่ได้ — รอซิงค์รอบถัดไป หรือกดรีเฟรชอีกครั้ง
      </div>
    )
  }

  const { cur, prev, single, rows, comparable } = view
  const w = data!.windows
  const curLabel = `${thaiDate(w.week.from)} – ${thaiDate(w.week.to)}`
  const prevLabel = `${thaiDate(w.prevWeek.from)} – ${thaiDate(w.prevWeek.to)}`
  const byKey = (k: string) => rows.find(r => r.key === k)!

  const gmvPct = pctChange(cur.gmv, prev.gmv)
  const netPct = pctChange(cur.netProfit, prev.netProfit)
  const adPct = pctChange(cur.adSpend, prev.adSpend)
  const headroom = cur.grossBeforeAds - cur.adSpend

  /** ประโยคเดียวที่อ่านออกเสียงในที่ประชุมได้เลย */
  const verdict = (() => {
    if (!comparable || gmvPct === null || netPct === null) return null
    const g = `${gmvPct >= 0 ? 'ขึ้น' : 'ลด'} ${Math.abs(gmvPct).toFixed(1)}%`
    const n = `${netPct >= 0 ? 'ขึ้น' : 'ลด'} ${Math.abs(netPct).toFixed(1)}%`
    if (netPct >= 0 && gmvPct >= 0) return `ยอดขาย${g} กำไร${n} — ไปด้วยกันทั้งคู่ ทิศทางถูกแล้ว`
    if (netPct < 0 && gmvPct >= 0) {
      const blame = adPct !== null && adPct > gmvPct
        ? `เพราะค่าโฆษณาโตเร็วกว่ายอดขาย (ค่าแอด +${adPct.toFixed(1)}% เทียบยอดขาย +${gmvPct.toFixed(1)}%)`
        : 'เพราะสัดส่วนต้นทุนต่อยอดขายสูงขึ้น'
      return `ยอดขาย${g} แต่กำไร${n} ${blame} — ขายเยอะขึ้นแต่เหลือเงินน้อยลง`
    }
    if (netPct >= 0 && gmvPct < 0) return `ยอดขาย${g} แต่กำไร${n} — คุมค่าใช้จ่ายได้ดีขึ้น ไม่ใช่เรื่องแย่`
    return `ยอดขาย${g} และกำไร${n} — ตกทั้งคู่ ต้องหาสาเหตุจากบรรทัดที่สัดส่วน % ขึ้นแดง`
  })()

  /* ── เซลล์ในตาราง ── */
  const renderRow = (r: RowDef, indent = false) => {
    const c = r.pick(cur)
    const p = r.pick(prev)
    const share = r.share && c != null ? div(c * 100, cur.gmv) : null
    const sharePrev = r.share && p != null ? div(p * 100, prev.gmv) : null
    const points = comparable && share != null && sharePrev != null ? share - sharePrev : null
    const diff = comparable && c != null && p != null ? c - p : null
    const isDeduct = r.kind === 'deduct' || r.kind === 'detail'
    const strong = r.kind === 'net' ? 'font-black' : r.kind === 'subtotal' || r.kind === 'top' ? 'font-bold' : 'font-medium'
    const color = r.key === 'distance' ? safetyColor(c) : valueColor(r.kind, c)

    return (
      <tr
        key={r.key}
        className={`border-b border-line/60 table-row-hover ${
          r.kind === 'subtotal' || r.kind === 'net' ? 'bg-soft' : ''
        }`}
      >
        <td className={`py-2 pr-3 ${indent ? 'pl-6' : ''}`}>
          <span className={r.kind === 'net' || r.kind === 'subtotal' ? 'font-bold text-gray-900' : 'text-gray-700'}>
            {r.label}
          </span>
          {r.hint && <span className="block text-[10px] text-gray-400 leading-tight">{r.hint}</span>}
        </td>

        <td className={`text-right py-2 px-3 whitespace-nowrap ${strong}`} style={color ? { color } : undefined}>
          {c == null ? <span className="text-gray-400">—</span> : `${isDeduct ? '−' : ''}${r.fmt(c)}`}
        </td>

        <td className="text-right py-2 px-3 whitespace-nowrap">
          {share == null ? (
            <span className="text-gray-400">—</span>
          ) : (
            <>
              <span className="text-gray-600">{share.toFixed(1)}%</span>
              {points != null && Math.abs(points) >= 0.1 && (
                <span className="block text-[10px] font-bold" style={{ color: pointsColor(r.shareGood, points) }}>
                  {points > 0 ? '+' : '−'}{Math.abs(points).toFixed(1)} จุด
                </span>
              )}
            </>
          )}
        </td>

        <td className="text-right py-2 px-3 text-gray-500 whitespace-nowrap">
          {!comparable || p == null ? <span className="text-gray-400">—</span> : `${isDeduct ? '−' : ''}${r.fmt(p)}`}
        </td>

        <td className="text-right py-2 pl-3 whitespace-nowrap">
          {diff == null ? (
            <span className="text-[11px] text-gray-400">ข้อมูลไม่พอ</span>
          ) : (
            <>
              <span className="block font-medium" style={{ color: diffColor(r.good, diff) }}>{r.sfmt(diff)}</span>
              <ChangeBadge pct={pctChange(c!, p!)} good={r.good} />
            </>
          )}
        </td>
      </tr>
    )
  }

  const SectionRow = ({ title }: { title: string }) => (
    <tr className="bg-soft">
      <td colSpan={5} className="py-1.5 pr-3 text-[10px] font-bold tracking-wide text-gray-500 uppercase">
        {title}
      </td>
    </tr>
  )

  /* ── การ์ดสำหรับมือถือ ── */
  const renderCard = (r: RowDef, indent = false) => {
    const c = r.pick(cur)
    const p = r.pick(prev)
    const share = r.share && c != null ? div(c * 100, cur.gmv) : null
    const diff = comparable && c != null && p != null ? c - p : null
    const isDeduct = r.kind === 'deduct' || r.kind === 'detail'
    const color = r.key === 'distance' ? safetyColor(c) : valueColor(r.kind, c)
    return (
      <div
        key={r.key}
        className={`py-2.5 ${indent ? 'pl-4' : ''} ${r.kind === 'subtotal' || r.kind === 'net' ? 'bg-soft -mx-5 px-5' : ''}`}
      >
        <div className="flex items-baseline justify-between gap-3">
          <span className={`${r.kind === 'net' || r.kind === 'subtotal' ? 'font-bold text-gray-900' : 'text-gray-700'} text-xs`}>
            {r.label}
          </span>
          <span
            className={`shrink-0 ${r.kind === 'net' ? 'text-lg font-black' : 'text-sm font-bold'}`}
            style={color ? { color } : undefined}
          >
            {c == null ? '—' : `${isDeduct ? '−' : ''}${r.fmt(c)}`}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 mt-0.5">
          <span className="text-[10px] text-gray-400">
            {share != null && `${share.toFixed(1)}% ของยอดขาย · `}
            สัปดาห์ก่อน {!comparable || p == null ? '—' : r.fmt(p)}
          </span>
          {diff != null && (
            <span className="flex items-center gap-1.5 shrink-0">
              <span className="text-[10px] font-medium" style={{ color: diffColor(r.good, diff) }}>{r.sfmt(diff)}</span>
              <ChangeBadge pct={pctChange(c!, p!)} good={r.good} />
            </span>
          )}
        </div>
      </div>
    )
  }

  const ladderRows = LADDER.flatMap(k =>
    k === 'fees'
      ? [byKey('fees'), ...(showFees ? FEE_DETAIL.map(byKey) : [])]
      : [byKey(k)]
  )
  const isDetail = (r: RowDef) => r.kind === 'detail'

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="kicker">สรุปภาพรวม</span>
        <span className="text-xs text-gray-500">
          ยอดขายเดินทางไปไหนบ้าง กว่าจะเหลือเป็นกำไร — เทียบกับสัปดาห์ที่แล้วทุกบรรทัด
        </span>
      </div>

      <div className="card p-5">
        <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
          <h3 className="text-sm font-bold text-gray-800">
            ตารางกระทบยอดกำไร{single ? ` — ${CHANNEL_NAME[single] ?? single}` : ' — รวมทุกช่องทาง'}
          </h3>
          <span className="inline-flex items-center gap-1 text-[11px] text-gray-500">
            <CalendarRange size={11} /> 7 วันล่าสุด {curLabel} · เทียบ {prevLabel}
          </span>
        </div>
        <p className="text-xs text-gray-500 mb-3">
          อ่านจากบนลงล่าง แต่ละบรรทัดหักออกจากบรรทัดบนตรง ๆ · ช่อง “% ของยอดขาย” คือตัวชี้ว่าดีขึ้นหรือแย่ลงจริง
          (ค่าใช้จ่ายโตตามยอดขายเป็นเรื่องปกติ แต่ถ้าสัดส่วนโตด้วย = เริ่มมีปัญหา) · ไม่รวมยอดของวันนี้ที่ยังไม่จบวัน
        </p>

        {/* เตือนก่อน ไม่ให้อ่านตัวเลขผิดในที่ประชุม */}
        {!comparable && (
          <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-700">
            <AlertTriangle size={13} className="shrink-0 mt-0.5" />
            <span>สัปดาห์ก่อนหน้าไม่มีข้อมูลในระบบ — คอลัมน์เทียบจึงเป็น “—” ทั้งหมด (ช่องทางเก็บย้อนหลังได้ ~30 วัน)</span>
          </div>
        )}
        {view.shortDays.length > 0 && (
          <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-700">
            <AlertTriangle size={13} className="shrink-0 mt-0.5" />
            <span>
              ข้อมูลไม่ครบ 7 วัน:{' '}
              {view.shortDays.map(c => `${CHANNEL_NAME[c.platform] ?? c.platform} ${c.week.days}/7 วัน`).join(' · ')}
              {' '}— ช่องนั้นซิงค์ค้าง ยอดในตารางจะต่ำกว่าความจริง
            </span>
          </div>
        )}
        {view.noAdData.length > 0 && (
          <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-700">
            <AlertTriangle size={13} className="shrink-0 mt-0.5" />
            <span>
              {view.noAdData.map(c => CHANNEL_NAME[c.platform] ?? c.platform).join(' · ')}
              {' '}มียอดขายแต่ค่าโฆษณาเป็น 0 — กำไรในตารางจะสูงกว่าความจริง
            </span>
          </div>
        )}

        {/* จอกลางขึ้นไป: ตารางเต็ม */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs min-w-[680px]">
            <thead>
              <tr className="text-gray-500 border-b border-line">
                <th className="text-left py-2 pr-3 font-medium">รายการ</th>
                <th className="text-right py-2 px-3 font-medium">7 วันล่าสุด</th>
                <th className="text-right py-2 px-3 font-medium">% ของยอดขาย</th>
                <th className="text-right py-2 px-3 font-medium">7 วันก่อนหน้า</th>
                <th className="text-right py-2 pl-3 font-medium">เปลี่ยนแปลง</th>
              </tr>
            </thead>
            <tbody>
              {ladderRows.map(r => renderRow(r, isDetail(r)))}
              <SectionRow title="ต่อ 1 ออเดอร์" />
              {PER_ORDER.map(k => renderRow(byKey(k)))}
              <SectionRow title="ห่างจากขาดทุนแค่ไหน" />
              {HEALTH.map(k => renderRow(byKey(k)))}
            </tbody>
          </table>
        </div>

        {/* มือถือ: การ์ดต่อบรรทัด ไม่ต้องเลื่อนซ้ายขวา */}
        <div className="md:hidden divide-y divide-line">
          {ladderRows.map(r => renderCard(r, isDetail(r)))}
          <div className="pt-2.5 text-[10px] font-bold tracking-wide text-gray-500 uppercase">ต่อ 1 ออเดอร์</div>
          {PER_ORDER.map(k => renderCard(byKey(k)))}
          <div className="pt-2.5 text-[10px] font-bold tracking-wide text-gray-500 uppercase">ห่างจากขาดทุนแค่ไหน</div>
          {HEALTH.map(k => renderCard(byKey(k)))}
        </div>

        <button
          onClick={() => setShowFees(s => !s)}
          className="mt-2 inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800 underline"
        >
          {showFees ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          {showFees ? 'ย่อรายละเอียดค่าธรรมเนียม' : 'กดดูว่าค่าธรรมเนียมช่องทางแตกเป็นอะไรบ้าง'}
        </button>

        {/* เพดานค่าแอด — เจ้าของขอ "ไม่ขาดทุน" ต้องเห็นเส้นนี้ทุกครั้ง */}
        <div className="mt-3 rounded-xl bg-soft border border-line p-3 text-xs text-gray-600 leading-relaxed">
          ยอดขายเท่านี้ จ่ายค่าโฆษณาได้สูงสุด <b className="text-gray-900">{baht(cur.grossBeforeAds)}</b>{' '}
          (เฉลี่ย {baht(cur.grossBeforeAds / 7)}/วัน) ถึงจะเสมอตัว · ตอนนี้ใช้ไป{' '}
          <b className="text-gray-900">{baht(cur.adSpend)}</b>
          {headroom >= 0 ? (
            <> — ยังเหลือช่องอีก <b className="text-green-700">{baht(headroom)}</b> ซึ่งก็คือกำไรสุทธิที่เห็นในตารางนั่นเอง</>
          ) : (
            <> — <b className="text-red-600">เกินมาแล้ว {baht(-headroom)}</b> สัปดาห์นี้ขาดทุน</>
          )}
        </div>

        {verdict && (
          <div className="mt-2 flex items-start gap-2 text-xs text-gray-600 leading-relaxed">
            <Lightbulb size={14} className="text-amber-500 shrink-0 mt-0.5" />
            <span><span className="font-semibold text-gray-800">สรุป: </span>{verdict}</span>
          </div>
        )}

        <div className="mt-2 text-[11px] text-gray-400">
          {single
            ? feeNoteFor(single)
            : '% ค่าธรรมเนียมคิดแยกตามช่องทางแล้วบวกกัน (Shopee 27.25% · Lazada 30.98% · TikTok 24.10% ของยอดขาย) — สัดส่วนรวมจึงขยับได้ตามช่องที่ขายดี · ต้นทุนสินค้า 30% เป็นค่าประมาณการ ไม่ได้มาจากใบแจ้งยอด'}
        </div>
      </div>

      {/* แยกช่องทาง — เห็นเฉพาะแท็บรวม เพื่อพิสูจน์ว่าบวกกันแล้วเท่ากับตารางบน */}
      {!single && (
        <div className="card p-5">
          <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
            <h3 className="text-sm font-bold text-gray-800">ช่องไหนทำกำไรให้เท่าไหร่ (7 วันล่าสุด)</h3>
            <span className="text-[11px] text-gray-500">บวกทั้ง 3 ช่องแล้วต้องเท่ากับบรรทัด “กำไรสุทธิ” ข้างบน</span>
          </div>
          <p className="text-xs text-gray-500 mb-3">
            “คุ้มทุนที่” คือค่าแอด 1 บาทต้องได้ยอดคืนกี่บาทถึงเสมอตัว — ต่างกันเพราะค่าธรรมเนียมแต่ละช่องไม่เท่ากัน
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[560px]">
              <thead>
                <tr className="text-gray-500 border-b border-line">
                  <th className="text-left py-2 pr-3 font-medium">ช่องทาง</th>
                  <th className="text-right py-2 px-3 font-medium">ยอดขาย</th>
                  <th className="text-right py-2 px-3 font-medium">ค่าโฆษณา</th>
                  <th className="text-right py-2 px-3 font-medium">คุ้มทุนที่</th>
                  <th className="text-right py-2 px-3 font-medium">ห่างจากคุ้มทุน</th>
                  <th className="text-right py-2 pl-3 font-medium">กำไรสุทธิ</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-line bg-soft font-bold">
                  <td className="py-2 pr-3 text-gray-800">รวมทุกช่อง</td>
                  <td className="py-2 px-3 text-right text-gray-900">{baht(cur.gmv)}</td>
                  <td className="py-2 px-3 text-right" style={{ color: '#F97316' }}>{baht(cur.adSpend)}</td>
                  <td className="py-2 px-3 text-right text-gray-500">
                    {div(cur.gmv, cur.grossBeforeAds) != null ? times(div(cur.gmv, cur.grossBeforeAds)!) : '—'}
                  </td>
                  <td className="py-2 px-3 text-right" style={{ color: safetyColor(div(cur.grossBeforeAds, cur.adSpend)) }}>
                    {div(cur.grossBeforeAds, cur.adSpend) != null ? times(div(cur.grossBeforeAds, cur.adSpend)!) : '—'}
                  </td>
                  <td className="py-2 pl-3 text-right" style={{ color: cur.netProfit >= 0 ? '#10B981' : '#ef4444' }}>
                    {baht(cur.netProfit)}
                  </td>
                </tr>
                {[...data!.channels]
                  .map(c => {
                    const p = calcProfit(c.week.gmv, c.week.adSpend, feeRatesFor(c.platform))
                    const pp = calcProfit(c.prevWeek.gmv, c.prevWeek.adSpend, feeRatesFor(c.platform))
                    const gross = p.netProfit + p.adSpend
                    return { c, p, pp, gross }
                  })
                  .sort((a, b) => b.p.netProfit - a.p.netProfit)
                  .map(({ c, p, pp, gross }) => (
                    <tr key={c.platform} className="border-b border-line/60 table-row-hover">
                      <td className="py-2 pr-3">
                        <span className="inline-flex items-center gap-1.5 font-bold text-gray-800">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ background: CHANNEL_COLOR[c.platform] }} />
                          {CHANNEL_NAME[c.platform] ?? c.platform}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <span className="block text-gray-900 font-medium">{baht(p.gmv)}</span>
                        <ChangeBadge pct={pctChange(p.gmv, pp.gmv)} good="up" />
                      </td>
                      <td className="py-2 px-3 text-right">
                        <span className="block text-gray-700">{baht(p.adSpend)}</span>
                        <ChangeBadge pct={pctChange(p.adSpend, pp.adSpend)} good="neutral" />
                      </td>
                      <td className="py-2 px-3 text-right text-gray-500">
                        {div(p.gmv, gross) != null ? times(div(p.gmv, gross)!) : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-bold" style={{ color: safetyColor(div(gross, p.adSpend)) }}>
                        {div(gross, p.adSpend) != null ? times(div(gross, p.adSpend)!) : '—'}
                      </td>
                      <td className="py-2 pl-3 text-right">
                        <span className="block font-black" style={{ color: p.netProfit >= 0 ? '#10B981' : '#ef4444' }}>
                          {baht(p.netProfit)}
                        </span>
                        <ChangeBadge pct={pctChange(p.netProfit, pp.netProfit)} good="up" />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 text-[11px] text-gray-500 bg-soft border border-line rounded-lg px-3 py-2">
            ไม่มี Facebook ในตารางนี้ — Facebook ไม่มีค่าคอมมิชชั่น/ค่าธุรกรรมแพลตฟอร์ม คิดกำไรคนละสูตร
            และยอดเข้าชมของแต่ละช่องนับคนละฐาน จึงไม่เอามาบวกรวมกันทั้งในตารางนี้และตารางข้างบน
          </div>
        </div>
      )}
    </div>
  )
}
