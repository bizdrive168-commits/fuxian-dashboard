'use client'
// ══ กระดานประชุม — สรุปภาพรวม 7 วัน เทียบ 7 วันก่อนหน้า ══
// ออกแบบสำหรับ "เปิดจอในห้องประชุม": ตัวเลขใหญ่อ่านจากท้ายห้องได้
// กติกาเดียวที่ทั้งบอร์ดใช้ — ระบายสีเฉพาะรายการที่เปลี่ยน "มีนัยสำคัญ" เท่านั้น
// ที่เหลือเงียบเป็นสีเทา เพื่อให้สายตาวิ่งไปที่เรื่องที่ต้องคุยจริง ๆ ภายใน 10 วินาที
//
// ช่วงเวลาไม่ผูกกับฟิลเตอร์ด้านบน — ประชุมทุกอาทิตย์ต้องได้ตัวเลขชุดเดิมเสมอ
// และ "7 วัน" นับจากเมื่อวานย้อนหลัง ไม่เอาวันนี้ที่ยังไม่จบวันมาปน
import { Fragment, useEffect, useMemo, useState } from 'react'
import { TrendingUp, TrendingDown, Minus, AlertTriangle, CalendarRange } from 'lucide-react'
import { formatCurrency, formatNumber } from '@/lib/utils/formatCurrency'
import { DEFAULT_FEE_RATES } from '@/lib/utils/profitCalc'

/* ─────────────────────────── ชนิดข้อมูล ─────────────────────────── */

type Platform = 'all' | 'shopee' | 'lazada' | 'tiktok' | 'facebook'
type Kind = 'money' | 'count' | 'ratio' | 'multiple'
type Good = 'up' | 'down' | 'flat'
/** ค่าทุกตัวของ 1 ช่วงเวลา — null = คำนวณไม่ได้ (ตัวหารเป็น 0) ห้ามแทนด้วย 0 */
type Rec = Record<string, number | null>

interface RowSpec {
  k: string
  label: string
  hint?: string
  kind: Kind
  good: Good
  /** แถวหลัก — ตัวเลขใหญ่ขึ้น และไวต่อการเปลี่ยนแปลงกว่า (เกิน 5% ก็ระบายสีแล้ว) */
  hero?: boolean
  /** แถวที่พึ่งยอดขายจริงจากบอท — ถ้าจำนวนวันสองช่วงไม่เท่ากัน ห้ามเทียบ */
  gate?: 'sales'
  /** ข้อความเล็กต่อท้ายตัวเลข เช่น "เพดาน 44.3%" */
  note?: (t: Rec) => string | null
}
interface Group { title: string; rows: RowSpec[] }

interface ChannelRow {
  platform: string
  gmv: number; adSpend: number; orders: number
  netProfit: number; safety: number | null; breakEven: number
  prevGmv: number; prevProfit: number; days: number
}

/* ─────────────────────────── แถวในตาราง ─────────────────────────── */

const MARKETPLACE_GROUPS: Group[] = [
  {
    title: '① เงินที่เหลือจริง',
    rows: [
      { k: 'gmv', label: 'ยอดขายทั้งร้าน', kind: 'money', good: 'up', hero: true },
      { k: 'netProfit', label: 'กำไรสุทธิ', hint: 'หักค่าธรรมเนียม ต้นทุนสินค้า และค่าแอดแล้ว', kind: 'money', good: 'up', hero: true },
      { k: 'margin', label: 'กำไรคิดเป็น % ของยอดขาย', kind: 'ratio', good: 'up' },
      { k: 'profitPerOrder', label: 'กำไรต่อ 1 ออเดอร์', hint: 'แพ็ค 1 กล่องเหลือกี่บาท', kind: 'money', good: 'up' },
    ],
  },
  {
    title: '② ห่างจากขาดทุนแค่ไหน',
    rows: [
      { k: 'mer', label: 'ค่าแอด 1 บาท ได้ยอดกลับมา', kind: 'multiple', good: 'up' },
      { k: 'breakEven', label: 'จุดคุ้มทุนอยู่ที่', hint: 'ต่ำกว่าเส้นนี้ = ขาดทุน', kind: 'multiple', good: 'down' },
      { k: 'safety', label: 'ห่างจากจุดคุ้มทุน', hint: 'ต่ำกว่า 1.00 เท่า = ขาดทุน', kind: 'multiple', good: 'up' },
    ],
  },
  {
    title: '③ ค่าโฆษณา',
    rows: [
      { k: 'adSpend', label: 'ค่าโฆษณารวม', hint: 'ขึ้นแล้วกำไรขึ้นด้วย = ดี — ดู 2 แถวล่าง', kind: 'money', good: 'flat' },
      {
        k: 'adShare', label: 'ค่าแอดคิดเป็น % ของยอดขาย', kind: 'ratio', good: 'down',
        note: t => (t.adCeilingShare != null ? `เพดานที่ยังไม่ขาดทุน ${t.adCeilingShare.toFixed(1)}%` : null),
      },
      { k: 'costPerOrder', label: 'ค่าแอดต่อ 1 ออเดอร์', hint: 'ขึ้นก่อนกำไรตกเสมอ', kind: 'money', good: 'down' },
    ],
  },
  {
    title: '④ ออเดอร์',
    rows: [
      { k: 'orders', label: 'จำนวนออเดอร์', kind: 'count', good: 'up' },
      { k: 'aov', label: 'ยอดเฉลี่ยต่อออเดอร์', kind: 'money', good: 'up' },
    ],
  },
]

const FACEBOOK_GROUPS: Group[] = [
  {
    title: '① ยอดขาย (Facebook มี 2 ตัวเลข อย่ายุบรวมกัน)',
    rows: [
      {
        k: 'salesReal', label: 'ยอดขายจริง (บอทสรุปในไลน์)', kind: 'money', good: 'up', hero: true, gate: 'sales',
        note: t => (t.salesDays != null ? `บอทเก็บได้ ${t.salesDays.toFixed(0)}/7 วัน` : null),
      },
      { k: 'adClaimed', label: 'ยอดที่แอดเคลม (Facebook นับเอง)', hint: 'มักสูงกว่ายอดจริง', kind: 'money', good: 'up' },
      { k: 'profit', label: 'กำไรสุทธิ', hint: 'ยอดจริง − ต้นทุนสินค้า 30% − ค่าแอด (ไม่มีค่าคอมฯ แพลตฟอร์ม)', kind: 'money', good: 'up', hero: true, gate: 'sales' },
    ],
  },
  {
    title: '② ห่างจากขาดทุนแค่ไหน',
    rows: [
      { k: 'roasReal', label: 'ค่าแอด 1 บาท ได้กลับมา (ยอดจริง)', kind: 'multiple', good: 'up', gate: 'sales' },
      { k: 'roasClaimed', label: 'ค่าแอด 1 บาท ได้กลับมา (ที่แอดเคลม)', kind: 'multiple', good: 'up' },
      { k: 'breakEven', label: 'จุดคุ้มทุนอยู่ที่', hint: 'Facebook ไม่มีค่าคอมฯ จึงคุ้มทุนที่ 1.43 เท่า', kind: 'multiple', good: 'down' },
      { k: 'safety', label: 'ห่างจากจุดคุ้มทุน', hint: 'ต่ำกว่า 1.00 เท่า = ขาดทุน', kind: 'multiple', good: 'up', gate: 'sales' },
    ],
  },
  {
    title: '③ ค่าโฆษณา & การทักแชท',
    rows: [
      { k: 'spend', label: 'ค่าโฆษณารวม', kind: 'money', good: 'flat' },
      { k: 'messaging', label: 'คนทักแชท', hint: 'ทางเข้าหลักของช่องนี้', kind: 'count', good: 'up' },
      { k: 'costPerMsg', label: 'ค่าแอดต่อ 1 การทัก', kind: 'money', good: 'down' },
    ],
  },
  {
    title: '④ ตัวเลขที่ Facebook เคลมเอง',
    rows: [
      { k: 'purchases', label: 'จำนวนซื้อ (แอดเคลม)', hint: 'ไม่ใช่ออเดอร์จริง เทียบกับช่องอื่นไม่ได้', kind: 'count', good: 'up' },
      { k: 'costPerPurchase', label: 'ค่าแอดต่อ 1 การซื้อ', kind: 'money', good: 'down' },
      { k: 'claimedAov', label: 'ยอดเฉลี่ยต่อการซื้อ', hint: 'คิดจากยอดที่แอดเคลม', kind: 'money', good: 'up' },
    ],
  },
]

const CHANNEL_NAME: Record<string, string> = { shopee: 'Shopee', lazada: 'Lazada', tiktok: 'TikTok', facebook: 'Facebook' }
const CHANNEL_COLOR: Record<string, string> = { shopee: '#EE4D2D', lazada: '#0F146E', tiktok: '#111827', facebook: '#1877F2' }

/* ─────────────────────────── ตัวช่วยคำนวณ ─────────────────────────── */

const div = (a: number | null, b: number | null): number | null =>
  a == null || b == null || b === 0 ? null : a / b

function fmtVal(v: number | null, kind: Kind): string {
  if (v == null || !Number.isFinite(v)) return '—'
  if (kind === 'money') return formatCurrency(v)
  if (kind === 'count') return formatNumber(v)
  if (kind === 'ratio') return `${v.toFixed(1)}%`
  return `${v.toFixed(2)} เท่า`
}

interface Delta { ok: boolean; text: string; sign: number; strong: boolean }
const NO_DELTA: Delta = { ok: false, text: '—', sign: 0, strong: false }
const sgn = (v: number) => (v >= 0 ? '+' : '-')

/**
 * "มีนัยสำคัญ" = เกินเกณฑ์ของหน่วยนั้น ๆ
 *   เงิน/จำนวน  เกิน 10%  (แถวหลักเกิน 5%)
 *   % ของยอด    เกิน 2 จุด
 *   ตัวคูณ      เกิน 0.15 เท่า
 * ต่ำกว่านั้นยังโชว์ตัวเลข แต่เป็นสีเทา — ไม่ต้องหยิบมาคุยในที่ประชุม
 */
function computeDelta(now: number | null, before: number | null, kind: Kind, hero?: boolean): Delta {
  if (now == null || before == null || !Number.isFinite(now) || !Number.isFinite(before)) return NO_DELTA
  const diff = now - before
  if (kind === 'ratio')
    return { ok: true, text: `${sgn(diff)}${Math.abs(diff).toFixed(1)} จุด`, sign: Math.sign(diff), strong: Math.abs(diff) >= 2 }
  if (kind === 'multiple')
    return { ok: true, text: `${sgn(diff)}${Math.abs(diff).toFixed(2)} เท่า`, sign: Math.sign(diff), strong: Math.abs(diff) >= 0.15 }
  // ฐานเป็น 0 หรือติดลบ → %เปลี่ยนแปลงพลิกเครื่องหมาย/เป็นอนันต์ ใช้ส่วนต่างดิบแทน
  if (before <= 0) {
    if (diff === 0) return NO_DELTA
    const abs = kind === 'money' ? formatCurrency(Math.abs(diff)) : formatNumber(Math.abs(diff))
    return { ok: true, text: `${sgn(diff)}${abs}`, sign: Math.sign(diff), strong: true }
  }
  const pct = (diff / before) * 100
  const shown = Math.abs(pct) >= 100 ? Math.abs(pct).toFixed(0) : Math.abs(pct).toFixed(1)
  return { ok: true, text: `${sgn(pct)}${shown}%`, sign: Math.sign(pct), strong: Math.abs(pct) >= (hero ? 5 : 10) }
}

function DeltaPill({ d, good, big }: { d: Delta; good: Good; big?: boolean }) {
  if (!d.ok) return <span className={`text-gray-400 ${big ? 'text-base' : 'text-sm'}`}>—</span>
  const better = good === 'flat' ? null : good === 'up' ? d.sign > 0 : d.sign < 0
  const Icon = d.sign === 0 ? Minus : d.sign > 0 ? TrendingUp : TrendingDown
  const tone = !d.strong
    ? 'bg-soft border-line text-gray-500'
    : better === null
      ? 'bg-amber-50 border-amber-200 text-amber-800'   // ค่าแอด — ขึ้น/ลงไม่ได้แปลว่าดีหรือแย่ในตัวเอง
      : better
        ? 'bg-green-100 border-green-200 text-green-700'
        : 'bg-red-100 border-red-200 text-red-700'
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border whitespace-nowrap ${tone} ${
        big ? 'px-3 py-1 text-base' : 'px-2 py-0.5 text-sm'
      } ${d.strong ? 'font-black' : 'font-medium'}`}
    >
      <Icon size={big ? 15 : 13} />
      {d.text}
    </span>
  )
}

/** วันที่แบบ "31 ก.ค." — ใส่ T00:00:00 กัน timezone ดึงย้อนไป 1 วัน */
const thaiDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })
const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/* ─────────────────────────── แปลงข้อมูลต่อช่องทาง ─────────────────────────── */

/** จาก /api/summary — ค่าที่ API คิดมาแล้วต่อช่อง (กำไรคิดด้วยเรตของช่องนั้น ๆ แล้วค่อยบวก) */
function marketplaceRec(t: any): Rec {
  const gmv = t?.gmv ?? 0
  const ad = t?.adSpend ?? 0
  const orders = t?.orders ?? 0
  const ceiling = t?.adSpendCeiling ?? 0
  return {
    gmv,
    netProfit: t?.netProfit ?? 0,
    margin: gmv > 0 ? (t?.netProfit ?? 0) / gmv * 100 : null,
    profitPerOrder: div(t?.netProfit ?? 0, orders),
    mer: div(gmv, ad),
    breakEven: ceiling > 0 ? gmv / ceiling : null,
    safety: div(ceiling, ad),
    adSpend: ad,
    adShare: div(ad * 100, gmv),
    adCeilingShare: div(ceiling * 100, gmv),
    costPerOrder: div(ad, orders),
    orders,
    aov: div(gmv, orders),
    days: t?.days ?? 0,
  }
}

/** จาก /api/facebook — คิดต้นทุนแบบ FB: COGS 30% + ค่าแอด เท่านั้น ไม่มีค่าคอมฯ แพลตฟอร์ม */
function facebookRec(daily: any[], salesDays: string[], from: string, to: string): Rec {
  const rows = (daily ?? []).filter(d => d.date >= from && d.date <= to)
  const sum = (f: (d: any) => number) => rows.reduce((a, d) => a + (f(d) || 0), 0)
  const salesRows = rows.filter(d => salesDays.includes(d.date))
  const salesReal = salesRows.reduce((a, d) => a + (d.sales || 0), 0)
  const spend = sum(d => d.spend)
  const adClaimed = sum(d => d.adRevenue)
  const purchases = sum(d => d.purchases)
  const messaging = sum(d => d.messaging)
  const grossBeforeAds = salesReal * (1 - DEFAULT_FEE_RATES.cogs / 100)
  return {
    salesReal: salesRows.length > 0 ? salesReal : null,
    salesDays: salesRows.length,
    adClaimed,
    profit: salesRows.length > 0 ? grossBeforeAds - spend : null,
    roasReal: salesRows.length > 0 ? div(salesReal, spend) : null,
    roasClaimed: div(adClaimed, spend),
    breakEven: 1 / (1 - DEFAULT_FEE_RATES.cogs / 100),
    safety: salesRows.length > 0 ? div(grossBeforeAds, spend) : null,
    spend,
    messaging,
    costPerMsg: div(spend, messaging),
    purchases,
    costPerPurchase: div(spend, purchases),
    claimedAov: div(adClaimed, purchases),
    days: rows.length,
  }
}

/* ─────────────────────────── ประโยคสรุป 1 บรรทัด ─────────────────────────── */

type Tone = 'good' | 'warn' | 'bad' | 'flat'
const TONE_STYLE: Record<Tone, { bg: string; border: string; text: string }> = {
  good: { bg: '#F0FDF4', border: '#BBF7D0', text: '#15803d' },
  warn: { bg: '#FFFBEB', border: '#FDE68A', text: '#B45309' },
  bad: { bg: '#FEF2F2', border: '#FECACA', text: '#b91c1c' },
  flat: { bg: '#FFFFFF', border: '#DFE7F3', text: '#1B3A8C' },
}

function buildVerdict(cur: Rec, prev: Rec, profitKey: string, salesKey: string): { tone: Tone; text: string } {
  const profit = cur[profitKey]
  const safety = cur.safety
  if (profit != null && profit < 0)
    return { tone: 'bad', text: 'สัปดาห์นี้ขาดทุน — ต้องลดค่าแอดหรือดันยอดขายให้พ้นจุดคุ้มทุนก่อนอย่างอื่น' }
  if (safety != null && safety < 1)
    return { tone: 'bad', text: 'ค่าแอดเกินเพดานแล้ว ยอดขายเท่านี้แบกไม่ไหว — ตัดแคมเปญที่แย่ที่สุดออกก่อน' }

  const pd = computeDelta(cur[profitKey], prev[profitKey], 'money', true)
  const sd = computeDelta(cur[salesKey], prev[salesKey], 'money', true)
  const up = (d: Delta) => d.ok && d.strong && d.sign > 0
  const down = (d: Delta) => d.ok && d.strong && d.sign < 0

  if (up(pd) && up(sd)) return { tone: 'good', text: 'โตทั้งยอดขายและกำไร — สัปดาห์นี้ไปได้ดี เก็บสูตรเดิมไว้' }
  if (down(pd) && up(sd)) return { tone: 'warn', text: 'ขายได้มากขึ้นแต่กำไรลดลง — ค่าแอดโตเร็วกว่ายอดขาย ต้องคุยเรื่องแอดเป็นเรื่องแรก' }
  if (up(pd) && down(sd)) return { tone: 'good', text: 'ขายน้อยลงแต่กำไรมากขึ้น — คุมค่าใช้จ่ายได้ดีขึ้น ไม่ต้องตกใจที่ยอดตก' }
  if (down(pd) && down(sd)) return { tone: 'bad', text: 'ยอดขายและกำไรลดลงพร้อมกัน — เช็คว่าแอดหยุด สินค้าหมด หรือคู่แข่งลดราคา' }
  if (down(pd)) return { tone: 'warn', text: 'ยอดขายทรงตัวแต่กำไรลดลง — ต้นทุนต่อออเดอร์แพงขึ้น' }
  if (up(pd)) return { tone: 'good', text: 'ยอดขายทรงตัวแต่กำไรดีขึ้น — คุมต้นทุนได้ดีขึ้น' }
  return { tone: 'flat', text: 'ทรงตัวใกล้เคียงอาทิตย์ที่แล้ว — ไม่มีอะไรเปลี่ยนแปลงมีนัยสำคัญ' }
}

/* ─────────────────────────── คอมโพเนนต์หลัก ─────────────────────────── */

export function MeetingBoard({ platform }: { platform: Platform }) {
  const [payload, setPayload] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 60)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => {
    let alive = true
    setLoading(true); setFailed(false)
    const url = platform === 'facebook' ? '/api/facebook' : `/api/summary?platform=${platform}`
    fetch(url)
      .then(r => r.json())
      .then(j => {
        if (!alive) return
        if (j?.error || (platform === 'facebook' ? !j?.snapshot : !j?.total)) { setFailed(true); setPayload(null) }
        else setPayload(j)
      })
      .catch(() => { if (alive) { setFailed(true); setPayload(null) } })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [platform])

  const view = useMemo(() => {
    if (!payload) return null

    if (platform === 'facebook') {
      const snap = payload.snapshot
      const yest = new Date(); yest.setDate(yest.getDate() - 1)
      const win = (endBack: number) => {
        const to = new Date(yest); to.setDate(to.getDate() - endBack)
        const from = new Date(to); from.setDate(from.getDate() - 6)
        return { from: ymd(from), to: ymd(to) }
      }
      const wk = win(0), pw = win(7)
      const salesDays: string[] = snap?.salesDays ?? []
      const cur = facebookRec(snap?.daily ?? [], salesDays, wk.from, wk.to)
      const prev = facebookRec(snap?.daily ?? [], salesDays, pw.from, pw.to)
      return {
        groups: FACEBOOK_GROUPS, cur, prev, windows: { week: wk, prevWeek: pw },
        heroKey: 'profit', salesKey: 'salesReal', channels: [] as ChannelRow[],
        salesComparable: (cur.salesDays ?? 0) === (prev.salesDays ?? 0) && (cur.salesDays ?? 0) > 0,
        shortDays: (cur.days ?? 0) < 7,
      }
    }

    const cur = marketplaceRec(payload.total?.week)
    const prev = marketplaceRec(payload.total?.prevWeek)
    const channels: ChannelRow[] = (payload.channels ?? []).map((c: any) => {
      const w = marketplaceRec(c.week)
      const p = marketplaceRec(c.prevWeek)
      return {
        platform: c.platform,
        gmv: (w.gmv ?? 0), adSpend: (w.adSpend ?? 0), orders: (w.orders ?? 0),
        netProfit: (w.netProfit ?? 0), safety: w.safety, breakEven: w.breakEven ?? 0,
        prevGmv: (p.gmv ?? 0), prevProfit: (p.netProfit ?? 0), days: (w.days ?? 0),
      }
    })
    return {
      groups: MARKETPLACE_GROUPS, cur, prev, windows: payload.windows,
      heroKey: 'netProfit', salesKey: 'gmv', channels,
      salesComparable: true,
      shortDays: channels.some(c => c.days < 7),
    }
  }, [payload, platform])

  if (loading) return <div className="card p-5 text-sm text-gray-500">กำลังรวมตัวเลขสรุป...</div>
  if (failed || !view) return <div className="card p-5 text-sm text-gray-500">ยังสรุปภาพรวมไม่ได้ — ลองรีเฟรชอีกครั้ง</div>

  const { groups, cur, prev, windows, heroKey, salesKey, channels, salesComparable } = view
  const weekLabel = `${thaiDate(windows.week.from)} – ${thaiDate(windows.week.to)}`
  const prevLabel = `${thaiDate(windows.prevWeek.from)} – ${thaiDate(windows.prevWeek.to)}`
  const verdict = buildVerdict(cur, prev, heroKey, salesKey)
  const tone = TONE_STYLE[verdict.tone]

  const heroDelta = computeDelta(cur[heroKey], prev[heroKey], 'money', true)
  const safety = cur.safety
  const safetyPct = safety == null ? 0 : Math.max(2, Math.min(100, (safety / 2.5) * 100))
  const safetyColor = safety == null ? '#94a3b8' : safety >= 1.3 ? '#10B981' : safety >= 1 ? '#eab308' : '#ef4444'

  const side = platform === 'facebook'
    ? [{ k: 'adClaimed', label: 'ยอดที่แอดเคลม', kind: 'money' as Kind, good: 'up' as Good },
       { k: 'spend', label: 'ค่าโฆษณา', kind: 'money' as Kind, good: 'flat' as Good }]
    : [{ k: 'gmv', label: 'ยอดขายทั้งร้าน', kind: 'money' as Kind, good: 'up' as Good },
       { k: 'adSpend', label: 'ค่าโฆษณา', kind: 'money' as Kind, good: 'flat' as Good }]

  const rowDelta = (r: RowSpec): Delta =>
    r.gate === 'sales' && !salesComparable ? NO_DELTA : computeDelta(cur[r.k], prev[r.k], r.kind, r.hero)

  return (
    <div className="space-y-4">
      {/* หัวพาเนล */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="kicker">สรุปภาพรวม</span>
        <span className="text-xs text-gray-500">
          ตัวเลขสำหรับประชุมประจำสัปดาห์ · ระบายสีเฉพาะรายการที่เปลี่ยนแปลงมีนัยสำคัญ
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] text-gray-500 ml-auto">
          <CalendarRange size={12} /> {weekLabel} · เทียบ {prevLabel}
        </span>
      </div>

      {/* ══ บรรทัดเดียวที่ต้องอ่านให้ทันใน 10 วินาที ══ */}
      <div className="card p-5" style={{ background: tone.bg, borderColor: tone.border }}>
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <div className="xl:col-span-2">
            <div className="text-xs text-gray-600 mb-1">กำไรสุทธิ 7 วันล่าสุด ({weekLabel})</div>
            <div className="flex items-end gap-3 flex-wrap">
              <span
                className="text-[2.6rem] leading-none font-black tracking-tight"
                style={{ color: (cur[heroKey] ?? 0) >= 0 ? '#111827' : '#ef4444' }}
              >
                {fmtVal(cur[heroKey], 'money')}
              </span>
              <DeltaPill d={heroDelta} good="up" big />
            </div>
            <p className="text-sm mt-2 font-medium" style={{ color: tone.text }}>{verdict.text}</p>
            <p className="text-xs text-gray-500 mt-1">
              อาทิตย์ที่แล้วได้ {fmtVal(prev[heroKey], 'money')} · ตัวเลขนี้ไม่รวมยอดวันนี้ที่ยังเดินอยู่
            </p>
          </div>

          <div className="grid grid-cols-2 xl:grid-cols-1 gap-3">
            {side.map(s => (
              <div key={s.k} className="rounded-xl bg-white/70 border border-line p-3">
                <div className="text-xs text-gray-500 mb-0.5">{s.label} 7 วัน</div>
                <div className="flex items-end justify-between gap-2 flex-wrap">
                  <span className="text-xl font-black text-gray-900 leading-none">{fmtVal(cur[s.k], s.kind)}</span>
                  <DeltaPill d={computeDelta(cur[s.k], prev[s.k], s.kind, true)} good={s.good} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* แถบห่างจากจุดคุ้มทุน — ยาว = ปลอดภัย, เส้นแดง = เส้นขาดทุน */}
        <div className="mt-4 pt-4 border-t border-dashed" style={{ borderColor: tone.border }}>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs text-gray-600 w-full sm:w-40 shrink-0">ห่างจากจุดคุ้มทุน</span>
            <div className="flex-1 min-w-[160px] h-3 rounded-full bg-white border border-line relative overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-700 ease-out"
                style={{ width: mounted ? `${safetyPct}%` : '0%', background: safetyColor }}
              />
              <span className="absolute top-0 bottom-0 w-0.5 bg-red-500" style={{ left: '40%' }} />
            </div>
            <span className="text-base font-black shrink-0" style={{ color: safetyColor }}>
              {safety == null ? '—' : `${safety.toFixed(2)} เท่า`}
            </span>
          </div>
          <p className="text-[11px] text-gray-500 mt-1">
            เส้นแดง = จุดขาดทุน (1.00 เท่า) · ยิ่งแถบยาวเลยเส้นแดงไปมาก ยิ่งมีที่ว่างให้เติมงบแอด
          </p>
        </div>
      </div>

      {/* ══ ตารางตัวเลขหลัก (จอใหญ่) ══ */}
      <div className="card p-5">
        <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
          <h3 className="text-sm font-bold text-gray-800">ตัวเลขหลัก เทียบอาทิตย์ที่แล้ว</h3>
          <span className="text-[11px] text-gray-500">สีเทา = เปลี่ยนน้อย ไม่ต้องคุย · สีเขียว/แดง = ต้องคุย</span>
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full min-w-[620px]">
            <thead>
              <tr className="text-gray-500 border-b border-gray-200">
                <th className="text-left py-2 pr-3">รายการ</th>
                <th className="text-right py-2 pr-3">7 วันล่าสุด</th>
                <th className="text-right py-2 pr-3">7 วันก่อนหน้า</th>
                <th className="text-right py-2">เปลี่ยนแปลง</th>
              </tr>
            </thead>
            <tbody>
              {groups.map(g => (
                <Fragment key={g.title}>
                  <tr className="bg-soft">
                    <td colSpan={4} className="py-1.5 pr-3 text-[11px] font-bold text-gray-500 tracking-wide">{g.title}</td>
                  </tr>
                  {g.rows.map(r => {
                    const note = r.note?.(cur)
                    return (
                      <tr key={r.k} className="border-b border-gray-100 table-row-hover">
                        <td className="py-3 pr-3">
                          <span className={r.hero ? 'font-bold text-gray-900' : 'text-gray-700'}>{r.label}</span>
                          {r.hint && <span className="block text-[11px] text-gray-400 font-normal">{r.hint}</span>}
                        </td>
                        <td className="py-3 pr-3 text-right">
                          <span className={`${r.hero ? 'text-2xl' : 'text-lg'} font-black leading-none text-gray-900`}>
                            {fmtVal(cur[r.k], r.kind)}
                          </span>
                          {note && <span className="block text-[11px] text-gray-500 mt-0.5">{note}</span>}
                        </td>
                        <td className="py-3 pr-3 text-right text-gray-500">{fmtVal(prev[r.k], r.kind)}</td>
                        <td className="py-3 text-right"><DeltaPill d={rowDelta(r)} good={r.good} /></td>
                      </tr>
                    )
                  })}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>

        {/* ══ มือถือ: การ์ดเรียงลง อ่านทีละบรรทัด ══ */}
        <div className="md:hidden space-y-3">
          {groups.map(g => (
            <div key={g.title}>
              <div className="text-[11px] font-bold text-gray-500 bg-soft border border-line rounded-lg px-3 py-1.5 mb-2">{g.title}</div>
              <div className="space-y-2">
                {g.rows.map(r => (
                  <div key={r.k} className="rounded-xl bg-soft p-3 border border-line">
                    <div className="text-xs text-gray-500 mb-1">{r.label}</div>
                    <div className="flex items-end justify-between gap-2 flex-wrap">
                      <span className={`${r.hero ? 'text-2xl' : 'text-xl'} font-black leading-none text-gray-900`}>
                        {fmtVal(cur[r.k], r.kind)}
                      </span>
                      <DeltaPill d={rowDelta(r)} good={r.good} />
                    </div>
                    <div className="text-[11px] text-gray-500 mt-1">
                      อาทิตย์ที่แล้ว {fmtVal(prev[r.k], r.kind)}{r.note?.(cur) ? ` · ${r.note(cur)}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {platform === 'facebook' && !salesComparable && (
          <div className="mt-3 flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            <AlertTriangle size={13} className="shrink-0 mt-0.5" />
            <span>
              ยอดขายจริงมาจากบอทสรุปในไลน์ ซึ่งสองช่วงเก็บได้ไม่เท่ากัน
              ({cur.salesDays ?? 0}/7 วัน เทียบกับ {prev.salesDays ?? 0}/7 วัน) — แถวที่พึ่งยอดจริงจึงโชว์ “—” แทนเปอร์เซ็นต์ที่จะหลอกที่ประชุม
            </span>
          </div>
        )}
      </div>

      {/* ══ แยกช่องทาง — เห็นเฉพาะแท็บรวมมาร์เก็ตเพลส ══ */}
      {channels.length > 1 && (
        <div className="card p-5">
          <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
            <h3 className="text-sm font-bold text-gray-800">แยกตามช่องทาง (7 วันล่าสุด)</h3>
            <span className="text-[11px] text-gray-500">เรียงตามกำไรสุทธิ · กำไรคิดด้วย % ค่าธรรมเนียมของแต่ละช่องแยกกัน</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px]">
              <thead>
                <tr className="text-gray-500 border-b border-gray-200">
                  <th className="text-left py-2 pr-3">ช่องทาง</th>
                  <th className="text-right py-2 pr-3">ยอดขาย</th>
                  <th className="text-right py-2 pr-3">ค่าโฆษณา</th>
                  <th className="text-right py-2 pr-3">กำไรสุทธิ</th>
                  <th className="text-right py-2">ห่างจากจุดคุ้มทุน</th>
                </tr>
              </thead>
              <tbody>
                {[...channels].sort((a, b) => b.netProfit - a.netProfit).map(c => {
                  const sc = c.safety == null ? '#94a3b8' : c.safety >= 1.3 ? '#10B981' : c.safety >= 1 ? '#eab308' : '#ef4444'
                  return (
                    <tr key={c.platform} className="border-b border-gray-100 table-row-hover">
                      <td className="py-3 pr-3">
                        <span className="inline-flex items-center gap-1.5 font-bold text-gray-800">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: CHANNEL_COLOR[c.platform] }} />
                          {CHANNEL_NAME[c.platform] ?? c.platform}
                        </span>
                        {c.days < 7 && <span className="block text-[11px] text-amber-700">ข้อมูลมี {c.days}/7 วัน</span>}
                      </td>
                      <td className="py-3 pr-3 text-right">
                        <span className="text-lg font-black text-gray-900 leading-none">{formatCurrency(c.gmv)}</span>
                        <span className="block mt-1"><DeltaPill d={computeDelta(c.gmv, c.prevGmv, 'money', true)} good="up" /></span>
                      </td>
                      <td className="py-3 pr-3 text-right text-gray-600">{formatCurrency(c.adSpend)}</td>
                      <td className="py-3 pr-3 text-right">
                        <span className="text-lg font-black leading-none" style={{ color: c.netProfit >= 0 ? '#111827' : '#ef4444' }}>
                          {formatCurrency(c.netProfit)}
                        </span>
                        <span className="block mt-1"><DeltaPill d={computeDelta(c.netProfit, c.prevProfit, 'money', true)} good="up" /></span>
                      </td>
                      <td className="py-3 text-right">
                        <span className="text-lg font-black leading-none" style={{ color: sc }}>
                          {c.safety == null ? '—' : `${c.safety.toFixed(2)} เท่า`}
                        </span>
                        <span className="block text-[11px] text-gray-500 mt-0.5">คุ้มทุนที่ {c.breakEven.toFixed(2)} เท่า</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* หมายเหตุ — บอกข้อจำกัดตรง ๆ ดีกว่าให้ที่ประชุมเดาเอง */}
      <div className="text-[11px] text-gray-500 bg-soft border border-line rounded-lg px-3 py-2 leading-relaxed">
        ตารางนี้ไม่มีตัวเลข “คนเข้าชม/คนเห็นสินค้า” เพราะแต่ละช่องนับคนละแบบ (Shopee = เพจวิวร้าน ·
        Lazada = ผู้เข้าชม · TikTok = คนเห็นสินค้าในฟีด) เทียบข้ามช่องไม่ได้ — ดูแยกช่องได้ที่พาเนลด้านบน
        {view.shortDays && (
          <span className="block mt-1 text-amber-700">
            ⚠️ บางช่องซิงค์ข้อมูลไม่ครบ 7 วัน ตัวเลขในตารางจะต่ำกว่าความจริง
          </span>
        )}
      </div>
    </div>
  )
}
