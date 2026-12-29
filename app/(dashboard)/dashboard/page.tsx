'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import { PageHeader } from '@/components/ui/PageHeader'
import { AllChannelsStrip } from '@/components/ui/AllChannelsStrip'
import { KpiCard } from '@/components/ui/KpiCard'
import { ProfitWaterfall } from '@/components/ui/ProfitWaterfall'
import { ProfitTrendChart } from '@/components/charts/ProfitTrendChart'
import { DonutChart } from '@/components/charts/PieChart'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { formatCurrency, formatNumber, formatCompact } from '@/lib/utils/formatCurrency'
import { calcProfit, calcProfitAcrossPlatforms, feeRatesFor, feeLabelsFor, feeNoteFor } from '@/lib/utils/profitCalc'
import { selectedDateRange, periodLabel } from '@/lib/utils/dateRange'
import { PeriodNote } from '@/components/ui/PeriodNote'
import { AdAnalysis } from '@/components/ui/AdAnalysis'
import { CancellationPanel } from '@/components/ui/CancellationPanel'
import { TrafficPanel } from '@/components/ui/TrafficPanel'
import { WeeklySummary } from '@/components/ui/WeeklySummary'
import { FacebookAdsPanel } from '@/components/ui/FacebookAdsPanel'
import { LineSalesPanel } from '@/components/ui/LineSalesPanel'
import { OwnSummaryPanel } from '@/components/ui/OwnSummaryPanel'
import { FacebookWeeklySummary } from '@/components/ui/FacebookWeeklySummary'
import { useDateRange } from '@/lib/context/DateRangeContext'
import { ShoppingBag, TrendingUp, Megaphone, ShoppingCart, BarChart3, RefreshCw, Upload, Eye } from 'lucide-react'
import Link from 'next/link'

const CHANNEL_LABELS: Record<string, string> = {
  shopee: 'Shopee', lazada: 'Lazada', tiktok: 'TikTok',
}

/** ข้อมูลช่องนี้ค้างมากี่วันแล้ว — null = ไม่เคยมีข้อมูล */
function staleDays(lastDate: string | null): number | null {
  if (!lastDate) return null
  const last = new Date(lastDate)
  const today = new Date()
  const diff = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
            - Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate())
  return Math.round(diff / 86_400_000)
}

export default function DashboardPage() {
  const { range, customFrom, customTo, setRange, toParams } = useDateRange()
  const [loaded, setLoaded] = useState<any>(null)
  const [error, setError] = useState('')
  const [refreshVersion, setRefreshVersion] = useState(0)
  const pending = useRef<AbortController | null>(null)
  const [loading, setLoading] = useState(true)
  const [platform, setPlatform] = useState<'all' | 'shopee' | 'lazada' | 'tiktok' | 'facebook' | 'line' | 'own'>('all')
  // undefined = ยังไม่โหลด, null = โหลดแล้วไม่มีข้อมูล — FacebookAdsPanel เป็นคนโหลดให้
  const [fbSnapshot, setFbSnapshot] = useState<any>(undefined)

  const requestKey = `${range}:${customFrom}:${customTo}:${platform}`
  const data = loaded?.key === requestKey ? loaded.value : null
  const selected = selectedDateRange(range, customFrom, customTo)
  const period = { from: selected.from.toISOString().slice(0, 10), to: selected.to.toISOString().slice(0, 10) }
  const channelLabel = platform === 'all' ? 'Shopee + Lazada + TikTok' : CHANNEL_LABELS[platform] ?? (platform === 'own' ? 'Facebook + LINE + CRM' : platform === 'line' ? 'LINE' : 'Facebook')
  const scopeLabel = `${periodLabel(period)} · ${channelLabel}`

  const load = useCallback(async () => {
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setLoading(true)
    setError('')
    setLoaded(null)
    const timer = setTimeout(() => controller.abort(), 20_000)
    try {
      if (platform === 'facebook' || platform === 'line' || platform === 'own') return
      const params = new URLSearchParams({ range, platform })
      if (range === 'custom' && customFrom && customTo) {
        params.set('from', customFrom); params.set('to', customTo)
      }
      const res = await fetch(`/api/dashboard?${params}`, { signal: controller.signal, cache: 'no-store' })
      if (!res.ok) throw new Error('โหลดข้อมูลไม่สำเร็จ')
      const json = await res.json()
      if (!json.kpis || !Array.isArray(json.dailyData)) throw new Error('ข้อมูลไม่ครบ')
      if (pending.current === controller && !controller.signal.aborted) setLoaded({ key: requestKey, value: json })
    } catch {
      if (pending.current === controller) setError('โหลดข้อมูลไม่สำเร็จหรือใช้เวลานานเกินไป กดรีเฟรชเพื่อลองใหม่')
    } finally {
      clearTimeout(timer)
      if (pending.current === controller) setLoading(false)
    }
  }, [requestKey, range, customFrom, customTo, platform])

  useEffect(() => {
    void load()
    return () => { pending.current?.abort(); pending.current = null }
  }, [load, refreshVersion])

  const kpis = data?.coverage?.hasData ? data.kpis : null
  const daily = data?.dailyData ?? []
  // ยอดขายจากแอด (ตามที่ระบบแอดของแต่ละแพลตฟอร์มนับ) — วันไหนยังไม่มีข้อมูล (null) ไม่นับ
  const adsSales = (daily as any[]).reduce((s: any, d: any) => ({ gmv: s.gmv + (d.adsGmv ?? 0), known: s.known + (d.adsGmv == null ? 0 : 1), days: s.days + 1 }), { gmv: 0, known: 0, days: 0 })

  // คำนวณ profit จาก totals — % ค่าธรรมเนียมตามช่องทางที่เลือก (Lazada มีชุดของตัวเอง)
  const feeRates = feeRatesFor(platform)
  const feeLabels = feeLabelsFor(platform)

  // แท็บ "รวม" ต้องคิดกำไรแยกเรตรายช่องก่อนบวก ไม่งั้นได้เรต Shopee ทั้งก้อน
  // (ตัวเลขจะไม่ตรงกับตารางสรุปภาพรวมด้านล่างที่คิดถูกอยู่แล้ว)
  const mixedChannels = platform === 'all' && daily.some((d: any) => d.platform)
  // หักยอดยกเลิก/คืนเงิน "จริง" ของช่วงที่เลือก (cancelAmount รายวันจาก cancel-sync) แทน % ประมาณการจาก statement
  // ช่องที่ยังไม่มีข้อมูลยกเลิก (cancelAmount = null) ใช้ % ประมาณการตามเดิม
  const profitRows = daily.map((d: any) => ({ ...d, refund: d.cancelAmount }))
  const actualRefundUsed = daily.length > 0 && daily.every((d: any) => typeof d.cancelAmount === 'number')
  const totalProfit = kpis
    ? (mixedChannels || daily.some((d: any) => d.platform) ? calcProfitAcrossPlatforms(profitRows) : calcProfit(kpis.gmv, kpis.adSpend, feeRates))
    : null

  // daily data พร้อม profit — ใช้เรตของช่องนั้น ๆ ถ้ารู้ว่าแถวนี้มาจากช่องไหน
  const dailyWithProfit = Object.values(daily.reduce((acc: Record<string, any>, d: any) => {
    const row = acc[d.date] ?? { date: d.date, gmv: 0, adSpend: 0, netProfit: 0 }
    row.gmv += d.gmv
    row.adSpend += d.adSpend
    row.netProfit += calcProfit(d.gmv, d.adSpend, feeRatesFor(d.platform), typeof d.cancelAmount === 'number' ? d.cancelAmount : undefined).netProfit
    acc[d.date] = row
    return acc
  }, {})) as any[]

  const statusColors: Record<string, string> = {
    PAID: '#22c55e', SHIPPED: '#3b82f6', COMPLETED: '#a78bfa',
    CANCELLED: '#ef4444', RETURNED: '#f97316',
  }

  return (
    <div className="min-h-full">
      <PageHeader
        title="ภาพรวมกำไร"
        subtitle="Profit & Cost Breakdown"
        dateRange={range}
        customFrom={customFrom}
        customTo={customTo}
        onDateRangeChange={setRange}
        onRefresh={() => setRefreshVersion(v => v + 1)}
        loading={loading}
        badge={{ label: 'ข้อมูลจากรอบซิงค์', color: '#64748b' }}
      />

      <div className="p-5 space-y-4">
        <Link href="/targets" className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><span className="font-semibold">🎯 เป้ายอดขาย · ยอดรวมทุกช่องทางเทียบเป้า</span><span>ตั้งเป้า / ดูรายวัน · สัปดาห์ · เดือน →</span></Link>
        <Link href="/daily-sales" className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900"><span className="font-semibold">บันทึกยอดขายประจำวัน · 6 ช่องทาง</span><span>กรอกข้อมูล / ดูรายงาน →</span></Link>
        {/* Channel selector — Marketplace (มีค่าแพลตฟอร์ม) อยู่ก้อนเดียว, Facebook แยก (มีแต่ค่าแอด) */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="pill-tabs">
          {([
            { key: 'all', label: 'รวมมาร์เก็ตเพลส', color: '#1B3A8C' },
            { key: 'shopee', label: 'Shopee', color: '#EE4D2D' },
            { key: 'lazada', label: 'Lazada', color: '#0F146E' },
            { key: 'tiktok', label: 'TikTok', color: '#111827' },
          ] as const).map(ch => (
            <button
              key={ch.key}
              onClick={() => setPlatform(ch.key)}
              className={`pill-tab ${platform === ch.key ? 'is-active' : ''}`}
            >
              <span className="dot" style={{ background: ch.color }} aria-hidden="true" />
              {ch.label}
            </button>
          ))}

          {/* เส้นคั่น — Facebook คิดต้นทุนคนละสูตร (ไม่มีค่าคอมฯ/ค่าธุรกรรม มีแต่ค่าแอด) */}
          <span className="w-px h-5 bg-gray-300 mx-1 hidden sm:block" />
          <button
            onClick={() => setPlatform('facebook')}
            className={`pill-tab ${platform === 'facebook' ? 'is-active' : ''}`}
          >
            <span className="dot" style={{ background: '#1877F2' }} aria-hidden="true" />
            Facebook
          </button>
          <button
            onClick={() => setPlatform('line')}
            className={`pill-tab ${platform === 'line' ? 'is-active' : ''}`}
          >
            <span className="dot" style={{ background: '#06C755' }} aria-hidden="true" />
            LINE
          </button>
          <button
            onClick={() => setPlatform('own')}
            className={`pill-tab ${platform === 'own' ? 'is-active' : ''}`}
          >
            <span className="dot" style={{ background: '#047857' }} aria-hidden="true" />
            สรุปยอดเหลือ
          </button>
          </div>
          {platform === 'all' && (
            <span className="text-[11px] text-gray-500">รวม Shopee · Lazada · TikTok (ไม่รวม Facebook · LINE)</span>
          )}
        </div>

        <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
          <div className="font-semibold text-sm text-blue-900">ช่วงที่เลือก: {scopeLabel}</div>
          <div className="text-xs text-blue-800 mt-1">ปุ่มรีเฟรชอ่านข้อมูลที่ซิงค์เข้าแล้ว · วันนี้เป็นยอดระหว่างวัน</div>
        </div>
        {error && <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
        {/* ข้อมูลถึงวันไหนของแต่ละช่อง — ช่องไหน sync ค้างต้องเห็นทันที ไม่ใช่ไปเจอตอนตัวเลขเพี้ยน */}
        {platform !== 'facebook' && platform !== 'line' && platform !== 'own' && data?.freshness?.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap text-[11px]">
            <span className="text-gray-400">ข้อมูลถึง:</span>
            {data.freshness.map((f: any) => {
              const label = CHANNEL_LABELS[f.platform] ?? f.platform
              const stale = staleDays(f.lastDate)
              const ok = stale !== null && stale <= 1
              return (
                <span
                  key={f.platform}
                  title={stale === null ? 'ยังไม่เคยซิงค์' : `ค้าง ${stale} วัน`}
                  className={`px-2 py-0.5 rounded-md border ${
                    ok ? 'text-gray-500 border-gray-200 bg-white'
                       : 'text-amber-700 border-amber-300 bg-amber-50'
                  }`}
                >
                  {label} {f.lastDate
                    ? new Date(f.lastDate).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })
                    : '—'}
                  {!ok && ' ⚠️'} · มีข้อมูล {f.days}/{data.coverage.expectedDays} วันในช่วงที่เลือก
                </span>
              )
            })}
          </div>
        )}

        {/* Facebook = หน้าวิเคราะห์แอดโดยเฉพาะ (2 กล่อง: กระดานแอด + ยอดขายจากบอท)
            ช่องทางอื่นใช้ layout กำไร/funnel ปกติ */}
        {platform === 'own' ? (
          <OwnSummaryPanel key={refreshVersion} />
        ) : platform === 'line' ? (
          <LineSalesPanel key={refreshVersion} />
        ) : platform === 'facebook' ? (
          <>
            <FacebookAdsPanel key={refreshVersion} onSnapshot={setFbSnapshot} />
            {/* สรุปภาพรวมของ Facebook คิดคนละสูตร (ไม่มีค่าคอมฯ แพลตฟอร์ม) จึงแยกคอมโพเนนต์
                ใช้ snapshot ก้อนเดียวกับพาเนลบน ไม่โหลดซ้ำ */}
            <details open className="rounded-xl border p-4"><summary className="cursor-pointer text-sm font-semibold">รายงาน Facebook รายสัปดาห์ — ใช้ช่วงวันที่ของตัวเอง (กดเพื่อพับ)</summary><FacebookWeeklySummary snapshot={fbSnapshot} /></details>
          </>
        ) : (
        <>
        {data?.lastSync?.createdAt && Number.isFinite(Date.parse(data.lastSync.createdAt)) && <PeriodNote label={`ซิงค์ยอดรายวันล่าสุด: ${new Date(data.lastSync.createdAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}`} />}
        {data && !data.coverage.hasData && <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          ยังไม่มีข้อมูลสำหรับ {scopeLabel} — ยังสรุปยอดขายและกำไรไม่ได้
        </div>}
        {data?.freshness?.some((f: any) => f.days < data.coverage.expectedDays) && data.coverage.hasData &&
          <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">ข้อมูลยังไม่ครบทุกวันหรือทุกช่องทาง ยอดรวมด้านล่างเป็นเฉพาะข้อมูลที่ได้รับแล้ว</div>}

        {daily.some((d: any) => d.gmv > 0 && d.adSpend === 0) && <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">บางวันมียอดขายแต่ยังไม่มีค่าโฆษณา กรุณาตรวจสถานะซิงค์ก่อนใช้กำไรประมาณการ</div>}
        {platform === 'all' && data?.period?.from && <AllChannelsStrip from={data.period.from} to={data.period.to} marketplaceGmv={kpis ? kpis.gmv : null} />}
        {/* KPI Cards — 6 ตัวหลัก ไม่ซ้ำ */}
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
          <KpiCard
            period={scopeLabel}
            title={platform === 'all' ? 'ยอดขายทั้งร้าน · มาร์เก็ตเพลส (ก่อนหักยกเลิก)' : 'ยอดขายทั้งร้าน (ก่อนหักยกเลิก)'}
            value={kpis ? formatCurrency(kpis.gmv) : '—'}
            icon={ShoppingBag}
            color="#1B3A8C"
            subtitle={
              // เงินคืนจริงจาก cancel-sync — เดิมช่องนี้เป็น 0 ตายตัวเลยไม่เคยโชว์
              (data?.cancellations?.refund ?? 0) > 0
                ? `หักยกเลิก/คืนเงิน ${formatCurrency(data.cancellations.refund)} (${formatNumber(data.cancellations.cases)} เคส) → สุทธิ ${formatCurrency(kpis.netSales)}`
                : 'ยังไม่มียอดยกเลิก/คืนเงินในช่วงนี้'
            }
          />
          <KpiCard
            period={scopeLabel}
            title="ยอดขายจากแอด"
            value={adsSales.known ? formatCurrency(adsSales.gmv) : '—'}
            icon={Megaphone}
            color="#7C3AED"
            subtitle={adsSales.known && kpis
              ? `${kpis.gmv > 0 ? (adsSales.gmv / kpis.gmv * 100).toFixed(0) : 0}% ของยอดทั้งร้าน · ROAS แอด ${kpis.adSpend > 0 ? (adsSales.gmv / kpis.adSpend).toFixed(2) : '—'}x${adsSales.known < adsSales.days ? ` · มีข้อมูล ${adsSales.known}/${adsSales.days} วัน` : ''}`
              : 'ยังไม่มีข้อมูล (รอซิงก์รอบถัดไป)'}
          />
          <KpiCard
            period={scopeLabel}
            title="กำไรสุทธิประมาณการ"
            value={totalProfit ? formatCurrency(totalProfit.netProfit) : '—'}
            icon={TrendingUp}
            color={totalProfit && totalProfit.netProfit >= 0 ? '#10B981' : '#ef4444'}
            subtitle={totalProfit ? `${totalProfit.netProfitMargin.toFixed(1)}% ของ GMV${actualRefundUsed ? ' · หักยกเลิกจริงแล้ว' : ''}` : ''}
          />
          <KpiCard
            period={scopeLabel}
            title="ค่าโฆษณา"
            value={kpis ? formatCurrency(kpis.adSpend) : '—'}
            icon={Megaphone}
            color="#F97316"
            subtitle={kpis && kpis.gmv > 0 ? `${((kpis.adSpend / kpis.gmv) * 100).toFixed(1)}% ของ GMV` : ''}
          />
          <KpiCard
            period={scopeLabel}
            title="Orders รวม"
            value={kpis ? formatNumber(kpis.orders) : '—'}
            icon={ShoppingCart}
            color="#0EA5E9"
            subtitle={kpis ? `AOV ฿${formatCompact(kpis.averageOrderValue)}` : ''}
          />
          <KpiCard
            period={scopeLabel}
            title="ยอดขาย / ค่าแอด (MER)"
            value={kpis ? `${kpis.roas.toFixed(2)}x` : '—'}
            icon={BarChart3}
            color="#F4C20F"
            subtitle={totalProfit ? `Profit/Ads = ${totalProfit.roasOnProfit.toFixed(1)}x` : ''}
          />
          <KpiCard
            period={scopeLabel}
            title="คนเข้าชม"
            value={kpis ? formatCompact(kpis.impressions) : '—'}
            icon={Eye}
            color="#0EA5E9"
            subtitle={kpis ? `กดเข้าดู ${formatCompact(kpis.clicks)} ครั้ง` : ''}
          />
        </div>

        {/* แถบสรุป "ต่อคำสั่งซื้อ" — จำนวนออเดอร์ · ค่าเฉลี่ย · ต้นทุน */}
        <div className="card p-4">
          <div className="flex items-center gap-2 mb-3">
            <span className="kicker">ต่อคำสั่งซื้อ</span>
            <span className="text-xs text-gray-500">{scopeLabel}</span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-xl bg-soft p-3 border border-line">
              <div className="text-xs text-gray-500 mb-0.5">จำนวนคำสั่งซื้อ</div>
              <div className="text-2xl font-black text-gray-900 leading-none">{kpis ? formatNumber(kpis.orders) : '—'}</div>
              <div className="text-xs text-gray-500 mt-1">ออเดอร์</div>
            </div>
            <div className="rounded-xl bg-soft p-3 border border-line">
              <div className="text-xs text-gray-500 mb-0.5">ค่าเฉลี่ยต่อออเดอร์ (AOV)</div>
              <div className="text-2xl font-black leading-none" style={{ color: '#1B3A8C' }}>{kpis ? formatCurrency(kpis.averageOrderValue) : '—'}</div>
              <div className="text-xs text-gray-500 mt-1">GMV ÷ จำนวนออเดอร์</div>
            </div>
            <div className="rounded-xl bg-soft p-3 border border-line">
              <div className="text-xs text-gray-500 mb-0.5">ต้นทุนโฆษณา/ออเดอร์</div>
              <div className="text-2xl font-black leading-none" style={{ color: '#F97316' }}>{kpis ? formatCurrency(kpis.costPerOrder) : '—'}</div>
              <div className="text-xs text-gray-500 mt-1">ค่าแอด ÷ จำนวนออเดอร์</div>
            </div>
            <div className="rounded-xl bg-soft p-3 border border-line">
              <div className="text-xs text-gray-500 mb-0.5">กำไรสุทธิ/ออเดอร์</div>
              <div className="text-2xl font-black leading-none"
                style={{ color: totalProfit && kpis && kpis.orders > 0 && totalProfit.netProfit / kpis.orders >= 0 ? '#10B981' : '#ef4444' }}>
                {totalProfit && kpis && kpis.orders > 0 ? formatCurrency(totalProfit.netProfit / kpis.orders) : '—'}
              </div>
              <div className="text-xs text-gray-500 mt-1">หลังหักทุกค่าใช้จ่าย</div>
            </div>
          </div>
        </div>

        {/* คนเข้าชมร้าน & ความสนใจสินค้า */}
        <TrafficPanel
          kpis={kpis ? { impressions: kpis.impressions, clicks: kpis.clicks, orders: kpis.orders } : null}
          daily={daily}
          products={[]}
          period={scopeLabel}
          hideProducts
          loading={loading}
        />

        {/* สรุปภาพรวมรายสัปดาห์ — ช่วงเวลาของตัวเองไม่ผูกกับฟิลเตอร์ด้านบน
            (ประชุมทุกอาทิตย์ ต้องได้ตัวเลขชุดเดิมทุกครั้งไม่ว่าใครเผลอไปเปลี่ยนฟิลเตอร์ไว้) */}
        <details open className="rounded-xl border border-slate-200 p-4">
          <summary className="cursor-pointer text-sm font-semibold">รายงานเปรียบเทียบรายสัปดาห์ — ใช้ช่วงวันที่ของตัวเอง (กดเพื่อพับ)</summary>
          <WeeklySummary key={refreshVersion} platform={platform} />
        </details>

        {/* Main content — Profit Waterfall + Trend */}
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
          {/* Profit Waterfall */}
          <div className="xl:col-span-3 glass-card p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-bold text-gray-800">รายการหักค่าใช้จ่าย</h3>
                <p className="text-xs text-gray-500 mt-0.5">{scopeLabel} · ประมาณการจากอัตราต้นทุนและค่าธรรมเนียม</p>
              </div>
              {totalProfit && (
                <div className="text-right">
                  <div className="text-xs text-gray-500">Gross Margin (ก่อน Ads)</div>
                  <div className="text-sm font-bold text-amber-600">{totalProfit.grossMarginBeforeAds.toFixed(1)}%</div>
                </div>
              )}
            </div>
            {totalProfit ? (
              <ProfitWaterfall profit={totalProfit} labels={feeLabels} />
            ) : (
              <div className="flex items-center justify-center h-40 text-gray-600 text-sm">
                {loading ? 'กำลังโหลด...' : 'ยังไม่มีข้อมูล'}
              </div>
            )}

            {/* Fee legend — % จริงจาก statement เดือนล่าสุดของช่องทางที่เลือก */}
            <div className="mt-4 pt-4 border-t border-gray-100 grid grid-cols-2 md:grid-cols-6 gap-3 text-xs">
              <div className="text-center">
                <div className="text-gray-500 mb-0.5">ต้นทุน (COGS)</div>
                <div className="text-gray-900 font-medium">{feeRates.cogs}%</div>
              </div>
              <div className="text-center">
                <div className="text-gray-500 mb-0.5">เงินคืน / ตีกลับ</div>
                {actualRefundUsed && totalProfit && totalProfit.gmv > 0 ? (
                  <div className={`font-medium ${totalProfit.refundAmount / totalProfit.gmv >= 0.1 ? 'text-red-600' : 'text-gray-900'}`}>
                    {(totalProfit.refundAmount / totalProfit.gmv * 100).toFixed(1)}% <span className="font-normal text-gray-400">ยอดจริง</span>
                  </div>
                ) : (
                  <div className={`font-medium ${feeRates.refund >= 10 ? 'text-red-600' : 'text-gray-900'}`}>
                    {feeRates.refund}% <span className="font-normal text-gray-400">ประมาณ</span>
                  </div>
                )}
              </div>
              <div className="text-center">
                <div className="text-gray-500 mb-0.5">{feeLabels.commission}</div>
                <div className="text-gray-900 font-medium">{feeRates.commission}%</div>
              </div>
              <div className="text-center">
                <div className="text-gray-500 mb-0.5">{feeLabels.service}</div>
                <div className="text-gray-900 font-medium">{feeRates.service}%</div>
              </div>
              <div className="text-center">
                <div className="text-gray-500 mb-0.5">{feeLabels.transaction}</div>
                <div className="text-gray-900 font-medium">{feeRates.transaction}%</div>
              </div>
              <div className="text-center">
                <div className="text-gray-500 mb-0.5">{feeLabels.affiliate}</div>
                <div className="text-gray-900 font-medium">{feeRates.affiliate}%</div>
              </div>
            </div>
            <div className="mt-2 text-[11px] text-gray-400 text-center">
              {feeNoteFor(platform)}
            </div>
          </div>

          {/* Right column */}
          <div className="xl:col-span-2 space-y-4">
            {/* Summary numbers */}
            {totalProfit && (
              <div className="glass-card p-4 space-y-2.5">
                <h3 className="text-sm font-bold text-gray-800 mb-3">สรุปค่าใช้จ่าย</h3>
              <PeriodNote label={scopeLabel} />
                {[
                  { label: 'ต้นทุนสินค้า', amount: totalProfit.cogsAmount, color: '#ef4444' },
                  { label: feeLabels.commission, amount: totalProfit.commissionAmount, color: '#eab308' },
                  { label: feeLabels.service, amount: totalProfit.serviceAmount, color: '#14b8a6' },
                  { label: feeLabels.transaction, amount: totalProfit.transactionAmount, color: '#a78bfa' },
                  { label: feeLabels.affiliate, amount: totalProfit.affiliateAmount, color: '#f97316' },
                  { label: 'ค่าโฆษณา', amount: totalProfit.adSpend, color: '#3b82f6' },
                ].map(item => (
                  <div key={item.label} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: item.color }} />
                      <span className="text-gray-400">{item.label}</span>
                    </div>
                    <span className="text-gray-900 font-medium">฿{formatCompact(item.amount)}</span>
                  </div>
                ))}
                <div className="pt-2 border-t border-gray-200 flex items-center justify-between text-xs font-bold">
                  <span className="text-gray-400">รวมหัก</span>
                  <span className="text-red-600">฿{formatCompact(totalProfit.totalDeductions)}</span>
                </div>
                <div className="flex items-center justify-between text-sm font-bold">
                  <span className="text-gray-900 font-bold">กำไรสุทธิ</span>
                  <span style={{ color: totalProfit.netProfit >= 0 ? '#22c55e' : '#ef4444' }}>
                    ฿{formatCompact(totalProfit.netProfit)}
                  </span>
                </div>
              </div>
            )}

            {/* Order Status donut */}
            <div className="glass-card p-4">
              <h3 className="text-sm font-bold text-gray-800 mb-3">สถานะ Orders</h3>
              <PeriodNote label={scopeLabel} />
              <DonutChart
                data={(data?.orderStatus ?? []).map((s: any) => ({ name: s.status, value: s.count }))}
                colors={Object.values(statusColors)}
              />
            </div>
          </div>
        </div>

        {/* Profit Trend Chart */}
        <div className="glass-card p-4">
          <h3 className="text-sm font-bold text-gray-800 mb-1">GMV vs กำไรสุทธิ vs Ads</h3>
              <PeriodNote label={scopeLabel} />
          <p className="text-xs text-gray-500 mb-3">เส้นประ = Ad Spend, เส้นเขียว = กำไรหลังหักทุกค่าใช้จ่าย · เส้นจุด (แกนขวา) = กำไรและค่าแอดคิดเป็น % ของ GMV รายวัน</p>
          <ProfitTrendChart data={dailyWithProfit} />
        </div>

        <div className="glass-card p-4">
          <h3 className="text-sm font-bold text-gray-800">อันดับสินค้า / แคมเปญ / ยอดเข้าชมรายสินค้า</h3>
          <PeriodNote label={scopeLabel} />
          <p className="text-sm text-gray-500">ยังไม่มีข้อมูลแยกรายวันสำหรับกรอบนี้ จึงยังจัดอันดับตามช่วงที่เลือกไม่ได้</p>
          <p className="text-xs text-gray-500 mt-1">ข้อมูลเดิมเป็นยอดสะสมจากรอบซิงค์และไม่ระบุช่วงวันที่ครบถ้วน จึงไม่นำมาแสดงเป็นยอดของวันนี้</p>
        </div>

        {/* การยกเลิก / คืนเงิน */}
        <CancellationPanel key={refreshVersion} platform={platform} />

        {/* วิเคราะห์โฆษณา — เทียบ 3 ช่องทาง */}
        <AdAnalysis daily={daily} facebookDaily={data?.facebookDaily ?? []} period={scopeLabel} loading={loading} platform={platform} />
        </>
        )}
      </div>
    </div>
  )
}
