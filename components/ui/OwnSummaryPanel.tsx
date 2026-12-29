'use client'
// แท็บ "สรุปยอดเหลือ" — รวม Facebook + LINE + CRM + Shopee + Lazada + TikTok ตามช่วงวันที่ที่เลือก (สูตรอยู่ใน lib/own/summary.ts)
import { useEffect, useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine, ResponsiveContainer } from 'recharts'
import { formatCurrency, formatCompact } from '@/lib/utils/formatCurrency'
import { useDateRange } from '@/lib/context/DateRangeContext'
import { selectedDateRange, periodLabel } from '@/lib/utils/dateRange'
import { ownSummary, CHANNELS, type Channel, type Money, type Totals } from '@/lib/own/summary'
import { feeRatesFor } from '@/lib/utils/profitCalc'
import { OWN_COGS_PCT, OWN_GIFT_PCT } from '@/lib/utils/ownCogs'
import { CRM_COGS_PCT } from '@/lib/crm/profit'
import { LINE_MONTHLY_EXPENSE } from '@/lib/line/summary'

const marketRule = (ch: Channel) => { const f = feeRatesFor(ch); return `ยกเลิก + ต้นทุน ${f.cogs}% + ค่าธรรมเนียม ${(f.commission + f.service + f.transaction + f.affiliate).toFixed(1)}% + ค่าแอด` }
const META: Record<Channel, { label: string; color: string; rule: string }> = {
  facebook: { label: 'Facebook', color: '#1877F2', rule: `ต้นทุน ${OWN_COGS_PCT}% + ของแถม ${OWN_GIFT_PCT}% + ค่าแอด` },
  line: { label: 'LINE', color: '#06C755', rule: `ต้นทุน ${OWN_COGS_PCT}% + ของแถม ${OWN_GIFT_PCT}% + ${LINE_MONTHLY_EXPENSE.toLocaleString('th-TH')}/เดือน` },
  crm: { label: 'CRM', color: '#9333EA', rule: `ต้นทุน ${CRM_COGS_PCT}% รวมทุกอย่างแล้ว` },
  shopee: { label: 'Shopee', color: '#EE4D2D', rule: marketRule('shopee') },
  lazada: { label: 'Lazada', color: '#EC4899', rule: marketRule('lazada') },
  tiktok: { label: 'TikTok', color: '#111827', rule: marketRule('tiktok') },
}
const GOOD = '#047857', BAD = '#B91C1C', SHOW = 10
const leftColor = (v: number) => (v >= 0 ? GOOD : BAD)
const share = (t: Money) => (t.sales > 0 ? `${(t.left / t.sales * 100).toFixed(1)}%` : '—')

async function getJson(url: string, signal: AbortSignal, name: string) {
  const r = await fetch(url, { signal, cache: 'no-store' })
  const d = await r.json().catch(() => null)
  if (!r.ok || !d) throw new Error(`${name}: ${d?.error || 'โหลดไม่สำเร็จ'}`)
  return d
}

export function OwnSummaryPanel() {
  const { range, customFrom, customTo } = useDateRange()
  const [data, setData] = useState<{ targets: any; fb: any; crm: any; market: any } | null>(null)
  const [error, setError] = useState('')
  const [showAll, setShowAll] = useState(false)
  const sel = selectedDateRange(range, customFrom, customTo)
  const from = sel.from.toISOString().slice(0, 10), to = sel.to.toISOString().slice(0, 10)

  useEffect(() => {
    const c = new AbortController()
    setData(null); setError('')
    Promise.all([
      getJson(`/api/targets?from=${from}&to=${to}`, c.signal, 'LINE'),
      getJson('/api/facebook', c.signal, 'Facebook'),
      getJson('/api/crm', c.signal, 'CRM'),
      getJson(`/api/dashboard?range=custom&platform=all&from=${from}&to=${to}`, c.signal, 'Shopee/Lazada/TikTok'),
    ]).then(([targets, fb, crm, market]) => {
      if (c.signal.aborted) return
      // ขาดช่องใดช่องหนึ่ง = ไม่โชว์ยอดรวม เพราะตัวเลขจะต่ำกว่าจริงโดยไม่รู้ตัว
      if (!fb.snapshot) throw new Error('Facebook: ยังไม่มีข้อมูลแอด')
      if (!Array.isArray(market.dailyData)) throw new Error('Shopee/Lazada/TikTok: ข้อมูลไม่ครบ')
      setData({ targets, fb: fb.snapshot, crm, market })
    }).catch(e => { if (!c.signal.aborted) setError(e.message) })
    return () => c.abort()
  }, [from, to])

  const s = useMemo(() => data ? ownSummary({ from, to, today: data.targets.now.today, lineRows: data.targets.rows, fb: data.fb, crmRows: data.crm.rows, marketRows: data.market.dailyData }) : null, [data, from, to])

  if (error) return <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">โหลดสรุปยอดเหลือไม่สำเร็จ — {error} · กดรีเฟรชเพื่อลองใหม่</div>
  if (!data || !s) return <div className="glass-card p-8 text-center text-sm text-gray-500">กำลังรวมยอดทุกช่องทาง...</div>
  if (!s.days.length) return <div className="glass-card p-8 text-center text-sm text-gray-500">ยังไม่มีข้อมูลในช่วงนี้</div>

  const today: string = data.targets.now.today
  const dayCount = Math.round((Date.parse(to < today ? to : today) - Date.parse(from)) / 86400000) + 1
  const visible = showAll ? s.days : s.days.slice(0, SHOW)
  const chart = [...s.days].reverse().map(d => ({ date: d.date.slice(5), ...Object.fromEntries(CHANNELS.map(c => [c, d.ch[c] ? Math.round(d.ch[c]!.left) : null])) }))
  const cols: [string, Totals, string][] = [...CHANNELS.map(c => [META[c].label, s.channels[c], META[c].color] as [string, Totals, string]), ['รวม', s.total, '#111827']]
  const lines: [string, keyof Money][] = [['− ยกเลิก/คืนเงิน', 'refund'], ['− ต้นทุน', 'cogs'], ['− ของแถม', 'gift'], ['− ค่าธรรมเนียม', 'fees'], ['− ค่าแอด', 'ads'], ['− ค่าใช้จ่าย', 'expense']]

  return (
    <div className="space-y-4">
      <div className="card p-4">
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <span className="kicker" style={{ background: 'linear-gradient(135deg, #10B981, #047857)' }}>ยอดเหลือรวม</span>
          <span className="text-xs text-gray-500">ทุกช่องทาง 6 ช่อง · {periodLabel({ from, to })}</span>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-xl p-3 border-2" style={s.total.left >= 0 ? { borderColor: '#10B981', background: '#ecfdf5' } : { borderColor: BAD, background: '#fef2f2' }}>
            <div className="text-xs text-gray-600 mb-0.5">= เหลือรวมทุกช่องทาง</div>
            <div className="text-3xl font-black leading-none" style={{ color: leftColor(s.total.left) }}>{formatCurrency(s.total.left)}</div>
            <div className="text-xs text-gray-600 mt-1">{share(s.total)} ของยอดขาย {formatCurrency(s.total.sales)}</div>
          </div>
          {([['ช่องขายเอง · Facebook + LINE + CRM', s.own], ['มาร์เก็ตเพลส · Shopee + Lazada + TikTok', s.market]] as const).map(([label, t]) => (
            <div key={label} className="rounded-xl bg-soft p-3 border border-line">
              <div className="text-xs text-gray-600 mb-0.5">{label}</div>
              <div className="text-2xl font-black leading-none" style={{ color: t.days ? leftColor(t.left) : '#64748b' }}>{t.days ? formatCurrency(t.left) : '—'}</div>
              <div className="text-xs text-gray-500 mt-1">{share(t)} ของยอดขาย {formatCurrency(t.sales)}</div>
            </div>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {CHANNELS.map(c => (
            <div key={c} className="rounded-xl p-3 border border-line">
              <div className="text-xs text-gray-600 mb-0.5 flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-full" style={{ background: META[c].color }} />{META[c].label} เหลือ</div>
              <div className="text-xl font-black leading-none" style={{ color: s.channels[c].days ? leftColor(s.channels[c].left) : '#64748b' }}>{s.channels[c].days ? formatCurrency(s.channels[c].left) : '—'}</div>
              <div className="text-xs text-gray-500 mt-1">{share(s.channels[c])} ของยอดขาย {formatCurrency(s.channels[c].sales)}</div>
              <div className="text-[11px] text-gray-500 mt-0.5">หัก {META[c].rule}</div>
            </div>
          ))}
        </div>
      </div>

      {s.fbMissingBefore && <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">⚠️ ข้อมูล Facebook มีตั้งแต่ {s.fbMissingBefore} · วันก่อนหน้านั้นยอดรวมไม่มี Facebook</div>}
      {s.noAds.length > 0 && <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">⚠️ มียอดขายแต่ไม่มีค่าแอด: {s.noAds.map(x => `${META[x.ch].label} ${x.days} วัน`).join(' · ')} · ถ้าวันนั้นยิงแอดจริง ยอดเหลือจะสูงเกินจริง</div>}
      {!data.targets.oms?.available && <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">⚠️ ตอนนี้อ่านยอด LINE จากระบบออเดอร์ไม่ได้ ใช้หน้าบันทึกยอดขายรายวันแทน อาจไม่ครบ</div>}

      <div className="glass-card p-4">
        <h3 className="text-sm font-bold text-gray-800 mb-3">แต่ละช่องทางหักอะไรบ้าง</h3>
        <div className="overflow-x-auto"><table className="w-full text-sm min-w-[860px] tabular-nums">
          <thead><tr className="text-xs text-gray-500 border-b border-gray-200"><th className="text-left py-2 pr-3">รายการ</th>{cols.map(([l, , color]) => <th key={l} className="text-right py-2 pr-3" style={{ color }}>{l}</th>)}</tr></thead>
          <tbody>
            <tr className="border-b border-gray-100 font-semibold text-gray-800"><td className="py-2 pr-3">ยอดขาย</td>{cols.map(([l, t]) => <td key={l} className="py-2 pr-3 text-right">{t.days ? formatCurrency(t.sales) : '—'}</td>)}</tr>
            {lines.map(([label, k]) => <tr key={k} className="border-b border-gray-100 text-gray-600"><td className="py-2 pr-3">{label}</td>{cols.map(([l, t]) => <td key={l} className="py-2 pr-3 text-right">{t[k] ? formatCurrency(t[k]) : '—'}</td>)}</tr>)}
            <tr className="bg-soft font-bold"><td className="py-2 pr-3 text-gray-800">= เหลือ</td>{cols.map(([l, t]) => <td key={l} className="py-2 pr-3 text-right" style={{ color: leftColor(t.left) }}>{t.days ? formatCurrency(t.left) : '—'}</td>)}</tr>
            <tr className="text-xs text-gray-500"><td className="py-2 pr-3">% ของยอดขาย</td>{cols.map(([l, t]) => <td key={l} className="py-2 pr-3 text-right">{share(t)}</td>)}</tr>
            <tr className="text-xs text-gray-500"><td className="py-1 pr-3">วันที่มีข้อมูล</td>{cols.map(([l, t]) => <td key={l} className="py-1 pr-3 text-right">{t.days}/{dayCount}</td>)}</tr>
          </tbody>
        </table></div>
        <p className="mt-2 text-xs text-gray-500">Shopee/Lazada/TikTok = ประมาณการจาก % ค่าธรรมเนียมในรายงานการเงินจริง ก.ค. 2026 ยอดขายเป็นยอดก่อนหักยกเลิก{s.estimatedRefund.length ? ` (${s.estimatedRefund.map(c => META[c].label).join(', ')} ใช้ % ยกเลิกประมาณการ)` : ''} · Facebook และ LINE ยังไม่หักค่าส่ง/ค่า COD/ค่าแพ็ก · CRM ต้นทุน {CRM_COGS_PCT}% รวมทุกอย่างแล้ว · ปกติ CRM ไม่มีรายงานวันอาทิตย์ · นับเฉพาะวันที่มีข้อมูลของแต่ละช่อง</p>
      </div>

      {chart.length > 1 && <div className="glass-card p-4">
        <h3 className="text-sm font-bold text-gray-800 mb-1">ยอดเหลือรายวัน แยกช่องทาง</h3>
        <p className="text-xs text-gray-500 mb-3">แท่งต่ำกว่าเส้น 0 = วันนั้นช่องทางนั้นติดลบ</p>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={chart} stackOffset="sign">
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
            <XAxis dataKey="date" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} tickFormatter={v => formatCompact(Number(v))} />
            <Tooltip formatter={(v: any) => formatCurrency(Number(v))} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <ReferenceLine y={0} stroke="#94a3b8" />
            {CHANNELS.map(c => <Bar key={c} dataKey={c} name={META[c].label} stackId="left" fill={META[c].color} maxBarSize={22} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>}

      <div className="glass-card p-4">
        <h3 className="text-sm font-bold text-gray-800 mb-3">ตารางรายวัน</h3>
        <div className="overflow-x-auto"><table className="w-full text-xs min-w-[900px] tabular-nums">
          <thead><tr className="text-gray-500 border-b border-gray-200">{['วันที่', 'ยอดขายรวม', ...CHANNELS.map(c => `${META[c].label} เหลือ`), 'เหลือรวม', '% เหลือ'].map((h, i) => <th key={h} className={`py-2 pr-3 ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
          <tbody>
            <tr className="border-b border-gray-200 bg-soft font-bold text-gray-800"><td className="py-2 pr-3">รวมช่วงนี้</td><td className="py-2 pr-3 text-right">{formatCurrency(s.total.sales)}</td>
              {CHANNELS.map(c => <td key={c} className="py-2 pr-3 text-right">{s.channels[c].days ? formatCurrency(s.channels[c].left) : '—'}</td>)}
              <td className="py-2 pr-3 text-right" style={{ color: leftColor(s.total.left) }}>{formatCurrency(s.total.left)}</td><td className="py-2 pr-3 text-right">{share(s.total)}</td></tr>
            {visible.map(d => <tr key={d.date} className="border-b border-gray-100 table-row-hover text-gray-600"><td className="py-2 pr-3 text-gray-700">{d.date}{d.date === today ? ' (วันนี้)' : ''}</td><td className="py-2 pr-3 text-right">{formatCurrency(d.total.sales)}</td>
              {CHANNELS.map(c => <td key={c} className="py-2 pr-3 text-right" style={d.ch[c] && d.ch[c]!.left < 0 ? { color: BAD } : undefined}>{d.ch[c] ? formatCurrency(d.ch[c]!.left) : '—'}</td>)}
              <td className="py-2 pr-3 text-right font-bold" style={{ color: leftColor(d.total.left) }}>{formatCurrency(d.total.left)}</td><td className="py-2 pr-3 text-right">{share(d.total)}</td></tr>)}
          </tbody>
        </table></div>
        {s.days.length > SHOW && <button onClick={() => setShowAll(v => !v)} className="mt-2 text-xs text-gray-500 hover:text-gray-800 underline">{showAll ? `ย่อเหลือ ${SHOW} วัน` : `แสดงทั้งหมด ${s.days.length} วัน`}</button>}
      </div>
    </div>
  )
}
