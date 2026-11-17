'use client'
// Section "คนเข้าชม & ความสนใจสินค้า" — funnel เห็น→คลิก→ซื้อ, กราฟเข้าชมรายวัน,
// อันดับสินค้าที่คนเข้าดูมากสุด (ใช้ l30dImpressions จาก Seller Center ถ้ามี ไม่งั้น fallback ยอดจากแอด)
import { useState, useEffect, useMemo } from 'react'
import { ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { Eye, MousePointerClick, ShoppingCart, Package, TrendingUp, TrendingDown } from 'lucide-react'
import { formatNumber, formatCompact } from '@/lib/utils/formatCurrency'

interface TrafficKpis {
  impressions: number
  clicks: number
  orders: number
}

interface TrafficDaily {
  date: string
  impressions: number
  clicks: number
}

export interface TrafficProduct {
  id: number | string
  itemName: string
  itemImage?: string | null
  gmv?: number
  orders?: number
  unitsSold?: number
  impressions?: number
  clicks?: number
  rawDataJson?: string | null
}

interface Props {
  kpis: TrafficKpis | null
  daily: TrafficDaily[]
  products: TrafficProduct[]
  period?: string
  hideProducts?: boolean
  loading?: boolean
}

const tooltipStyle = { backgroundColor: '#1a1a1a', border: '1px solid #333', borderRadius: 8, color: '#fff', fontSize: 12 }

// ดึงยอดเข้าชมสินค้า: ใช้ยอดจริง 30 วันจาก Seller Center ก่อน ไม่มีค่อยใช้ยอดจากแอด
// รูปสินค้าอยู่ใน rawDataJson.imageUrl (ตารางไม่มีคอลัมน์รูป)
function productViews(p: TrafficProduct): { views: number; conv: number | null; fromL30d: boolean; image: string | null } {
  let raw: any = null
  try {
    if (p.rawDataJson) raw = JSON.parse(p.rawDataJson)
  } catch { /* rawDataJson เพี้ยน — ใช้ fallback */ }
  const image = p.itemImage ?? raw?.imageUrl ?? null
  if ((raw?.l30dImpressions ?? 0) > 0) {
    return { views: raw.l30dImpressions, conv: raw.l30dConversion ?? null, fromL30d: true, image }
  }
  const views = p.impressions ?? 0
  const conv = (p.clicks ?? 0) > 0 && (p.orders ?? 0) > 0
    ? (p.orders! / p.clicks!) * 100
    : null
  return { views, conv, fromL30d: false, image }
}

function convBadge(conv: number | null) {
  if (conv == null) return null
  const tone = conv >= 5
    ? { bg: 'bg-green-100', text: 'text-green-700' }
    : conv >= 2
      ? { bg: 'bg-amber-100', text: 'text-amber-700' }
      : { bg: 'bg-gray-100', text: 'text-gray-600' }
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${tone.bg} ${tone.text}`}>
      <ShoppingCart size={10} /> ซื้อ {conv.toFixed(1)}%
    </span>
  )
}

export function TrafficPanel({ kpis, daily, products, loading, period, hideProducts }: Props) {
  // ให้แถบ funnel/อันดับสินค้า ค่อยๆ ยืดตอนโหลดเสร็จ (ลูกเล่นอ่านง่าย ไม่หวือหวา)
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 60)
    return () => clearTimeout(t)
  }, [])

  const impressions = kpis?.impressions ?? 0
  const clicks = kpis?.clicks ?? 0
  const orders = kpis?.orders ?? 0

  const steps = [
    { label: 'คนเห็นสินค้า / เข้าชม', value: impressions, color: '#93C5FD', icon: Eye },
    { label: 'กดเข้าดูสินค้า', value: clicks, color: '#2a52b8', icon: MousePointerClick },
    { label: 'สั่งซื้อจริง', value: orders, color: '#1B3A8C', icon: ShoppingCart },
  ]
  const maxStep = Math.max(steps[0].value, 1)

  // "ทุก 1,000 คนที่เห็น..." — แปลตัวเลขเป็นภาษาคน
  const per1kClicks = impressions > 0 ? (clicks / impressions) * 1000 : 0
  const per1kOrders = impressions > 0 ? (orders / impressions) * 1000 : 0

  // รวมข้ามช่องทางให้เหลือแถวเดียวต่อวัน (โหมด "รวมทุกช่องทาง" ส่งมาหลายแถว/วัน)
  const dailyAgg = useMemo(() => {
    const map = new Map<string, TrafficDaily>()
    for (const d of daily) {
      const cur = map.get(d.date)
      if (cur) {
        cur.impressions += d.impressions ?? 0
        cur.clicks += d.clicks ?? 0
      } else {
        map.set(d.date, { date: d.date, impressions: d.impressions ?? 0, clicks: d.clicks ?? 0 })
      }
    }
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date))
  }, [daily])

  // เทรนด์: เทียบครึ่งหลัง vs ครึ่งแรกของช่วงที่เลือก
  const trend = useMemo(() => {
    const days = dailyAgg.filter(d => d.impressions > 0 || d.clicks > 0)
    if (days.length < 4) return null
    const mid = Math.floor(days.length / 2)
    const first = days.slice(0, mid).reduce((s, d) => s + d.impressions, 0)
    const second = days.slice(mid).reduce((s, d) => s + d.impressions, 0)
    if (first <= 0) return null
    return ((second - first) / first) * 100
  }, [dailyAgg])

  const hasDaily = dailyAgg.some(d => d.impressions > 0 || d.clicks > 0)

  // จัดอันดับตามยอดวิวถ้ามีข้อมูล — ช่องทางที่ยังไม่มีวิวรายสินค้า (TikTok/Lazada) เรียงตามยอดขายแทน
  const { ranked, mode } = useMemo(() => {
    const enriched = products.map(p => ({
      ...p, ...productViews(p), sold: p.unitsSold ?? p.orders ?? 0,
    }))
    const byViews = enriched.filter(p => p.views > 0).sort((a, b) => b.views - a.views).slice(0, 6)
    if (byViews.length > 0) return { ranked: byViews, mode: 'views' as const }
    const bySold = enriched.filter(p => (p.sold ?? 0) > 0).sort((a, b) => (b.sold ?? 0) - (a.sold ?? 0)).slice(0, 6)
    return { ranked: bySold, mode: 'sold' as const }
  }, [products])
  const metricOf = (p: typeof ranked[number]) => (mode === 'views' ? p.views : (p.sold ?? 0))
  const maxViews = Math.max(metricOf(ranked[0] ?? ({} as any)) || 0, 1)
  const anyL30d = ranked.some(p => p.fromL30d)

  const rankTone = (i: number) =>
    i === 0 ? { bg: '#F4C20F', text: '#111827' }
    : i === 1 ? { bg: '#CBD5E1', text: '#1e293b' }
    : i === 2 ? { bg: '#FDBA74', text: '#7c2d12' }
    : { bg: '#EEF3FC', text: '#1B3A8C' }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <span className="kicker">คนเข้าชม & ความสนใจสินค้า</span>
        <span className="text-xs text-gray-500">มีคนมาดูเท่าไหร่ แล้วกลายเป็นออเดอร์กี่คน</span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        {/* Funnel: เห็น → กด → ซื้อ */}
        <div className="xl:col-span-2 glass-card p-5">
          <h3 className="text-sm font-bold text-gray-800">เส้นทางลูกค้า</h3>
          <p className="text-xs text-gray-500 mb-4">{period} · จากคนผ่านมาเห็น จนถึงกดสั่งซื้อ</p>

          {impressions > 0 ? (
            <>
              <div className="space-y-1">
                {steps.map((s, i) => {
                  const pct = Math.max((s.value / maxStep) * 100, 4)
                  const rate = i > 0 && steps[i - 1].value > 0
                    ? (s.value / steps[i - 1].value) * 100
                    : null
                  const Icon = s.icon
                  return (
                    <div key={s.label}>
                      {rate != null && (
                        <div className="flex justify-center py-0.5">
                          <span className="text-[11px] font-bold text-gray-500 bg-soft border border-line rounded-full px-2 py-0.5">
                            ↓ ไปต่อ {rate < 1 ? rate.toFixed(2) : rate.toFixed(1)}%
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between mb-1 text-xs">
                        <span className="flex items-center gap-1.5 text-gray-600 font-medium">
                          <Icon size={13} style={{ color: '#1B3A8C' }} /> {s.label}
                        </span>
                        <span className="text-gray-900 font-bold">{formatNumber(s.value)}</span>
                      </div>
                      <div className="h-7 rounded-lg bg-soft border border-line overflow-hidden">
                        <div
                          className="h-full rounded-lg transition-[width] duration-700 ease-out"
                          style={{ width: mounted ? `${pct}%` : '0%', background: s.color }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* สรุปภาษาคน */}
              <div className="mt-4 rounded-xl bg-soft border border-line p-3 text-xs text-gray-600 leading-relaxed">
                👀 ทุกๆ <b className="text-gray-900">1,000</b> ครั้งที่คนเห็น
                จะกดเข้าดู <b style={{ color: '#2a52b8' }}>~{per1kClicks < 10 ? per1kClicks.toFixed(1) : Math.round(per1kClicks).toLocaleString()}</b> ครั้ง
                และเกิดคำสั่งซื้อ <b style={{ color: '#10B981' }}>~{per1kOrders < 10 ? per1kOrders.toFixed(1) : Math.round(per1kOrders).toLocaleString()}</b> ออเดอร์
              </div>
            </>
          ) : (
            <div className="flex items-center justify-center h-40 text-gray-500 text-sm">
              {loading ? 'กำลังโหลด...' : 'ยังไม่มีข้อมูลการเข้าชมในช่วงนี้'}
            </div>
          )}
        </div>

        {/* กราฟการเข้าชมรายวัน */}
        <div className="xl:col-span-3 glass-card p-5">
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-sm font-bold text-gray-800">การเข้าชมรายวัน</h3>
            {trend != null && Number.isFinite(trend) && (
              <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full ${
                trend >= 0 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                {trend >= 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                ช่วงหลัง {trend >= 0 ? '+' : ''}{trend.toFixed(0)}%
              </span>
            )}
          </div>
          <p className="text-xs text-gray-500 mb-3">{period} · พื้นที่ฟ้า = การเข้าชม · เส้นน้ำเงิน = กดเข้าดูสินค้า</p>
          {hasDaily ? (
            <ResponsiveContainer width="100%" height={220}>
              <ComposedChart data={dailyAgg} margin={{ top: 5, right: 10, bottom: 5, left: 0 }}>
                <defs>
                  <linearGradient id="visitGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0EA5E9" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#0EA5E9" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#DFE7F3" />
                <XAxis dataKey="date" tick={{ fill: '#526071', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#526071', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => formatCompact(v)} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v: any, name: any) => [formatNumber(Number(v ?? 0)), name] as [string, string]}
                />
                <Legend wrapperStyle={{ fontSize: 12, color: '#526071' }} />
                <Area type="monotone" dataKey="impressions" fill="url(#visitGrad)" stroke="#0EA5E9" strokeWidth={2} dot={false} name="การเข้าชม" />
                <Line type="monotone" dataKey="clicks" stroke="#2a52b8" strokeWidth={2} dot={false} name="กดเข้าดู" />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-[220px] text-gray-500 text-sm">
              {loading ? 'กำลังโหลด...' : 'ยังไม่มีข้อมูลการเข้าชมรายวัน'}
            </div>
          )}
        </div>
      </div>

      {/* อันดับสินค้าที่คนเข้าดูมากสุด */}
      {!hideProducts && <div className="glass-card p-5">
        <div className="flex items-center justify-between mb-1">
          <h3 className="text-sm font-bold text-gray-800">
            {mode === 'views' ? 'สินค้าที่คนเข้าดูมากที่สุด' : 'สินค้าขายดีที่สุด'}
          </h3>
          <span className="text-[11px] text-gray-500">
            {mode === 'sold'
              ? 'ช่องทางนี้ยังไม่มียอดวิวรายสินค้า — เรียงตามยอดขายสะสม'
              : anyL30d ? 'ยอดเข้าชมจริง 30 วันล่าสุด จาก Seller Center' : 'ยอดเข้าชมจากโฆษณา'}
          </span>
        </div>
        <p className="text-xs text-gray-500 mb-4">
          {mode === 'views' ? 'แถบยาว = คนดูเยอะ · ป้ายเขียว = คนดูแล้วซื้อเยอะ' : 'แถบยาว = ขายเยอะ'}
        </p>

        {ranked.length > 0 ? (
          <div className="space-y-2.5">
            {ranked.map((p, i) => {
              const tone = rankTone(i)
              const pct = Math.max((metricOf(p) / maxViews) * 100, 3)
              return (
                <div key={p.id} className="flex items-center gap-3">
                  <span className="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black shrink-0"
                    style={{ background: tone.bg, color: tone.text }}>
                    {i + 1}
                  </span>
                  {p.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.image} alt="" className="w-10 h-10 rounded-lg object-cover border border-line shrink-0" />
                  ) : (
                    <span className="w-10 h-10 rounded-lg bg-soft border border-line flex items-center justify-center shrink-0">
                      <Package size={16} className="text-gray-400" />
                    </span>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-medium text-gray-700 truncate">{p.itemName}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        {mode === 'views' && convBadge(p.conv)}
                        <span className="text-xs font-bold text-gray-900 w-20 text-right">
                          {mode === 'views' ? (
                            <><Eye size={11} className="inline mr-1 text-gray-400" />{formatNumber(p.views)}</>
                          ) : (
                            <><ShoppingCart size={11} className="inline mr-1 text-gray-400" />{formatNumber(p.sold ?? 0)}</>
                          )}
                        </span>
                      </div>
                    </div>
                    <div className="h-2.5 rounded-full bg-soft border border-line overflow-hidden">
                      <div
                        className="h-full rounded-full transition-[width] duration-700 ease-out"
                        style={{
                          width: mounted ? `${pct}%` : '0%',
                          background: 'linear-gradient(90deg, #0EA5E9, #2a52b8)',
                        }}
                      />
                    </div>
                  </div>
                  {mode === 'views' && (
                    <span className="text-[11px] text-gray-500 w-16 text-right shrink-0 hidden sm:block">
                      ขาย {formatNumber(p.sold ?? 0)} ชิ้น
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <div className="flex items-center justify-center h-24 text-gray-500 text-sm">
            {loading ? 'กำลังโหลด...' : 'ยังไม่มีข้อมูลยอดเข้าชมสินค้า — รอซิงค์รอบถัดไป'}
          </div>
        )}
      </div>}
    </div>
  )
}
