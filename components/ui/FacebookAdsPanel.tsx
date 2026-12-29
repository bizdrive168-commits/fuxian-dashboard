'use client'
// หน้าวิเคราะห์แอด Facebook โดยเฉพาะ — แบ่ง 2 กล่องชัดเจน:
//   ① จากกระดานแอด (Ads Manager)  ② ยอดขายจริงจากบอท (กลุ่ม Telegram)
// กรองตามช่วงวันที่ที่เลือกด้านบน (client-side จาก snapshot รายวัน 90 วัน)
// snapshot มีครบทุกระดับ: บัญชี/แคมเปญ/ชุดโฆษณา/ตัวโฆษณา + breakdown อายุ-เพศ/แพลตฟอร์ม/จังหวัด/รายชั่วโมง
import { useState, useEffect, useMemo } from 'react'
import { ComposedChart, Bar, Line, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import {
  Megaphone, ShoppingCart, MessageCircle, Eye, Users, Coins, Package,
  MousePointerClick, PlayCircle, Heart, ShoppingBag, CreditCard, Clock3, MapPin,
} from 'lucide-react'
import { formatCurrency, formatNumber, formatCompact } from '@/lib/utils/formatCurrency'
import { useDateRange } from '@/lib/context/DateRangeContext'
import { selectedDateRange, periodLabel, DATE_RANGE_LABELS } from '@/lib/utils/dateRange'
import { OWN_COGS_PCT as FB_COGS_PCT, OWN_GIFT_PCT as FB_GIFT_PCT } from '@/lib/utils/ownCogs'

const tooltipStyle = { backgroundColor: '#1a1a1a', border: '1px solid #333', borderRadius: 8, color: '#fff', fontSize: 12 }
const FB = '#1877F2'

// ทุกแถว (ทุกระดับ) ใช้ชุด metric เดียวกัน — แถว breakdown เป็น sparse (field ค่า 0 ถูกตัดทิ้งฝั่ง sync)
interface Metrics {
  spend?: number; impressions?: number; clicks?: number; reach?: number; linkClicks?: number
  purchases?: number; adRevenue?: number; messaging?: number; videoViews?: number
  engagement?: number; landingViews?: number; addToCart?: number; checkout?: number
}
const METRIC_KEYS = [
  'spend', 'impressions', 'clicks', 'reach', 'linkClicks', 'purchases', 'adRevenue',
  'messaging', 'videoViews', 'engagement', 'landingViews', 'addToCart', 'checkout',
] as const
type Totals = Record<(typeof METRIC_KEYS)[number], number>

interface DailyRow extends Metrics { date: string; sales: number }
interface CampaignDailyRow extends Metrics { date: string; name: string; objective: string }
interface AdsetDailyRow extends Metrics { date: string; campaign: string; name: string }
interface AdDailyRow extends Metrics { date: string; campaign: string; adset: string; name: string }
interface DemoDailyRow extends Metrics { date: string; age: string; gender: string }
interface PlatformDailyRow extends Metrics { date: string; platform: string; position: string }
interface RegionDailyRow extends Metrics { date: string; region: string }
interface HourlyRow extends Metrics { hour: string }
interface CampaignMeta {
  name: string; status: string; objective: string
  dailyBudget: number | null; lifetimeBudget: number | null; startTime: string | null
}
interface Snapshot {
  adAccount: { id: string; name: string }
  daily: DailyRow[]
  campaignDaily: CampaignDailyRow[]
  adsetDaily?: AdsetDailyRow[]
  adDaily?: AdDailyRow[]
  demoDaily?: DemoDailyRow[]
  platformDaily?: PlatformDailyRow[]
  regionDaily?: RegionDailyRow[]
  hourly?: HourlyRow[]
  campaignMeta?: CampaignMeta[]
  adThumbs?: Record<string, string>   // ชื่อตัวโฆษณา → URL รูป creative (หมดอายุได้ sync รีเฟรชรายวัน)
  cumulative: number | null      // "ยอดขายสะสม" จากรายงาน = ทุกช่องทาง รายเดือน (ไม่ใช่ FB ล้วน)
  fbTotalAllTime?: number        // ยอด FB ล้วน รวมทุกวันที่บอทมีข้อมูล
  salesDays: string[]
  /** มีเมื่อยอดตั้งแต่วันที่ from มาจากระบบออเดอร์ (ออเดอร์เพจที่โพสต์ในกลุ่ม Telegram) — ดู lib/facebook/oms-sales.ts */
  salesSource?: { kind: 'oms'; from: string; through: string }
  windowDays: number
  adsError: string | null
}

function emptyTotals(): Totals {
  return Object.fromEntries(METRIC_KEYS.map(k => [k, 0])) as Totals
}
function addRow(t: Totals, r: Metrics) {
  for (const k of METRIC_KEYS) t[k] += (r[k] ?? 0)
  return t
}
function sumRows(rows: Metrics[]): Totals {
  return rows.reduce(addRow, emptyTotals())
}
// group แถวรายวันตาม key แล้วรวม metric ทุกตัว
function groupRows<T extends Metrics>(rows: T[], keyFn: (r: T) => string): (Totals & { key: string; first: T })[] {
  const m = new Map<string, Totals & { key: string; first: T }>()
  for (const r of rows) {
    const k = keyFn(r)
    let g = m.get(k)
    if (!g) { g = { ...emptyTotals(), key: k, first: r }; m.set(k, g) }
    addRow(g, r)
  }
  return Array.from(m.values()).sort((a, b) => b.spend - a.spend)
}

function Stat({ icon: Icon, label, value, sub, color }: { icon: any; label: string; value: string; sub?: string; color: string }) {
  return (
    <div className="rounded-xl bg-soft p-3 border border-line">
      <div className="flex items-center gap-2 mb-1.5">
        <span className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style={{ background: `${color}22` }}>
          <Icon size={15} style={{ color }} />
        </span>
        <span className="text-xs text-gray-500">{label}</span>
      </div>
      <div className="text-xl font-black text-gray-900 leading-none">{value}</div>
      {sub && <div className="text-[11px] text-gray-500 mt-1">{sub}</div>}
    </div>
  )
}

// ตัด prefix รก ๆ ออกจากชื่อแคมเปญ [23ADs] {Fuxian} [[TOF]] {{MUL}} → "TOF · MUL"
function shortName(name: string): string {
  const parts = name.match(/\[\[([^\]]+)\]\]|\{\{([^}]+)\}\}/g) || []
  const cleaned = parts.map(p => p.replace(/[[\]{}]/g, '')).join(' · ')
  return cleaned || name.replace(/\[[^\]]*\]|\{[^}]*\}/g, '').trim() || name
}

const GENDER_TH: Record<string, string> = { female: 'หญิง', male: 'ชาย', unknown: 'ไม่ระบุ' }
const PLATFORM_TH: Record<string, string> = {
  facebook: 'Facebook', instagram: 'Instagram', messenger: 'Messenger',
  audience_network: 'Audience Network', unknown: 'ไม่ระบุ',
}
const STATUS_TH: Record<string, { label: string; color: string }> = {
  ACTIVE: { label: 'เปิดอยู่', color: '#10B981' },
  PAUSED: { label: 'หยุดชั่วคราว', color: '#94a3b8' },
  ARCHIVED: { label: 'เก็บถาวร', color: '#94a3b8' },
  DELETED: { label: 'ลบแล้ว', color: '#94a3b8' },
  IN_PROCESS: { label: 'กำลังประมวลผล', color: '#eab308' },
  WITH_ISSUES: { label: 'มีปัญหา', color: '#ef4444' },
}

// ต้นทุนสินค้า % มาจาก lib/utils/ownCogs.ts (เจ้าของกำหนด ไม่ใช้เรตของ marketplace)
// เหลือ = ยอดขายจริง − ต้นทุน − ของแถม − ค่าแอด · ROAS คุ้มทุน = 1 ÷ (1 − ต้นทุน% − ของแถม%)
const FB_BREAKEVEN_ROAS = 1 / (1 - (FB_COGS_PCT + FB_GIFT_PCT) / 100)
const profitColor = (v: number) => (v >= 0 ? '#10B981' : '#ef4444')

function roasColor(roas: number): string {
  return roas >= 3 ? '#22c55e' : roas >= 1.5 ? '#eab308' : roas > 0 ? '#ef4444' : '#94a3b8'
}

// ตารางรวม metric หลัก ใช้ซ้ำได้ทุกระดับ (แคมเปญ/ชุดโฆษณา/ตัวโฆษณา)
function MetricTable({ title, rows, nameHeader, subOf, thumbOf, initialLimit = 10 }: {
  title: string
  rows: (Totals & { key: string })[]
  nameHeader: string
  subOf?: (r: any) => string
  thumbOf?: (r: any) => string | undefined
  initialLimit?: number
}) {
  const [showAll, setShowAll] = useState(false)
  const visible = showAll ? rows : rows.slice(0, initialLimit)
  if (rows.length === 0) return null
  return (
    <div className="glass-card p-4">
      <h3 className="text-sm font-bold text-gray-800 mb-3">{title} ({rows.length})</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-xs min-w-[720px]">
          <thead>
            <tr className="text-gray-500 border-b border-gray-200">
              <th className="text-left py-2 pr-3">{nameHeader}</th>
              <th className="text-right py-2 pr-3">ค่าแอด</th>
              <th className="text-right py-2 pr-3">ยอดเคลม</th>
              <th className="text-right py-2 pr-3">ROAS</th>
              <th className="text-right py-2 pr-3">ทักแชท</th>
              <th className="text-right py-2 pr-3">ซื้อ</th>
              <th className="text-right py-2 pr-3">คลิกลิงก์</th>
              <th className="text-right py-2">CPM</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((c, i) => {
              const roas = c.spend > 0 ? c.adRevenue / c.spend : 0
              const cpm = c.impressions > 0 ? c.spend / c.impressions * 1000 : 0
              return (
                <tr key={i} className="border-b border-gray-100 table-row-hover">
                  <td className="py-2 pr-3 text-gray-700 max-w-[260px]" title={c.key}>
                    <div className="flex items-center gap-2">
                      {thumbOf && thumbOf(c) && (
                        // รูป creative จาก fbcdn (ลิงก์มีอายุ) — โหลดไม่ได้ก็ซ่อนไปเฉยๆ
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={thumbOf(c)} alt="" loading="lazy"
                          className="w-10 h-10 rounded-lg object-cover border border-line shrink-0"
                          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }} />
                      )}
                      <div className="min-w-0">
                        <div className="font-medium truncate">{shortName(c.key)}</div>
                        {subOf && <div className="text-[10px] text-gray-400 truncate">{subOf(c)}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="py-2 pr-3 text-right text-gray-900">฿{formatCompact(c.spend)}</td>
                  <td className="py-2 pr-3 text-right text-gray-900">฿{formatCompact(c.adRevenue)}</td>
                  <td className="py-2 pr-3 text-right font-bold" style={{ color: roasColor(roas) }}>
                    {roas > 0 ? `${roas.toFixed(1)}x` : '—'}
                  </td>
                  <td className="py-2 pr-3 text-right text-gray-600">{formatNumber(c.messaging)}</td>
                  <td className="py-2 pr-3 text-right text-gray-600">{formatNumber(c.purchases)}</td>
                  <td className="py-2 pr-3 text-right text-gray-600">{formatNumber(c.linkClicks)}</td>
                  <td className="py-2 text-right text-gray-400">฿{formatCompact(cpm)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {rows.length > initialLimit && (
        <button onClick={() => setShowAll(s => !s)}
          className="mt-2 text-xs text-gray-500 hover:text-gray-800 underline">
          {showAll ? 'ย่อเหลือ 10 แถว' : `แสดงทั้งหมด ${rows.length} แถว`}
        </button>
      )}
    </div>
  )
}

/** onSnapshot: ส่ง snapshot ที่โหลดมาแล้วให้พ่อใช้ต่อ (ก้อน ~700KB อย่าให้ลูกอื่นโหลดซ้ำ) */
export function FacebookAdsPanel({ onSnapshot }: { onSnapshot?: (snap: any) => void } = {}) {
  const { range, customFrom, customTo } = useDateRange()
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [showAllCompare, setShowAllCompare] = useState(false)

  useEffect(() => {
    let alive = true
    fetch('/api/facebook').then(r => r.json()).then(j => {
      if (!alive) return
      setSnap(j.snapshot); setUpdatedAt(j.updatedAt ?? null); setLoading(false)
      onSnapshot?.(j.snapshot ?? null)
    }).catch(() => {
      if (!alive) return
      setLoading(false); onSnapshot?.(null)
    })
    return () => { alive = false }
  }, [])   // eslint-disable-line react-hooks/exhaustive-deps -- โหลดครั้งเดียวพอ

  // ── กรองตามช่วงวันที่ที่เลือก ──
  const view = useMemo(() => {
    if (!snap) return null
    const { from, to } = selectedDateRange(range, customFrom, customTo)
    const fromS = from.toISOString().slice(0, 10)
    const toS = to.toISOString().slice(0, 10)
    const inRange = (d: string) => d >= fromS && d <= toS

    // guard: snapshot รุ่นเก่าอาจยังไม่มีบางก้อน
    const salesDays = snap.salesDays ?? []
    const daily = (snap.daily ?? []).filter(d => inRange(d.date))
    const campRows = (snap.campaignDaily ?? []).filter(c => inRange(c.date))
    const adsetRows = (snap.adsetDaily ?? []).filter(c => inRange(c.date))
    const adRows = (snap.adDaily ?? []).filter(c => inRange(c.date))
    const demoRows = (snap.demoDaily ?? []).filter(c => inRange(c.date))
    const platformRows = (snap.platformDaily ?? []).filter(c => inRange(c.date))
    const regionRows = (snap.regionDaily ?? []).filter(c => inRange(c.date))

    const totals = sumRows(daily)
    const campaigns = groupRows(campRows, r => r.name)
    const adsets = groupRows(adsetRows, r => r.name)
    const ads = groupRows(adRows, r => r.name)
    const regions = groupRows(regionRows, r => r.region)
    const platforms = groupRows(platformRows, r => `${r.platform}|${r.position}`)

    // อายุ×เพศ → กราฟแท่ง: แกน X = ช่วงอายุ, แยกสีตามเพศ (ค่าแอด)
    const demoGroups = groupRows(demoRows, r => `${r.age}|${r.gender}`)
    const ages = Array.from(new Set(demoRows.map(r => r.age))).sort()
    const demoChart = ages.map(age => {
      const row: any = { age }
      for (const g of ['female', 'male', 'unknown']) {
        const grp = demoGroups.find(d => d.key === `${age}|${g}`)
        row[g] = grp ? Math.round(grp.spend) : 0
        row[`${g}Msg`] = grp ? grp.messaging : 0
        row[`${g}Pur`] = grp ? grp.purchases : 0
      }
      return row
    })

    const salesDaily = daily.filter(d => salesDays.includes(d.date)).map(d => ({ date: d.date, sales: d.sales }))
    const hasSales = salesDaily.length > 0

    // ตารางเทียบรายวัน: ยอดขายจริง (บอท) vs ยอดที่แอดเคลม vs ค่าแอด — วันล่าสุดอยู่บน
    // วันที่บอทยังไม่มีสรุปยอด → sales = null (โชว์ "—" ไม่ใช่ 0 จะได้ไม่หลอกว่าขายไม่ได้)
    const compareRows = daily
      .map(d => ({
        date: d.date,
        sales: salesDays.includes(d.date) ? d.sales : null,
        adRevenue: d.adRevenue ?? 0,
        spend: d.spend ?? 0,
      }))
      .filter(r => r.sales != null || r.spend > 0)
      .reverse()

    return { daily, totals, campaigns, adsets, ads, regions, platforms, demoChart, demoGroups, salesDaily, hasSales, compareRows, fromS, toS }
  }, [snap, range, customFrom, customTo])

  if (loading) return <div className="glass-card p-8 text-center text-sm text-gray-500">กำลังโหลดข้อมูลแอด...</div>
  if (!snap || !view) return (
    <div className="glass-card p-8 text-center text-sm text-gray-500">
      ยังไม่มีข้อมูลแอด Facebook — รอซิงค์รอบถัดไป (ทุกวัน 08:45)
    </div>
  )

  const t = view.totals
  const roas = t.spend > 0 ? t.adRevenue / t.spend : 0
  const costPerMsg = t.messaging > 0 ? t.spend / t.messaging : 0
  const costPerPurchase = t.purchases > 0 ? t.spend / t.purchases : 0
  const rangeLabel = periodLabel({ from: view.fromS, to: view.toS })
  const emptyRange = t.spend === 0 && view.daily.length === 0
  const campaignMeta = snap.campaignMeta ?? []
  const hourly = snap.hourly ?? []
  const hourlyChart = hourly
    .map(h => ({ hour: (h.hour || '').slice(0, 2), spend: Math.round(h.spend ?? 0), messaging: h.messaging ?? 0, purchases: h.purchases ?? 0 }))
    .sort((a, b) => a.hour.localeCompare(b.hour))

  // ต่อคำสั่งซื้อ — คิดต้นทุนแบบ Facebook: ต้นทุนสินค้า (COGS) + ค่าแอด เท่านั้น
  // ไม่มีค่าคอมมิชชั่น/ค่าธุรกรรมแพลตฟอร์ม (ต่างจาก Shopee/Lazada/TikTok)
  const cogsRate = FB_COGS_PCT / 100
  const giftRate = FB_GIFT_PCT / 100
  const aov = t.purchases > 0 ? t.adRevenue / t.purchases : 0
  const adPerOrder = t.purchases > 0 ? t.spend / t.purchases : 0
  const cogsPerOrder = aov * cogsRate
  const giftPerOrder = aov * giftRate
  const profitPerOrder = aov - cogsPerOrder - giftPerOrder - adPerOrder

  const compareVisible = showAllCompare ? view.compareRows : view.compareRows.slice(0, 10)
  const cmpTotals = view.compareRows.reduce((a, r) => ({
    sales: a.sales + (r.sales ?? 0), adRevenue: a.adRevenue + r.adRevenue, spend: a.spend + r.spend,
  }), { sales: 0, adRevenue: 0, spend: 0 })
  // กำไรหลังต้นทุน + ค่าแอด — นับเฉพาะวันที่มียอดขายจริง (วันที่ยังไม่มียอด เช่นวันนี้ ไม่เอาค่าแอดมาหักให้ติดลบหลอก)
  const pf = view.compareRows.filter(r => r.sales != null).reduce((a, r) => ({
    days: a.days + 1, sales: a.sales + (r.sales ?? 0), spend: a.spend + r.spend,
  }), { days: 0, sales: 0, spend: 0 })
  const pfCogs = pf.sales * cogsRate
  const pfGift = pf.sales * giftRate
  const pfLeft = pf.sales - pfCogs - pfGift - pf.spend
  const pfPct = pf.sales > 0 ? pfLeft / pf.sales * 100 : 0
  const pfRoas = pf.spend > 0 ? pf.sales / pf.spend : 0

  return (
    <div className="space-y-4">
      {/* ══ กล่อง ① กระดานแอด (Ads Manager) ══ */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="kicker" style={{ background: `linear-gradient(135deg, ${FB}, #3b5998)` }}>① กระดานแอด</span>
        <span className="text-xs text-gray-500">
          {snap.adAccount.name} · จาก Ads Manager · {rangeLabel}
        </span>
      </div>

      {snap.adsError && (
        <div className="text-xs bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-amber-700">
          ⚠️ รอบล่าสุดดึงค่าแอดไม่ครบ: {snap.adsError}
        </div>
      )}

      {/* สถานะแคมเปญปัจจุบัน (จาก Ads Manager ไม่ขึ้นกับช่วงวันที่) */}
      {campaignMeta.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {campaignMeta.map((c, i) => {
            const st = STATUS_TH[c.status] ?? { label: c.status, color: '#94a3b8' }
            return (
              <span key={i} className="inline-flex items-center gap-1.5 text-[11px] bg-soft border border-line rounded-full px-2.5 py-1"
                title={c.name}>
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: st.color }} />
                <span className="font-medium text-gray-700">{shortName(c.name)}</span>
                <span className="text-gray-400">
                  {st.label}{c.dailyBudget ? ` · งบ ฿${formatCompact(c.dailyBudget)}/วัน` : ''}
                </span>
              </span>
            )
          })}
        </div>
      )}

      {emptyRange ? (
        <div className="glass-card p-6 text-center text-sm text-gray-500">
          ช่วง &quot;{rangeLabel}&quot; ยังไม่มีข้อมูลแอด (เก็บย้อนหลังสูงสุด {snap.windowDays} วัน)
        </div>
      ) : (
      <>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Stat icon={Megaphone} label="ค่าโฆษณา" value={formatCurrency(t.spend)} color="#F97316" />
        <Stat icon={Coins} label="ยอดที่แอดเคลม" value={formatCurrency(t.adRevenue)}
          sub={`ROAS ${roas.toFixed(2)}x · Facebook เคลม`} color="#10B981" />
        <Stat icon={ShoppingCart} label="ซื้อ (แอดเคลม)" value={formatNumber(t.purchases)}
          sub={t.purchases > 0 ? `฿${formatCompact(costPerPurchase)}/ซื้อ` : ''} color="#1B3A8C" />
        <Stat icon={MessageCircle} label="ทักแชท" value={formatNumber(t.messaging)}
          sub={t.messaging > 0 ? `฿${formatCompact(costPerMsg)}/ทัก` : ''} color={FB} />
        <Stat icon={Eye} label="คนเห็น (Impressions)" value={formatCompact(t.impressions)}
          sub={t.reach > 0 ? `เข้าถึง ${formatCompact(t.reach)} คน*` : ''} color="#0EA5E9" />
        <Stat icon={Users} label="คลิก" value={formatNumber(t.clicks)}
          sub={t.impressions > 0 ? `CTR ${(t.clicks / t.impressions * 100).toFixed(2)}%` : ''} color="#a78bfa" />
      </div>

      {/* แถว 2: พฤติกรรมหลังเห็นแอด */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Stat icon={MousePointerClick} label="คลิกลิงก์" value={formatNumber(t.linkClicks)}
          sub={t.linkClicks > 0 ? `฿${formatCompact(t.spend / t.linkClicks)}/คลิก` : ''} color="#f59e0b" />
        <Stat icon={PlayCircle} label="ดูวิดีโอ" value={formatCompact(t.videoViews)} color="#ec4899" />
        <Stat icon={Heart} label="มีส่วนร่วม" value={formatCompact(t.engagement)}
          sub="ไลก์/คอมเมนต์/แชร์/คลิก" color="#ef4444" />
        <Stat icon={Eye} label="ถึงหน้าเว็บ (LPV)" value={formatNumber(t.landingViews)} color="#14b8a6" />
        <Stat icon={ShoppingBag} label="หยิบใส่ตะกร้า" value={formatNumber(t.addToCart)} color="#8b5cf6" />
        <Stat icon={CreditCard} label="เริ่มชำระเงิน" value={formatNumber(t.checkout)} color="#0891b2" />
      </div>

      <div className="text-[11px] text-gray-500 bg-soft border border-line rounded-lg px-3 py-2">
        💡 &quot;ยอดที่แอดเคลม&quot; = ยอดที่ Facebook เคลมจาก attribution (รวมคนเห็นแอดแล้วไปซื้อ + pixel ข้ามช่องทาง)
        มักสูงกว่ายอดจริง — ยอดขายจริงดูกล่อง ② ด้านล่าง
        {t.reach > 0 && <> · *การเข้าถึง = รวมรายวัน คนเดิมข้ามวันถูกนับซ้ำ</>}
      </div>

      {/* แถบต่อคำสั่งซื้อ — ต้นทุน Facebook = ต้นทุนสินค้า + ค่าแอด (ไม่มีค่าแพลตฟอร์ม) */}
      {t.purchases > 0 && (
        <div className="card p-4">
          <div className="flex items-center gap-2 mb-3 flex-wrap">
            <span className="kicker">ต่อคำสั่งซื้อ</span>
            <span className="text-xs text-gray-500">
              Facebook หักต้นทุนสินค้า {FB_COGS_PCT}% + ของแถม {FB_GIFT_PCT}% + ค่าแอด (ไม่มีค่าคอมฯ/ค่าธุรกรรม) · ฐานยอดที่แอดเคลม
            </span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            <div className="rounded-xl bg-soft p-3 border border-line">
              <div className="text-xs text-gray-500 mb-0.5">จำนวนคำสั่งซื้อ</div>
              <div className="text-2xl font-black text-gray-900 leading-none">{formatNumber(t.purchases)}</div>
              <div className="text-xs text-gray-500 mt-1">ยอดที่แอดเคลม</div>
            </div>
            <div className="rounded-xl bg-soft p-3 border border-line">
              <div className="text-xs text-gray-500 mb-0.5">ค่าเฉลี่ยต่อออเดอร์ (AOV)</div>
              <div className="text-2xl font-black leading-none" style={{ color: FB }}>{formatCurrency(aov)}</div>
              <div className="text-xs text-gray-500 mt-1">ยอดขาย ÷ จำนวนออเดอร์</div>
            </div>
            <div className="rounded-xl bg-soft p-3 border border-line">
              <div className="text-xs text-gray-500 mb-0.5">ต้นทุนสินค้า/ออเดอร์</div>
              <div className="text-2xl font-black leading-none" style={{ color: '#ef4444' }}>{formatCurrency(cogsPerOrder)}</div>
              <div className="text-xs text-gray-500 mt-1">{FB_COGS_PCT}% ของ AOV</div>
            </div>
            <div className="rounded-xl bg-soft p-3 border border-line">
              <div className="text-xs text-gray-500 mb-0.5">ของแถม/ออเดอร์</div>
              <div className="text-2xl font-black leading-none" style={{ color: '#7E22CE' }}>{formatCurrency(giftPerOrder)}</div>
              <div className="text-xs text-gray-500 mt-1">{FB_GIFT_PCT}% ของ AOV</div>
            </div>
            <div className="rounded-xl bg-soft p-3 border border-line">
              <div className="text-xs text-gray-500 mb-0.5">ค่าแอด/ออเดอร์</div>
              <div className="text-2xl font-black leading-none" style={{ color: '#F97316' }}>{formatCurrency(adPerOrder)}</div>
              <div className="text-xs text-gray-500 mt-1">ค่าแอด ÷ จำนวนออเดอร์</div>
            </div>
            <div className="rounded-xl bg-soft p-3 border border-line">
              <div className="text-xs text-gray-500 mb-0.5">กำไรสุทธิ/ออเดอร์</div>
              <div className="text-2xl font-black leading-none"
                style={{ color: profitPerOrder >= 0 ? '#10B981' : '#ef4444' }}>{formatCurrency(profitPerOrder)}</div>
              <div className="text-xs text-gray-500 mt-1">หลังหักต้นทุน + ของแถม + ค่าแอด</div>
            </div>
          </div>
        </div>
      )}
      </>
      )}

      {/* ══ กล่อง ② ยอดขายจริง: ระบบออเดอร์ (ตั้งแต่ 22 ต.ค. 69) / บอทสรุปยอด (ก่อนหน้า) ══ */}
      <div className="flex items-center gap-2 flex-wrap pt-2">
        <span className="kicker" style={{ background: 'linear-gradient(135deg, #10B981, #059669)' }}>② ยอดขายจริง</span>
        <span className="text-xs text-gray-500">
          {snap.salesSource
            ? <>ตั้งแต่ {snap.salesSource.from} นับจากออเดอร์เพจในระบบออเดอร์ (ที่แอดมินโพสต์ในกลุ่ม Telegram) · ก่อนหน้านั้นจากสรุปยอดของบอท</>
            : <>นับจากสรุปยอดที่บอทส่งให้ในกลุ่ม Telegram</>}
          {' '}· ไม่ใช่ยอดที่แอดเคลม · {rangeLabel}
        </span>
      </div>
      {snap.salesSource && (
        // ตรวจ 3 พ.ย. 69: ช่วง 22–31 ต.ค. ระบบออเดอร์มียอดเพจ FB+LINE แค่ ~69% ของชีตที่ทีมกรอก (ช่วงที่ยังใช้ GoSell ตรงกัน 100%)
        // = ออเดอร์บางส่วนไม่ได้ถูกโพสต์ในกลุ่ม Telegram · ลบป้ายนี้เมื่อทีมยืนยันว่าออเดอร์เข้าระบบครบแล้ว
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          ⚠️ <b>ยอดจากระบบออเดอร์อาจยังไม่ครบ</b> — เทียบกับชีตที่ทีมกรอกช่วง 22–31 ต.ค. ระบบเก็บได้ราว 69% ของยอดจริง
          (ออเดอร์บางส่วนไม่ได้โพสต์ในกลุ่ม Telegram) · ROAS จริงและกำไรด้านล่างจึงอาจต่ำกว่าความจริง ใช้ประกอบการตัดสินใจลดงบด้วยความระวัง
        </div>
      )}

      {/* แถบกำไร: ยอดขายจริง − ต้นทุน − ค่าแอด */}
      {pf.days > 0 && (
        <div className="card p-4">
          <div className="flex items-center gap-2 mb-3 flex-wrap">
            <span className="kicker" style={{ background: 'linear-gradient(135deg, #10B981, #059669)' }}>เหลือหลังต้นทุน + ของแถม + ค่าแอด</span>
            <span className="text-xs text-gray-500">
              ยอดขายจริง − ต้นทุนสินค้า {FB_COGS_PCT}% − ของแถม {FB_GIFT_PCT}% − ค่าแอด · {pf.days} วันที่มียอดขาย · ยังไม่หักค่าส่ง/ค่า COD/ค่าแพ็ก/เงินเดือนแอดมิน
            </span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="rounded-xl bg-soft p-3 border border-line">
              <div className="text-xs text-gray-500 mb-0.5">ยอดขายจริง</div>
              <div className="text-2xl font-black leading-none" style={{ color: FB }}>{formatCurrency(pf.sales)}</div>
              <div className="text-xs text-gray-500 mt-1">ออเดอร์เพจในระบบ</div>
            </div>
            <div className="rounded-xl bg-soft p-3 border border-line">
              <div className="text-xs text-gray-500 mb-0.5">− ต้นทุนสินค้า {FB_COGS_PCT}%</div>
              <div className="text-2xl font-black leading-none" style={{ color: '#ef4444' }}>{formatCurrency(pfCogs)}</div>
              <div className="text-xs text-gray-500 mt-1">{FB_COGS_PCT}% ของยอดขายจริง</div>
            </div>
            <div className="rounded-xl bg-soft p-3 border border-line">
              <div className="text-xs text-gray-500 mb-0.5">− ของแถม {FB_GIFT_PCT}%</div>
              <div className="text-2xl font-black leading-none" style={{ color: '#7E22CE' }}>{formatCurrency(pfGift)}</div>
              <div className="text-xs text-gray-500 mt-1">{FB_GIFT_PCT}% ของยอดขายจริง</div>
            </div>
            <div className="rounded-xl bg-soft p-3 border border-line">
              <div className="text-xs text-gray-500 mb-0.5">− ค่าแอด</div>
              <div className="text-2xl font-black leading-none" style={{ color: '#F97316' }}>{formatCurrency(pf.spend)}</div>
              <div className="text-xs text-gray-500 mt-1">
                {pf.sales > 0 ? `${(pf.spend / pf.sales * 100).toFixed(0)}% ของยอดขาย` : ''}
              </div>
            </div>
            <div className="rounded-xl p-3 border-2" style={{ borderColor: profitColor(pfLeft), background: pfLeft >= 0 ? '#ecfdf5' : '#fef2f2' }}>
              <div className="text-xs text-gray-600 mb-0.5 font-semibold">= เหลือ</div>
              <div className="text-2xl font-black leading-none" style={{ color: profitColor(pfLeft) }}>{formatCurrency(pfLeft)}</div>
              <div className="text-xs mt-1" style={{ color: profitColor(pfLeft) }}>
                {pfPct.toFixed(1)}% ของยอดขาย · ROAS จริง {pfRoas.toFixed(2)}x (คุ้มทุน {FB_BREAKEVEN_ROAS.toFixed(2)}x)
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ตารางเทียบรายวัน: ยอดจริง vs ยอดที่แอดเคลม vs ค่าแอด */}
      {view.compareRows.length > 0 && (
        <div className="glass-card p-4">
          <h3 className="text-sm font-bold text-gray-800 mb-1">เทียบรายวัน: ยอดขายจริง vs ยอดที่แอดเคลม vs ค่าแอด · เหลือหลังต้นทุน {FB_COGS_PCT}% + ของแถม {FB_GIFT_PCT}%</h3>
          <p className="text-xs text-gray-500 mb-3">
            💬 &quot;ยอดขายจริง&quot; = ยอดออเดอร์เพจจากระบบออเดอร์{snap.salesSource ? ` (ตั้งแต่ ${snap.salesSource.from})` : ''} หรือสรุปยอดของบอทในวันก่อนหน้า
            (&quot;—&quot; = ไม่มีข้อมูลวันนั้น) · &quot;ยอดที่แอดเคลม&quot; = Facebook เคลมเองจาก attribution
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[900px]">
              <thead>
                <tr className="text-gray-500 border-b border-gray-200">
                  <th className="text-left py-2 pr-3">วันที่</th>
                  <th className="text-right py-2 pr-3">ยอดขายจริง</th>
                  <th className="text-right py-2 pr-3">ยอดที่แอดเคลม</th>
                  <th className="text-right py-2 pr-3">ค่าแอด</th>
                  <th className="text-right py-2 pr-3">ROAS จริง</th>
                  <th className="text-right py-2 pr-3">ROAS เคลม</th>
                  <th className="text-right py-2 pr-3 border-l border-gray-200 pl-3">ต้นทุน {FB_COGS_PCT}%</th>
                  <th className="text-right py-2 pr-3">ของแถม {FB_GIFT_PCT}%</th>
                  <th className="text-right py-2 pr-3">เหลือ</th>
                  <th className="text-right py-2">% เหลือ</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-gray-200 bg-soft font-bold">
                  <td className="py-2 pr-3 text-gray-800">รวมช่วงนี้</td>
                  <td className="py-2 pr-3 text-right" style={{ color: '#10B981' }}>{formatCurrency(cmpTotals.sales)}</td>
                  <td className="py-2 pr-3 text-right text-gray-700">{formatCurrency(cmpTotals.adRevenue)}</td>
                  <td className="py-2 pr-3 text-right" style={{ color: '#F97316' }}>{formatCurrency(cmpTotals.spend)}</td>
                  <td className="py-2 pr-3 text-right" style={{ color: roasColor(cmpTotals.spend > 0 ? cmpTotals.sales / cmpTotals.spend : 0) }}>
                    {cmpTotals.spend > 0 && cmpTotals.sales > 0 ? `${(cmpTotals.sales / cmpTotals.spend).toFixed(2)}x` : '—'}
                  </td>
                  <td className="py-2 pr-3 text-right text-gray-500">
                    {cmpTotals.spend > 0 ? `${(cmpTotals.adRevenue / cmpTotals.spend).toFixed(2)}x` : '—'}
                  </td>
                  <td className="py-2 pr-3 pl-3 text-right border-l border-gray-200" style={{ color: '#ef4444' }}>
                    {pf.days > 0 ? formatCurrency(pfCogs) : '—'}
                  </td>
                  <td className="py-2 pr-3 text-right" style={{ color: '#7E22CE' }}>
                    {pf.days > 0 ? formatCurrency(pfGift) : '—'}
                  </td>
                  <td className="py-2 pr-3 text-right" style={{ color: pf.days > 0 ? profitColor(pfLeft) : '#94a3b8' }}>
                    {pf.days > 0 ? formatCurrency(pfLeft) : '—'}
                  </td>
                  <td className="py-2 text-right" style={{ color: pf.days > 0 ? profitColor(pfLeft) : '#94a3b8' }}>
                    {pf.days > 0 ? `${pfPct.toFixed(1)}%` : '—'}
                  </td>
                </tr>
                {compareVisible.map((r, i) => {
                  const roasReal = r.sales != null && r.spend > 0 ? r.sales / r.spend : null
                  const roasClaim = r.spend > 0 ? r.adRevenue / r.spend : null
                  const cogs = r.sales != null ? r.sales * cogsRate : null
                  const gift = r.sales != null ? r.sales * giftRate : null
                  const left = r.sales != null ? r.sales - (cogs ?? 0) - (gift ?? 0) - r.spend : null
                  const leftPct = left != null && r.sales ? left / r.sales * 100 : null
                  return (
                    <tr key={i} className="border-b border-gray-100 table-row-hover">
                      <td className="py-2 pr-3 text-gray-700">{r.date}</td>
                      <td className="py-2 pr-3 text-right font-medium"
                        style={{ color: r.sales != null ? '#10B981' : '#94a3b8' }}>
                        {r.sales != null ? formatCurrency(r.sales) : '—'}
                      </td>
                      <td className="py-2 pr-3 text-right text-gray-600">{formatCurrency(r.adRevenue)}</td>
                      <td className="py-2 pr-3 text-right text-gray-600">{formatCurrency(r.spend)}</td>
                      <td className="py-2 pr-3 text-right font-bold"
                        style={{ color: roasReal != null ? roasColor(roasReal) : '#94a3b8' }}>
                        {roasReal != null ? `${roasReal.toFixed(2)}x` : '—'}
                      </td>
                      <td className="py-2 pr-3 text-right text-gray-500">
                        {roasClaim != null ? `${roasClaim.toFixed(2)}x` : '—'}
                      </td>
                      <td className="py-2 pr-3 pl-3 text-right text-gray-600 border-l border-gray-100">
                        {cogs != null ? formatCurrency(cogs) : '—'}
                      </td>
                      <td className="py-2 pr-3 text-right text-gray-600">
                        {gift != null ? formatCurrency(gift) : '—'}
                      </td>
                      <td className="py-2 pr-3 text-right font-bold" style={{ color: left != null ? profitColor(left) : '#94a3b8' }}>
                        {left != null ? formatCurrency(left) : '—'}
                      </td>
                      <td className="py-2 text-right" style={{ color: left != null ? profitColor(left) : '#94a3b8' }}>
                        {leftPct != null ? `${leftPct.toFixed(0)}%` : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {view.compareRows.length > 10 && (
            <button onClick={() => setShowAllCompare(s => !s)}
              className="mt-2 text-xs text-gray-500 hover:text-gray-800 underline">
              {showAllCompare ? 'ย่อเหลือ 10 วัน' : `แสดงทั้งหมด ${view.compareRows.length} วัน`}
            </button>
          )}
        </div>
      )}

      {view.hasSales ? (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <div className="glass-card p-5 flex flex-col justify-center">
            <div className="text-xs text-gray-500 mb-1">
              ยอดขาย FB สะสมทั้งหมด{(snap.salesDays?.length ?? 0) > 0 ? ` (ตั้งแต่ ${snap.salesDays[0]})` : ''}
            </div>
            <div className="text-3xl font-black leading-none" style={{ color: FB }}>
              {snap.fbTotalAllTime != null ? formatCurrency(snap.fbTotalAllTime)
                : snap.cumulative != null ? formatCurrency(snap.cumulative) : '—'}
            </div>
            <div className="mt-4 pt-4 border-t border-gray-100">
              <div className="text-xs text-gray-500 mb-1">รวมช่วง &quot;{rangeLabel}&quot; ({view.salesDaily.length} วัน)</div>
              <div className="text-xl font-black text-gray-900">
                {formatCurrency(view.salesDaily.reduce((s, d) => s + d.sales, 0))}
              </div>
            </div>
          </div>
          <div className="glass-card p-4 xl:col-span-2">
            <h3 className="text-sm font-bold text-gray-800 mb-3">ยอดขาย Facebook จริง รายวัน</h3>
            <ResponsiveContainer width="100%" height={200}>
              <ComposedChart data={view.salesDaily} margin={{ top: 5, right: 10, bottom: 5, left: 0 }}>
                <defs>
                  <linearGradient id="fbSalesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={FB} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={FB} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#DFE7F3" />
                <XAxis dataKey="date" tick={{ fill: '#526071', fontSize: 11 }} axisLine={false} tickLine={false}
                  tickFormatter={(d: string) => d.slice(5)} />
                <YAxis tick={{ fill: '#526071', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => formatCompact(v)} />
                <Tooltip contentStyle={tooltipStyle}
                  formatter={(v: any) => [`฿${formatCompact(Number(v ?? 0))}`, 'ยอดขายจริง'] as [string, string]}
                  labelFormatter={(d) => `วันที่ ${d}`} />
                <Area type="monotone" dataKey="sales" stroke={FB} strokeWidth={2} fill="url(#fbSalesGrad)" name="ยอดขายจริง" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : (
        <div className="glass-card p-6 text-center">
          <Package size={28} className="mx-auto text-gray-300 mb-2" />
          <div className="text-sm font-medium text-gray-700 mb-1">ยังไม่มียอดขายจริงในช่วงนี้</div>
          <div className="text-xs text-gray-500 max-w-md mx-auto">
            ตั้งแต่ 22 ต.ค. 69 ยอดมาจากออเดอร์เพจที่แอดมินโพสต์ในกลุ่ม Telegram (ระบบออเดอร์) เข้าเองทุกวัน
            ช่วงก่อนหน้านั้นมาจากข้อความสรุปยอดที่บอทอ่านได้เท่านั้น
          </div>
        </div>
      )}

      {!emptyRange && (
      <>
      {/* ══ กล่อง ③ เจาะลึกกระดานแอด ══ */}
      <div className="flex items-center gap-2 flex-wrap pt-2">
        <span className="kicker" style={{ background: `linear-gradient(135deg, ${FB}, #3b5998)` }}>③ เจาะลึกแอด</span>
        <span className="text-xs text-gray-500">
          รายแคมเปญ/ชุดโฆษณา/ตัวโฆษณา + กลุ่มเป้าหมาย · {rangeLabel}
        </span>
      </div>

      {/* กราฟค่าแอด vs ยอดที่แอดเคลม รายวัน */}
      <div className="glass-card p-4">
        <h3 className="text-sm font-bold text-gray-800 mb-1">ค่าแอด vs ยอดที่แอดเคลม รายวัน</h3>
        <p className="text-xs text-gray-500 mb-3">แท่งส้ม = ค่าแอด · เส้นเขียว = ยอดที่แอดเคลม</p>
        <ResponsiveContainer width="100%" height={230}>
          <ComposedChart data={view.daily} margin={{ top: 5, right: 10, bottom: 5, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#DFE7F3" />
            <XAxis dataKey="date" tick={{ fill: '#526071', fontSize: 11 }} axisLine={false} tickLine={false}
              tickFormatter={(d: string) => d.slice(5)} />
            <YAxis tick={{ fill: '#526071', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => formatCompact(v)} />
            <Tooltip contentStyle={tooltipStyle}
              formatter={(v: any, n: any) => [`฿${formatCompact(Number(v ?? 0))}`, n] as [string, string]}
              labelFormatter={(d) => `วันที่ ${d}`} />
            <Legend wrapperStyle={{ fontSize: 12, color: '#526071' }} />
            <Bar dataKey="spend" fill="#F97316" name="ค่าแอด" radius={[3, 3, 0, 0]} maxBarSize={22} />
            <Line type="monotone" dataKey="adRevenue" stroke="#10B981" strokeWidth={2} dot={false} name="ยอดที่แอดเคลม" />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* ตาราง 3 ระดับ: แคมเปญ → ชุดโฆษณา → ตัวโฆษณา */}
      <MetricTable title="แคมเปญทั้งหมด" rows={view.campaigns} nameHeader="แคมเปญ" />
      <MetricTable title="ชุดโฆษณา (Ad set)" rows={view.adsets} nameHeader="ชุดโฆษณา"
        subOf={(r) => shortName(r.first.campaign)} />
      <MetricTable title="ตัวโฆษณา (Ad) — top 30 ตามค่าแอด" rows={view.ads} nameHeader="ตัวโฆษณา"
        subOf={(r) => `${shortName(r.first.campaign)} › ${shortName(r.first.adset)}`}
        thumbOf={(r) => snap.adThumbs?.[r.key]} />

      {/* Breakdown: อายุ×เพศ + แพลตฟอร์ม/ตำแหน่ง */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {view.demoChart.length > 0 && (
          <div className="glass-card p-4">
            <h3 className="text-sm font-bold text-gray-800 mb-1">ค่าแอดตามอายุ × เพศ</h3>
            <p className="text-xs text-gray-500 mb-3">ใครเห็นแอดเราแล้วแพงสุด — ฟ้า = หญิง · น้ำเงินเข้ม = ชาย · เทา = ไม่ระบุ</p>
            <ResponsiveContainer width="100%" height={220}>
              <ComposedChart data={view.demoChart} margin={{ top: 5, right: 10, bottom: 5, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#DFE7F3" />
                <XAxis dataKey="age" tick={{ fill: '#526071', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#526071', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => formatCompact(v)} />
                <Tooltip contentStyle={tooltipStyle}
                  formatter={(v: any, n: any) => [`฿${formatCompact(Number(v ?? 0))}`, GENDER_TH[String(n)] ?? n] as [string, string]}
                  labelFormatter={(a) => `อายุ ${a}`} />
                <Legend wrapperStyle={{ fontSize: 12, color: '#526071' }}
                  formatter={(v: string) => GENDER_TH[v] ?? v} />
                <Bar dataKey="female" stackId="g" fill="#38bdf8" name="female" />
                <Bar dataKey="male" stackId="g" fill="#1B3A8C" name="male" />
                <Bar dataKey="unknown" stackId="g" fill="#94a3b8" name="unknown" radius={[3, 3, 0, 0]} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}

        {view.platforms.length > 0 && (
          <div className="glass-card p-4">
            <h3 className="text-sm font-bold text-gray-800 mb-3">แพลตฟอร์ม / ตำแหน่งที่แอดโชว์</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-gray-500 border-b border-gray-200">
                    <th className="text-left py-2 pr-3">ตำแหน่ง</th>
                    <th className="text-right py-2 pr-3">ค่าแอด</th>
                    <th className="text-right py-2 pr-3">ทักแชท</th>
                    <th className="text-right py-2 pr-3">ซื้อ</th>
                    <th className="text-right py-2">CPM</th>
                  </tr>
                </thead>
                <tbody>
                  {view.platforms.slice(0, 12).map((p, i) => {
                    const [platform, position] = p.key.split('|')
                    const cpm = p.impressions > 0 ? p.spend / p.impressions * 1000 : 0
                    return (
                      <tr key={i} className="border-b border-gray-100 table-row-hover">
                        <td className="py-2 pr-3 text-gray-700">
                          <span className="font-medium">{PLATFORM_TH[platform] ?? platform}</span>
                          <span className="text-gray-400"> · {(position || '').replace(/_/g, ' ')}</span>
                        </td>
                        <td className="py-2 pr-3 text-right text-gray-900">฿{formatCompact(p.spend)}</td>
                        <td className="py-2 pr-3 text-right text-gray-600">{formatNumber(p.messaging)}</td>
                        <td className="py-2 pr-3 text-right text-gray-600">{formatNumber(p.purchases)}</td>
                        <td className="py-2 text-right text-gray-400">฿{formatCompact(cpm)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Breakdown: จังหวัด + รายชั่วโมง */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {view.regions.length > 0 && (
          <div className="glass-card p-4">
            <div className="flex items-center gap-1.5 mb-3">
              <MapPin size={14} className="text-gray-400" />
              <h3 className="text-sm font-bold text-gray-800">จังหวัดที่แอดถึง (top {view.regions.length} ตามค่าแอด)</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-gray-500 border-b border-gray-200">
                    <th className="text-left py-2 pr-3">จังหวัด</th>
                    <th className="text-right py-2 pr-3">ค่าแอด</th>
                    <th className="text-right py-2 pr-3">ทักแชท</th>
                    <th className="text-right py-2 pr-3">ซื้อ</th>
                    <th className="text-right py-2">ยอดเคลม</th>
                  </tr>
                </thead>
                <tbody>
                  {view.regions.map((r, i) => (
                    <tr key={i} className="border-b border-gray-100 table-row-hover">
                      <td className="py-2 pr-3 text-gray-700 font-medium">{r.key}</td>
                      <td className="py-2 pr-3 text-right text-gray-900">฿{formatCompact(r.spend)}</td>
                      <td className="py-2 pr-3 text-right text-gray-600">{formatNumber(r.messaging)}</td>
                      <td className="py-2 pr-3 text-right text-gray-600">{formatNumber(r.purchases)}</td>
                      <td className="py-2 text-right text-gray-600">฿{formatCompact(r.adRevenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {hourlyChart.length > 0 && (
          <div className="glass-card p-4">
            <div className="flex items-center gap-1.5 mb-1">
              <Clock3 size={14} className="text-gray-400" />
              <h3 className="text-sm font-bold text-gray-800">ช่วงเวลาไหนแอดทำงาน</h3>
            </div>
            <p className="text-xs text-gray-500 mb-3">
              รวม 30 วันล่าสุด (ไม่ขึ้นกับช่วงวันที่ด้านบน) · แท่ง = ค่าแอด · เส้น = ทักแชท
            </p>
            <ResponsiveContainer width="100%" height={220}>
              <ComposedChart data={hourlyChart} margin={{ top: 5, right: 10, bottom: 5, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#DFE7F3" />
                <XAxis dataKey="hour" tick={{ fill: '#526071', fontSize: 10 }} axisLine={false} tickLine={false}
                  tickFormatter={(h: string) => `${h}:00`} />
                <YAxis yAxisId="spend" tick={{ fill: '#526071', fontSize: 11 }} axisLine={false} tickLine={false}
                  tickFormatter={v => formatCompact(v)} />
                <YAxis yAxisId="msg" orientation="right" tick={{ fill: '#526071', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle}
                  formatter={(v: any, n: any) =>
                    [n === 'ค่าแอด' ? `฿${formatCompact(Number(v ?? 0))}` : formatNumber(Number(v ?? 0)), n] as [string, string]}
                  labelFormatter={(h) => `ช่วง ${h}:00 - ${h}:59`} />
                <Legend wrapperStyle={{ fontSize: 12, color: '#526071' }} />
                <Bar yAxisId="spend" dataKey="spend" fill="#F97316" name="ค่าแอด" radius={[3, 3, 0, 0]} maxBarSize={14} />
                <Line yAxisId="msg" type="monotone" dataKey="messaging" stroke={FB} strokeWidth={2} dot={false} name="ทักแชท" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
      </>
      )}

      {updatedAt && (
        <div className="text-[11px] text-gray-400 text-right">
          อัพเดตล่าสุด {new Date(updatedAt).toLocaleString('th-TH')}
        </div>
      )}
    </div>
  )
}
