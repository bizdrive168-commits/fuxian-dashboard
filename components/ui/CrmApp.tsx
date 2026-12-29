'use client'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine, Cell } from 'recharts'
import { Headphones, Users, ClipboardPen, Info, ChevronDown, ChevronRight, Download } from 'lucide-react'
import { OFFICIAL_MONTH_TOTALS } from '@/lib/crm/baseline'
import { CENTER, CENTER_LABEL, agentLabel, byAgent, byDay, byMonth, formatTalkTime, parseTalkTime, totals, InputError, type AgentDay } from '@/lib/crm/model'
import { Week, Comparison } from './CrmWeek'
import { TargetPanel } from './CrmTarget'
import type { MonthTarget } from '@/lib/crm/target'
import { FocusPanel } from './CrmFocus'
import { CampaignPanel } from './CrmCampaign'
import { ToneDaysBar } from './CrmToneDays'
import { RangePanel } from './CrmRange'
import { CrmProfit } from './CrmProfit'
import { CRM_COGS_PCT, crmLeft } from '@/lib/crm/profit'
import type { RangeReport } from '@/lib/crm/range'
import type { CampaignMonth } from '@/lib/crm/campaign'
import { salesTone, TONE_STYLE } from '@/lib/crm/focus'
import { makePeriod, previousPeriod, productData, type Period, type ProductData, type ProductRow } from '@/lib/crm/compare'

interface Data { rows: AgentDay[]; days: string[]; dbReady: boolean; products?: ProductRow[]; productDates?: string[]; targets?: MonthTarget[]; campaigns?: CampaignMonth[] | null; ranges?: RangeReport[]; user: { name: string; email?: string } | null }
type Tab = 'overview' | 'agents' | 'entry'
// ลิงก์เก่า #daily / #week → เปิดภาพรวมแล้วเลื่อนไปส่วนนั้น (แท็บเดิมย้ายมารวมในภาพรวมแล้ว)
const OLD_TABS: Record<string, string> = { daily: 'ov-trend', week: 'ov-compare' }

const MONTHS = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
const MONTHS_FULL = ['', 'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม']
const MONTH_COLORS = ['#2563EB', '#0EA5E9', '#16A34A', '#F59E0B', '#9333EA', '#DB2777']
const baht = (n: number | null) => n === null ? '—' : Math.round(n).toLocaleString('th-TH')
const num = (n: number | null) => n === null ? '—' : n.toLocaleString('th-TH')
const pct = (n: number | null) => n === null ? '—' : (n * 100).toFixed(1) + '%'
const monthName = (m: string, full = false) => { const [y, mm] = m.split('-').map(Number); return `${(full ? MONTHS_FULL : MONTHS)[mm]} ${y + 543}` }
const dayName = (d: string) => { const [y, m, dd] = d.split('-').map(Number); const wd = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'][new Date(Date.UTC(y, m - 1, dd)).getUTCDay()]; return `${wd} ${dd} ${MONTHS[m]} ${String(y + 543).slice(2)}` }
const monthEnd = (m: string) => { const [y, mm] = m.split('-').map(Number); return `${m}-${String(new Date(Date.UTC(y, mm, 0)).getUTCDate()).padStart(2, '0')}` }
const shortDay = (d: string) => { const [, m, dd] = d.split('-').map(Number); return `${dd} ${MONTHS[m]}` }
const addDays = (d: string, n: number) => { if (!d) return d; const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10) }
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const inputClass = 'w-full mt-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-50'

function Explain({ children }: { children: React.ReactNode }) {
  return <p className="flex gap-2 text-xs leading-relaxed text-gray-500"><Info size={14} className="mt-0.5 shrink-0 text-blue-400" aria-hidden /> <span>{children}</span></p>
}
function SourceBadge({ source }: { source: AgentDay['source'] }) {
  if (source === 'bot') return <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 ring-1 ring-blue-200">น้องฟ้าใสลงจากรูป</span>
  return source === 'web'
    ? <span className="rounded-full bg-green-50 px-2 py-0.5 text-[11px] font-medium text-green-700 ring-1 ring-green-200">กรอกบนเว็บ</span>
    : <span className="rounded-full bg-gray-50 px-2 py-0.5 text-[11px] text-gray-500 ring-1 ring-gray-200">จากรูปรายงาน</span>
}

export function CrmApp() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const [tab, setTab] = useState<Tab>('overview')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [jump, setJump] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    fetch('/api/crm', { signal: controller.signal, cache: 'no-store' })
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error); return d as Data })
      .then(setData).catch(e => { if (!controller.signal.aborted) setError(e.message) })
    return () => controller.abort()
  }, [version])
  useEffect(() => {
    const read = () => { const h = window.location.hash.slice(1); if (['overview', 'agents', 'entry'].includes(h)) setTab(h as Tab); else if (OLD_TABS[h]) { setTab('overview'); setJump(OLD_TABS[h]); history.replaceState(null, '', '#overview') } }
    read(); window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])
  useEffect(() => { if (!jump || !data) return; const id = setTimeout(() => { document.getElementById(jump)?.scrollIntoView({ block: 'start' }); setJump('') }, 300); return () => clearTimeout(id) }, [jump, data])
  const go = (t: Tab) => { setTab(t); history.replaceState(null, '', '#' + t) }

  const months = useMemo(() => data ? [...new Set(data.days.map(d => d.slice(0, 7)))].sort() : [], [data])
  const first = data?.days[0] ?? '', last = data?.days.at(-1) ?? ''
  // ช่วงวันที่ (from/to ว่าง = ไม่จำกัด) · ถ้าตรงกับเดือนเต็มพอดี จะถือเป็นโหมด "เดือน"
  const month = !from && !to ? 'all' : months.find(m => from === `${m}-01` && to === monthEnd(m)) ?? 'custom'
  const preset = month !== 'custom' ? month : from === last && to === last ? 'last1' : from === addDays(last, -6) && to === last ? 'last7' : 'custom'
  const days = useMemo(() => data ? data.days.filter(d => (!from || d >= from) && (!to || d <= to)) : [], [data, from, to])
  const rows = useMemo(() => data ? data.rows.filter(r => (!from || r.date >= from) && (!to || r.date <= to)) : [], [data, from, to])
  const activeMonths = useMemo(() => months.filter(m => days.some(d => d.startsWith(m))), [months, days])
  const t = useMemo(() => totals(rows, days), [rows, days])
  const periodLabel = month === 'all' ? (days.length ? `${dayName(days[0])} – ${dayName(days.at(-1)!)}` : '')
    : month !== 'custom' ? monthName(month, true)
    : (from || first) === (to || last) ? dayName(from || first) : `${dayName(from || first)} – ${dayName(to || last)}`
  const choose = (v: string) => {
    if (v === 'all') { setFrom(''); setTo('') }
    else if (v === 'last1') { setFrom(last); setTo(last) }
    else if (v === 'last7') { setFrom(addDays(last, -6)); setTo(last) }
    else if (v === 'custom') { setFrom(from || first); setTo(to || last) }
    else { setFrom(`${v}-01`); setTo(monthEnd(v)) }
  }
  const pickFrom = (v: string) => { if (!v) return; setFrom(v); if (v > (to || last)) setTo(v) }
  const pdata = useMemo(() => productData(data?.products, data?.productDates), [data])
  const curP = useMemo(() => makePeriod(from || first, to || last, data?.days ?? []), [from, to, first, last, data])
  const prevP = useMemo(() => previousPeriod(curP, data?.days ?? []), [curP, data])
  const [curName, prevName] = month === 'all' ? ['ทั้งหมด', 'ช่วงก่อนหน้า'] : month !== 'custom' ? [monthName(month, true), 'เดือนก่อน'] : preset === 'last1' ? ['วันล่าสุด', 'วันก่อนหน้า'] : preset === 'last7' ? ['7 วันล่าสุด', '7 วันก่อนหน้า'] : ['ช่วงที่เลือก', 'ช่วงก่อนหน้า']
  const pickTo = (v: string) => { if (!v) return; setTo(v); if (v < (from || first)) setFrom(v) }

  return <div className="min-h-full text-gray-900">
    <header className="border-b border-gray-200 bg-white px-5 py-5 sm:px-8">
      <div className="text-xs tracking-wider font-semibold text-blue-700">TELESALES CRM · FUXIAN TEAM</div>
      <h1 className="text-2xl font-bold mt-1">CRM ทีมเทเลเซลล์</h1>
      <p className="text-sm text-gray-500 mt-2 max-w-3xl">ติดตามผลงานทีมโทรขาย: โทรไปกี่สาย ลูกค้ารับกี่สาย ปิดการขายได้กี่ออเดอร์ และยอดเงินเท่าไร แยกตามพนักงานและรายวัน{data?.days.length ? ` · ข้อมูล ${dayName(data.days[0])} – ${dayName(data.days.at(-1)!)}` : ''} · น้องฟ้าใสลงจากรูปรายงานในกลุ่ม LINE ให้อัตโนมัติ หรือกรอกเองในแท็บ “บันทึกรายงาน”</p>
    </header>

    <div className="p-4 sm:p-6 max-w-[1400px] mx-auto space-y-5">
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="ส่วนของหน้า CRM">
          {([['overview', Headphones, 'ภาพรวม'], ['agents', Users, 'พนักงานขาย'], ['entry', ClipboardPen, 'บันทึกรายงาน']] as const).map(([v, Icon, label]) =>
            <button key={v} role="tab" aria-selected={tab === v} onClick={() => go(v)} className={`rounded-lg px-4 py-2.5 text-sm flex items-center gap-2 border ${tab === v ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-gray-700 border-gray-200 hover:border-blue-300'}`}><Icon size={16} aria-hidden />{label}</button>)}
        </div>
        {tab !== 'entry' && data && <div className="flex flex-wrap items-end gap-2 text-xs text-gray-500">
          <label className="flex flex-col gap-1">ช่วงเวลา
            <select value={preset} onChange={e => choose(e.target.value)} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900">
              <option value="all">ทุกวัน</option>
              <option value="last1">วันล่าสุด ({dayName(last)})</option>
              <option value="last7">7 วันล่าสุด</option>
              {months.map(m => <option key={m} value={m}>ทั้งเดือน {monthName(m, true)}</option>)}
              <option value="custom">เลือกวันเอง…</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">จากวันที่
            <input type="date" value={from || first} min={first} max={last} onChange={e => pickFrom(e.target.value)} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900" />
          </label>
          <label className="flex flex-col gap-1">ถึงวันที่
            <input type="date" value={to || last} min={first} max={last} onChange={e => pickTo(e.target.value)} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900" />
          </label>
          {month !== 'all' && <button type="button" onClick={() => choose('all')} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 hover:border-blue-300">ล้างตัวกรอง</button>}
        </div>}
      </div>
      {tab !== 'entry' && data && month !== 'all' && <p className="-mt-2 text-xs text-gray-500">กำลังดู: <b className="text-gray-800">{periodLabel}</b> · มีรายงาน {days.length} วัน</p>}

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {!data && !error && <p role="status" className="text-sm text-gray-500">กำลังโหลดข้อมูล…</p>}
      {data && !data.dbReady && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">ตอนนี้แสดงเฉพาะข้อมูลจากรูปรายงาน · ระบบบันทึกรายงานใหม่ยังไม่พร้อม เพราะยังไม่ได้สร้างตารางในฐานข้อมูล (ผู้ดูแลรันไฟล์ db/crm-telesales.sql ครั้งเดียว)</div>}

      {data && tab !== 'entry' && !days.length && <div className="glass-card p-6 text-sm text-gray-500">ไม่มีรายงานในช่วงวันที่เลือก ลองเลือกช่วงอื่น หรือกด “ล้างตัวกรอง”</div>}
      {data && days.length > 0 && tab === 'overview' && <Overview data={data} rows={rows} days={days} month={month} endAt={to || last} pdata={pdata} onEdit={() => go('entry')} onSaved={() => setVersion(v => v + 1)} cur={curP} prev={prevP} curName={curName} prevName={prevName} months={months} activeMonths={activeMonths} periodLabel={periodLabel} />}
      {data && days.length > 0 && tab === 'agents' && <Agents rows={rows} periodLabel={periodLabel} />}
      {data && tab === 'entry' && <Entry data={data} onSaved={() => setVersion(v => v + 1)} />}
    </div>
  </div>
}

/** ③ ยอดขายตามช่วงเวลา: กราฟ + ตาราง เลือกดูรายวัน / รายสัปดาห์ / รายเดือน (รวมกราฟรายวัน ตารางรายวัน และตารางรายเดือนเดิมไว้ที่เดียว) */
type Grain = 'day' | 'week' | 'month'
const weekStart = (d: string) => { const [y, m, dd] = d.split('-').map(Number); const wd = (new Date(Date.UTC(y, m - 1, dd)).getUTCDay() + 6) % 7; return addDays(d, -wd) }
function TrendPanel({ data, rows, days, month, months, activeMonths, periodLabel, onEdit }: { data: Data; rows: AgentDay[]; days: string[]; month: string; months: string[]; activeMonths: string[]; periodLabel: string; onEdit: () => void }) {
  const [grain, setGrain] = useState<Grain>('day')
  const unit = grain === 'day' ? 'วัน' : grain === 'week' ? 'สัปดาห์' : 'เดือน'
  const monthly = byMonth(data.rows, data.days)
  const shown = month === 'all' ? monthly : monthly.filter(m => activeMonths.includes(m.month))
  const best = [...monthly].sort((a, b) => (b.perDay ?? 0) - (a.perDay ?? 0))[0]
  const color = (d: string) => MONTH_COLORS[months.indexOf(d.slice(0, 7)) % MONTH_COLORS.length]
  const weeks = useMemo(() => {
    const keys = [...new Set(days.map(weekStart))]
    return keys.map(k => { const ds = days.filter(d => weekStart(d) === k), rs = rows.filter(r => weekStart(r.date) === k), end = addDays(k, 6); return { key: k, from: ds[0], to: ds.at(-1)!, label: `${shortDay(k)}–${shortDay(end)}`, ...totals(rs, ds) } })
  }, [rows, days])
  const chartData = grain === 'day' ? byDay(rows, days).map(d => ({ key: d.date, label: dayName(d.date), sales: d.sales, orders: d.orders, calls: d.calls, answered: d.answered, center: d.centerSales, color: TONE_STYLE[salesTone(d.sales)].bar }))
    : grain === 'week' ? weeks.map(w => ({ key: w.key, label: `สัปดาห์ ${w.label}`, sales: w.sales, orders: w.orders, calls: w.calls, answered: w.answered, center: w.centerSales, color: color(w.key) }))
    : shown.map(m => ({ key: m.month, label: monthName(m.month, true), sales: m.sales, orders: m.orders, calls: m.calls, answered: m.answered, center: m.centerSales, color: color(m.month + '-01') }))
  const avg = chartData.length ? chartData.reduce((s, d) => s + d.sales, 0) / chartData.length : null
  return <>
    <section className="glass-card p-5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3"><h2 className="font-semibold">ยอดขายตามช่วงเวลา · {periodLabel}</h2>
        <div role="radiogroup" aria-label="ดูเป็น" className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5 text-sm">{([['day', 'รายวัน'], ['week', 'รายสัปดาห์'], ['month', 'รายเดือน']] as const).map(([v, l]) => <button key={v} role="radio" aria-checked={grain === v} onClick={() => setGrain(v)} className={`rounded-md px-3 py-1.5 ${grain === v ? 'bg-blue-700 text-white' : 'text-gray-600 hover:text-blue-700'}`}>{l}</button>)}</div></div>
      <Explain>แท่งหนึ่งแท่ง = ยอดขาย 1 {unit} {grain === 'day' ? 'สีบอกระดับยอด (เขียว/เหลือง/แดง)' : 'สีบอกเดือน'} เส้นประ = ค่าเฉลี่ยต่อ{unit} แท่งที่สูงกว่าเส้นคือ{unit}ที่ขายได้ดีกว่าปกติ ชี้หรือแตะที่แท่งเพื่อดูรายละเอียด · ตัวกรองวันที่ด้านบนใช้กับกราฟและตารางนี้</Explain>
      <div className="h-72" role="img" aria-label={`กราฟแท่งยอดขาย${unit === 'วัน' ? 'รายวัน' : unit === 'สัปดาห์' ? 'รายสัปดาห์' : 'รายเดือน'}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#EEF2F8" />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B7280' }} interval="preserveStartEnd" minTickGap={24} tickLine={false} />
            <YAxis tick={{ fontSize: 11, fill: '#6B7280' }} tickFormatter={v => v >= 1000 ? `${Math.round(v / 1000)}k` : v} width={40} tickLine={false} axisLine={false} />
            <Tooltip cursor={{ fill: '#EFF6FF' }} content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const d = payload[0].payload as typeof chartData[number]
              return <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-lg"><div className="font-semibold text-gray-900">{d.label}</div><div>ยอดขาย {baht(d.sales)} บาท</div><div className="text-gray-500">{d.orders} ออเดอร์ · โทร {num(d.calls)} · รับ {num(d.answered)}</div>{d.center > 0 && <div className="text-gray-500">ในนี้มาจากศูนย์ {baht(d.center)} บาท</div>}</div>
            }} />
            {avg !== null && <ReferenceLine y={avg} stroke="#94A3B8" strokeDasharray="4 4" label={{ value: `เฉลี่ย ${baht(avg)}`, position: 'insideTopRight', fontSize: 11, fill: '#64748B' }} />}
            <Bar dataKey="sales" radius={[3, 3, 0, 0]}>{chartData.map(d => <Cell key={d.key} fill={d.color} />)}</Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {grain === 'day' && <ToneLegend />}
      {grain !== 'day' && activeMonths.length > 1 && <div className="flex flex-wrap gap-4 text-xs text-gray-500">{months.filter(m => activeMonths.includes(m)).map(m => [m, months.indexOf(m)] as const).map(([m, i]) => <span key={m} className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: MONTH_COLORS[i % MONTH_COLORS.length] }} />{monthName(m, true)}</span>)}</div>}
    </section>

    {grain === 'day' && <Daily rows={rows} days={days} periodLabel={periodLabel} onEdit={onEdit} />}
    {grain === 'week' && <section className="glass-card p-5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="font-semibold">ตารางรายสัปดาห์ · {periodLabel}</h2><ExportButton rows={rows} name={periodLabel.replace(/\s+/g, '')} /></div>
      <Explain>สัปดาห์นับ จันทร์–อาทิตย์ · สัปดาห์ล่าสุดอยู่บนสุด · สัปดาห์แรกและสุดท้ายอาจไม่ครบ 6 วันทำงาน ให้ดู “เฉลี่ยต่อวัน” ประกอบ</Explain>
      <div className="overflow-x-auto"><table className="tbl w-full text-sm whitespace-nowrap tabular-nums">
        <thead><tr className="text-left text-xs text-gray-500">{['สัปดาห์', 'วันที่มีรายงาน', 'ยอดขาย', `ต้นทุน ${CRM_COGS_PCT}%`, 'เหลือ', 'เฉลี่ยต่อวัน', 'ออเดอร์', 'โทรออก', 'รับสาย %', 'ปิดการขาย %', 'เฉลี่ย/ออเดอร์', 'จากศูนย์'].map((h, i) => <th key={h} className={`py-2 px-2 font-medium ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
        <tbody>{[...weeks].reverse().map((w, i, arr) => { const prev = arr[i + 1]; return <tr key={w.key}>
          <td className="py-2.5 px-2 font-medium">{w.label}</td><td className="px-2 text-right">{w.days}</td><td className="px-2 text-right font-medium">{baht(w.sales)}</td><td className="px-2 text-right text-red-600">{baht(crmLeft(w.sales).cogs)}</td><td className="px-2 text-right font-semibold text-green-700">{baht(crmLeft(w.sales).left)}</td>
          <td className="px-2 text-right">{baht(w.perDay)}{prev && w.perDay !== null && prev.perDay !== null && w.perDay !== prev.perDay && <span className={`ml-1 text-[11px] ${w.perDay > prev.perDay ? 'text-green-700' : 'text-red-600'}`}>{w.perDay > prev.perDay ? '▲' : '▼'}</span>}</td>
          <td className="px-2 text-right">{num(w.orders)}</td><td className="px-2 text-right">{num(w.calls)}</td><td className="px-2 text-right">{pct(w.answerRate)}</td><td className="px-2 text-right">{pct(w.conv)}</td><td className="px-2 text-right">{baht(w.aov)}</td><td className="px-2 text-right text-gray-500">{w.centerSales ? baht(w.centerSales) : '–'}</td>
        </tr> })}</tbody>
      </table></div>
    </section>}
    {grain === 'month' && <>
    {shown.length > 0 && <section className="glass-card p-5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="font-semibold">ตารางรายเดือน</h2><ExportButton rows={rows} name={periodLabel.replace(/\s+/g, '')} /></div>
      <Explain>{month === 'custom' && 'ตารางนี้แสดงยอดทั้งเดือน ไม่ใช่เฉพาะวันที่เลือก · '}เดือนที่ข้อมูลยังไม่ครบเดือนจะมียอดรวมน้อยกว่า ให้ดูคอลัมน์ “เฉลี่ยต่อวัน” เพื่อเทียบกันอย่างยุติธรรม · คอลัมน์สุดท้ายเทียบกับยอดในรูปรายงานสรุปของเดือนนั้น</Explain>
      <div className="overflow-x-auto"><table className="tbl w-full text-sm whitespace-nowrap tabular-nums">
        <thead><tr className="text-left text-xs text-gray-500 border-b">{['เดือน', 'วันที่มีรายงาน', 'ยอดขาย', `ต้นทุน ${CRM_COGS_PCT}%`, 'เหลือ', 'เฉลี่ยต่อวัน', 'ออเดอร์', 'โทรออก', 'รับสาย', 'ปิดการขาย', 'เฉลี่ย/ออเดอร์', 'ยอดในรายงานสรุป'].map((h, i) => <th key={h} className={`py-2 px-2 font-medium ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
        <tbody>{shown.map(m => {
          const off = OFFICIAL_MONTH_TOTALS.find(o => o.month === m.month), inRange = off ? data.rows.filter(r => r.date >= off.from && r.date <= off.to).reduce((x, r) => x + r.sales, 0) : 0, diff = off ? off.sales - inRange : null, partial = !!off && data.days.some(d => d.startsWith(m.month) && d > off.to)
          return <tr key={m.month} className="border-b border-gray-100">
            <td className="py-2.5 px-2 font-medium">{monthName(m.month, true)}</td><td className="px-2 text-right">{m.days}</td><td className="px-2 text-right">{baht(m.sales)}</td><td className="px-2 text-right text-red-600">{baht(crmLeft(m.sales).cogs)}</td><td className="px-2 text-right font-semibold text-green-700">{baht(crmLeft(m.sales).left)}</td>
            <td className={`px-2 text-right ${month === 'all' && best?.month === m.month ? 'text-green-700 font-semibold' : ''}`}>{baht(m.perDay)}</td>
            <td className="px-2 text-right">{num(m.orders)}</td><td className="px-2 text-right">{num(m.calls)}</td><td className="px-2 text-right">{pct(m.answerRate)}</td><td className="px-2 text-right">{pct(m.conv)}</td><td className="px-2 text-right">{baht(m.aov)}</td>
            <td className="px-2 text-right">{off ? <>{baht(off.sales)}<span className={`block text-[11px] ${diff === 0 ? 'text-green-700' : 'text-amber-700'}`}>{diff === 0 ? 'ตรงกับรายวัน' : `ต่างจากรายวัน ${diff! > 0 ? '+' : ''}${baht(diff)}`}</span>{partial && <span className="block text-[11px] text-gray-400">รายงานสรุปถึง {Number(off.to.slice(8))} {MONTHS[Number(off.to.slice(5, 7))]} · เทียบเฉพาะช่วงนี้</span>}</> : <span className="text-gray-400">ไม่มี</span>}</td>
          </tr>
        })}</tbody>
      </table></div>
      {shown.some(m => m.month === '2026-09' || m.month === '2026-10') && <details className="rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 ring-1 ring-amber-200">
        <summary className="cursor-pointer font-semibold">ทำไมยอดรายวันกับยอดในรายงานสรุปไม่ตรงกัน</summary>
        <p className="mt-2">ตัวเลขในหน้านี้ตรวจซ้ำกับรูปรายงานรายวันครบทั้ง 60 รูปแล้ว ตรงทุกตัว ส่วนที่ต่างกันมาจากรายงานต้นทางเอง ไม่ใช่การอ่านผิด:</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-5">
          {shown.some(m => m.month === '2026-09') && <>
            <li><b>ก.ย.:</b> ไม่มีรูปรายงานรายวันของ <b>พ. 23 ก.ย.</b> (เป็นวันทำงาน) ยอดวันนั้นจึงไม่อยู่ในหน้านี้ แต่อาจอยู่ในรายงานสรุป</li>
            <li><b>ก.ย.:</b> ทั้งเดือน มิลติออยล์ P3 ในรายงานรายวันน้อยกว่ารายงานสรุป 2,180 บาท แต่ P6 มากกว่า 2,050 บาท หักลบกันแล้วรายงานสรุปมากกว่า 130 บาท</li>
          </>}
          {shown.some(m => m.month === '2026-10') && <>
            <li><b>ต.ค.:</b> โคคิวเท็น P5 <b>3,090 บาท</b> ขึ้นในรายงานรายวันทั้ง ศ. 16 และ ส. 17 ต.ค. แต่รายงานสรุปนับแค่ครั้งเดียว อาจเป็นออเดอร์เดียวกันที่ลงซ้ำ</li>
            <li><b>ต.ค.:</b> มิลติออยล์ P3 <b>1,090 บาท</b> อยู่ในรายงานรายวันช่วง 1–10 ต.ค. แต่ไม่อยู่ในรายงานสรุป (อาจถูกยกเลิก)</li>
            <li><b>ต.ค.:</b> รูปวันที่ <b>7 ต.ค.</b> ตารางทีมบอกยอด 8,860 บาท แต่ตารางสินค้าในรูปเดียวกันรวมได้ 11,040 บาท (ต่างกัน 2,180) หน้านี้ใช้ยอดจากตารางทีม</li>
            <li><b>ต.ค.:</b> รายงานสรุป “1–3 ต.ค.” ไม่ได้นับยอดวันที่ 1 ต.ค. (11,690 บาท) แต่ไปรวมอยู่ในรายงานสรุปช่วงถัดไป ยอดทั้งเดือนจึงไม่กระทบ</li>
          </>}
        </ul>
        <p className="mt-1.5">ควรให้ทีมเช็กออเดอร์ข้างบนในระบบหลังบ้านว่ายอดไหนถูก ถ้าต้องแก้ ให้กรอกรายงานวันนั้นใหม่ในแท็บ “บันทึกรายงาน” ตัวเลขที่กรอกจะแทนที่ของเดิม</p>
      </details>}
    </section>}
    </>}
  </>
}

/** วันต่อวัน: วันที่เลือก (ค่าเริ่มต้น = วันล่าสุดที่มีรายงาน) เทียบกับวันทำงานก่อนหน้า หรือวันเดียวกันของสัปดาห์ก่อน */
function DayVsDay({ data, pdata, endAt, extra }: { data: Data; pdata: ProductData; endAt: string; extra?: React.ReactNode }) {
  const days = data.days, last = days.at(-1) ?? ''
  const pickDay = (d: string) => days.filter(x => x <= d).at(-1) ?? last
  const [day, setDay] = useState(pickDay(endAt || last))
  useEffect(() => { setDay(pickDay(endAt || last)) }, [endAt, last]) // eslint-disable-line react-hooks/exhaustive-deps
  const [vs, setVs] = useState<'prev' | 'lastweek'>('prev')
  const other = vs === 'prev' ? days.filter(d => d < day).at(-1) ?? '' : addDays(day, -7)
  const cur = useMemo(() => makePeriod(day, day, days), [day, days])
  const prev = useMemo(() => makePeriod(other, other, days), [other, days])
  const gap = vs === 'prev' && other ? Math.round((Date.parse(day) - Date.parse(other)) / 86400000) : 1
  const curName = day === last ? 'วันล่าสุด' : 'วันที่เลือก'
  const prevName = vs === 'lastweek' ? 'วันเดียวกันสัปดาห์ก่อน' : gap === 1 ? 'เมื่อวาน (วันก่อนหน้า)' : 'วันทำงานก่อนหน้า'
  const sel = 'rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900'
  return <Comparison rows={data.rows} pdata={pdata} cur={cur} prev={prev} curName={curName} prevName={prevName} title={`วันต่อวัน · ${dayName(day)} เทียบ ${other ? dayName(other) : '—'}`}
    note={vs === 'prev' ? `เทียบกับวันที่มีรายงานก่อนหน้า${gap > 1 ? ` (ห่าง ${gap} วัน เพราะวันอาทิตย์/วันหยุดไม่มีรายงาน)` : ''} · ยอดรายวันขึ้นลงได้มาก ควรดู “7 วัน” ประกอบ` : 'เทียบกับวันเดียวกันของสัปดาห์ก่อน (เช่น จันทร์กับจันทร์) ตัดผลของวันในสัปดาห์ออก'}
    controls={<div className="flex flex-wrap items-end gap-2 text-xs text-gray-500">
      {extra}
      <label className="flex flex-col gap-1">วันที่ดู
        <select value={day} onChange={e => setDay(e.target.value)} className={sel}>{[...days].reverse().map(d => <option key={d} value={d}>{dayName(d)}{d === last ? ' (ล่าสุด)' : ''}</option>)}</select>
      </label>
      <label className="flex flex-col gap-1">เทียบกับ
        <select value={vs} onChange={e => setVs(e.target.value as 'prev' | 'lastweek')} className={sel}><option value="prev">วันก่อนหน้า (เมื่อวาน)</option><option value="lastweek">วันเดียวกันสัปดาห์ก่อน</option></select>
      </label>
    </div>} />
}

/** ② เปรียบเทียบผลงาน: เลือกเทียบแบบ 7 วัน / เดือนชนเดือน / ช่วงที่เลือกเอง ในส่วนเดียว */
type CompareMode = 'day' | 'week' | 'month' | 'period'
function ComparePanel({ data, months, pdata, focus, endAt, cur, prev, curName, prevName, periodLabel, filtered }: { data: Data; months: string[]; pdata: ProductData; focus: string; endAt: string; cur: Period; prev: Period; curName: string; prevName: string; periodLabel: string; filtered: boolean }) {
  const [mode, setMode] = useState<CompareMode>('day')
  useEffect(() => { if (filtered) setMode('period') }, [filtered, cur.from, cur.to])
  const picker = <label className="flex flex-col gap-1 text-xs text-gray-500">เทียบแบบ
    <span role="radiogroup" aria-label="เทียบแบบ" className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5 text-sm">{([['day', 'วันต่อวัน'], ['week', '7 วัน'], ['month', 'เดือนชนเดือน'], ['period', 'ช่วงที่เลือกเอง']] as const).map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={mode === v} onClick={() => setMode(v)} className={`rounded-md px-3 py-1.5 ${mode === v ? 'bg-blue-700 text-white' : 'text-gray-600 hover:text-blue-700'}`}>{l}</button>)}</span>
  </label>
  if (mode === 'day') return <DayVsDay data={data} pdata={pdata} endAt={endAt} extra={picker} />
  if (mode === 'week') return <Week rows={data.rows} days={data.days} pdata={pdata} endAt={endAt} extra={picker} />
  if (mode === 'month') return <MonthVsMonth data={data} months={months} pdata={pdata} focus={focus} extra={picker} />
  return <Comparison rows={data.rows} pdata={pdata} cur={cur} prev={prev} curName={curName} prevName={prevName} title={`ช่วงที่เลือก · ${periodLabel}`} controls={picker}
    note={filtered ? 'เทียบกับช่วงก่อนหน้าที่ยาวเท่ากันให้อัตโนมัติ (ถ้าเลือกทั้งเดือน จะเทียบกับเดือนก่อน)' : 'ตอนนี้ตัวกรองด้านบนเป็น “ทุกวัน” จึงไม่มีช่วงก่อนหน้าให้เทียบ · เลือกช่วงเวลาหรือวันที่จากตัวกรองด้านบนก่อน'} />
}

/** กลุ่มความสำคัญของหน้าภาพรวม */
const TIERS = [
  { title: 'ดูทุกเช้า', en: 'Daily Must-see', desc: 'เดือนนี้ไปตามเป้าไหม และผลงานดีขึ้นหรือแย่ลง (เลือกเทียบวันต่อวัน / 7 วัน / เดือนชนเดือน / ช่วงที่เลือกเองได้)', bar: 'bg-blue-600', chip: 'border-blue-200', dot: 'bg-blue-600', text: 'text-blue-800' },
  { title: 'เจาะหาสาเหตุ', en: 'Drill-down', desc: 'ดูยอดรายวัน รายสัปดาห์ หรือรายเดือน หาว่าช่วงไหนผิดปกติ', bar: 'bg-sky-500', chip: 'border-sky-200', dot: 'bg-sky-500', text: 'text-sky-800' },
  { title: 'วิเคราะห์ & ประชุม', en: 'Review', desc: 'เทียบเดือน เทียบช่วงเวลา สรุปรายเดือน', bar: 'bg-violet-500', chip: 'border-violet-200', dot: 'bg-violet-500', text: 'text-violet-800' },
  { title: 'ตรวจข้อมูล', en: 'Data Check', desc: 'ความถูกต้องของออเดอร์ ไม่ต้องดูทุกวัน', bar: 'bg-gray-400', chip: 'border-gray-200', dot: 'bg-gray-400', text: 'text-gray-700' },
]
function TierHeader({ tier }: { tier: number }) {
  const t = TIERS[tier]
  return <div className="flex items-center gap-3 pt-3">
    <span className={`h-8 w-1.5 rounded-full ${t.bar}`} aria-hidden />
    <div><div className={`text-sm font-bold ${t.text}`}>{t.title} <span className="font-medium text-gray-400">· {t.en}</span></div><div className="text-xs text-gray-500">{t.desc}</div></div>
  </div>
}
/** เลขลำดับมุมซ้ายบนของแต่ละส่วน (อ่านจาก data-no) */
const RANKED = 'relative before:absolute before:-left-2 before:-top-2 before:z-[1] before:grid before:h-6 before:w-6 before:place-items-center before:rounded-full before:bg-gray-900 before:text-[11px] before:font-bold before:text-white before:content-[attr(data-no)] before:shadow'
/** ตกแต่งตารางทั้งหน้า: หัวตารางมีพื้น แถวสลับสี ชี้แล้วไฮไลต์ ตัวเลขชิดขวาอ่านง่าย */
const TABLE_STYLE = '[&_table]:border-separate [&_table]:border-spacing-0 [&_thead_th]:bg-slate-50 [&_thead_th]:text-slate-600 [&_thead_th]:border-b [&_thead_th]:border-slate-200 [&_thead_th:first-child]:rounded-l-lg [&_thead_th:last-child]:rounded-r-lg [&_tbody_tr:nth-child(even):not(.focus-row)>td]:bg-slate-50/60 [&_tbody_tr:hover>td]:bg-blue-50/60 [&_tbody_td]:transition-colors'

function Overview({ data, rows, days, month, months, activeMonths, periodLabel, cur, prev, curName, prevName, endAt, pdata, onEdit, onSaved }: { data: Data; rows: AgentDay[]; days: string[]; month: string; months: string[]; activeMonths: string[]; periodLabel: string; cur: Period; prev: Period; curName: string; prevName: string; endAt: string; pdata: ProductData; onEdit: () => void; onSaved: () => void }) {
  const focus = activeMonths.at(-1) ?? months.at(-1) ?? ''
  // ลำดับความสำคัญ: 4 กลุ่ม (tier) ตามความถี่ที่ควรดู
  const jump: [string, string, number][] = [['ov-profit', 'เหลือหลังต้นทุน', 0], ['ov-target', 'เป้า & คาดการณ์', 0], ['ov-campaign', 'ยอดตามแคมเปญ', 0], ['ov-range', 'เทียบกับรูปสรุป', 0], ['ov-compare', 'เปรียบเทียบผลงาน', 0], ['ov-focus', 'โปรที่เน้นขาย', 0], ['ov-trend', 'ยอดตามช่วงเวลา', 1], ['ov-check', 'ตรวจออเดอร์', 3]]
  const no = (id: string) => jump.findIndex(j => j[0] === id) + 1
  return <div className={`space-y-5 ${TABLE_STYLE}`}>
    <nav aria-label="ไปยังส่วนต่างๆ ของภาพรวม" className="sticky top-0 z-10 -mx-1 flex gap-2 overflow-x-auto bg-white/90 px-1 py-2 backdrop-blur">
      {jump.map(([id, label, tier], i) => <a key={id} href={`#${id}`} onClick={e => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }} className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border bg-white px-2.5 py-1.5 text-xs text-gray-700 hover:shadow-sm ${TIERS[tier].chip}`}><span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold text-white ${TIERS[tier].dot}`}>{i + 1}</span>{label}</a>)}
    </nav>
    <TierHeader tier={0} />
    <div id="ov-profit" className={`scroll-mt-14 ${RANKED}`} data-no={no('ov-profit')}><CrmProfit sales={rows.reduce((s, r) => s + r.sales, 0)} days={days.length} periodLabel={periodLabel} /></div>
    <div id="ov-target" className={`scroll-mt-14 ${RANKED}`} data-no={no('ov-target')}><TargetPanel rows={data.rows} days={data.days} month={focus} targets={data.targets ?? []} user={data.user} dbReady={data.dbReady} onSaved={onSaved} /></div>

    <div id="ov-campaign" className={`scroll-mt-14 ${RANKED}`} data-no={no('ov-campaign')}><CampaignPanel campaigns={data.campaigns} month={month === 'all' ? today().slice(0, 7) : focus} currentMonth={today().slice(0, 7)} /></div>

    <div id="ov-range" className={`scroll-mt-14 ${RANKED}`} data-no={no('ov-range')}><RangePanel ranges={data.ranges ?? []} rows={data.rows} days={data.days} pdata={pdata} /></div>

    <div id="ov-compare" className={`scroll-mt-14 ${RANKED}`} data-no={no('ov-compare')}><ComparePanel data={data} months={months} pdata={pdata} focus={focus} endAt={endAt} cur={cur} prev={prev} curName={curName} prevName={prevName} periodLabel={periodLabel} filtered={month !== 'all'} /></div>

    <div id="ov-focus" className={`scroll-mt-14 ${RANKED}`} data-no={no('ov-focus')}><FocusPanel cur={cur} prev={prev} curName={curName} prevName={prevName} pdata={pdata} /></div>

    <TierHeader tier={1} />
    <div id="ov-trend" className={`scroll-mt-14 space-y-5 ${RANKED}`} data-no={no('ov-trend')}><ToneDaysBar rows={data.rows} days={data.days} months={months} month={focus} currentMonth={today().slice(0, 7)} /><TrendPanel data={data} rows={rows} days={days} month={month} months={months} activeMonths={activeMonths} periodLabel={periodLabel} onEdit={onEdit} /></div>

    <TierHeader tier={3} />
    <div id="ov-check" className={`scroll-mt-14 ${RANKED}`} data-no={no('ov-check')}><IntegrityCheck rows={rows} days={days} pdata={pdata} /></div>

    <section className="glass-card p-5">
      <h2 className="font-semibold">คำอธิบายศัพท์</h2>
      <dl className="mt-3 grid sm:grid-cols-[max-content_1fr] gap-x-6 gap-y-2.5 text-sm">
        {[['โทรรวม', 'จำนวนสายที่พนักงานโทรออกไปหาลูกค้า'], ['รับสาย / ไม่รับสาย', 'ลูกค้ารับโทรศัพท์หรือไม่ ถ้าไม่รับ ก็ยังไม่ได้คุยกัน'], ['Talk time (เวลาคุย)', 'เวลาที่คุยกับลูกค้าจริงในวันนั้น'], ['อัตราปิดการขาย (Con%)', 'ออเดอร์ ÷ สายที่รับ คือคุยกับลูกค้า 100 คน ขายได้กี่คน'], ['เฉลี่ย/ออเดอร์ (Size)', 'ยอดเงิน ÷ จำนวนออเดอร์ ลูกค้าซื้อครั้งละกี่บาทโดยเฉลี่ย'], [CENTER_LABEL, 'ออเดอร์ที่ไม่ได้มาจากพนักงานคนใดโดยตรง รวมในยอดทีมแล้ว แต่ไม่มีข้อมูลการโทร'], ['P3, P4, P6, P8', 'ขนาดแพ็กสินค้า เช่น P3 = ชุด 3 กล่อง']].map(([k, v]) => <div key={k} className="contents"><dt className="font-medium text-gray-800">{k}</dt><dd className="text-gray-500">{v}</dd></div>)}
      </dl>
      <details className="mt-4 text-xs text-gray-500"><summary className="cursor-pointer font-medium text-gray-700">ข้อควรรู้เกี่ยวกับข้อมูลจากรูปรายงาน</summary>
        <ul className="mt-2 list-disc pl-5 space-y-1 leading-relaxed">
          <li>ยอดรายวันรวมกันต่างจากรูปรายงานสรุปเล็กน้อย: ก.ย. 130 บาท, ต.ค. 2,000 บาท, พ.ย. ตรงกัน หน้านี้ใช้ยอดรายวันเป็นหลัก</li>
          <li>7 ต.ค. 69: ตารางพนักงานรวม 8,860 บาท แต่ตารางสินค้ารวม 11,040 บาท ใช้ 8,860</li>
          <li>16–17 ต.ค. 69: ออเดอร์โคคิวเท็น P5 ราคา 3,090 บาท อยู่ในรายงานทั้งสองวัน อาจนับซ้ำ 1 ครั้ง</li>
          <li>ไม่มีรายงานวันอาทิตย์ และวันที่ 1–2, 23 ก.ย. · 13, 23 ต.ค. 69</li>
        </ul>
      </details>
    </section>
  </div>
}

/** เดือนชนเดือน: เลือก 2 เดือนมาเทียบกัน · ถ้าเดือนที่ดูยังไม่จบ เลือกเทียบเฉพาะวันที่ 1–N เท่ากันได้ */
function MonthVsMonth({ data, months, pdata, focus, extra }: { data: Data; months: string[]; pdata: ProductData; focus: string; extra?: React.ReactNode }) {
  const before = (m: string) => months[months.indexOf(m) - 1] ?? months[months.indexOf(m) + 1] ?? ''
  const [a, setA] = useState(focus)
  const [b, setB] = useState(before(focus))
  useEffect(() => { setA(focus); setB(before(focus)) }, [focus, months.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const last = data.days.at(-1) ?? ''
  const lastOfA = data.days.filter(d => d.startsWith(a)).at(-1) ?? ''
  const partial = !!a && lastOfA !== '' && lastOfA < monthEnd(a) && lastOfA === last
  const cutDay = partial ? Number(lastOfA.slice(8)) : 31
  const [same, setSame] = useState(true)
  const clip = (m: string) => { const e = monthEnd(m); const d = `${m}-${String(cutDay).padStart(2, '0')}`; return d < e ? d : e }
  const useSame = partial && same
  const cur = useMemo(() => makePeriod(`${a}-01`, useSame ? clip(a) : monthEnd(a), data.days), [a, useSame, data.days]) // eslint-disable-line react-hooks/exhaustive-deps
  const prev = useMemo(() => makePeriod(`${b}-01`, useSame ? clip(b) : monthEnd(b), data.days), [b, useSame, data.days]) // eslint-disable-line react-hooks/exhaustive-deps
  if (months.length < 2 || !a || !b) return null
  const sel = 'rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900'
  const nameA = monthName(a, true) + (useSame ? ` (1–${cutDay})` : ''), nameB = monthName(b, true) + (useSame ? ` (1–${Number(clip(b).slice(8))})` : '')
  return <Comparison rows={data.rows} pdata={pdata} cur={cur} prev={prev} curName={nameA} prevName={nameB} title={`เดือนชนเดือน · ${nameA} เทียบ ${nameB}`}
    note={partial ? `${monthName(a, true)} ยังไม่จบเดือน (มีข้อมูลถึงวันที่ ${cutDay}) ${useSame ? `จึงเทียบเฉพาะวันที่ 1–${cutDay} ของทั้งสองเดือนให้ยุติธรรม` : 'ยอดรวมจึงน้อยกว่าเดือนเต็ม ให้ดูค่าเฉลี่ยต่อวันประกอบ'}` : 'เทียบทั้งเดือน ดูค่าเฉลี่ยต่อวันประกอบ ถ้าจำนวนวันทำงานไม่เท่ากัน'}
    controls={<div className="flex flex-wrap items-end gap-2 text-xs text-gray-500">
      {extra}
      <label className="flex flex-col gap-1">เดือนที่ดู
        <select value={a} onChange={e => { setA(e.target.value); if (e.target.value === b) setB(before(e.target.value)) }} className={sel}>{months.map(m => <option key={m} value={m}>{monthName(m, true)}</option>)}</select>
      </label>
      <span className="pb-2.5">เทียบกับ</span>
      <label className="flex flex-col gap-1">เดือน
        <select value={b} onChange={e => setB(e.target.value)} className={sel}>{months.filter(m => m !== a).map(m => <option key={m} value={m}>{monthName(m, true)}</option>)}</select>
      </label>
      {partial && <label className="flex items-center gap-1.5 pb-2.5 text-gray-700"><input type="checkbox" checked={same} onChange={e => setSame(e.target.checked)} />เทียบวันที่ 1–{cutDay} เท่ากัน</label>}
    </div>} />
}

/** Data Integrity Check: เทียบยอดตารางทีม (รายพนักงาน) กับตารางสินค้า ในรูปรายงานวันเดียวกัน ต้องเท่ากัน */
function IntegrityCheck({ rows, days, pdata }: { rows: AgentDay[]; days: string[]; pdata: ProductData }) {
  const prod = new Map<string, number>()
  for (const [d, , v] of pdata.rows) prod.set(d, (prod.get(d) ?? 0) + v)
  const list = days.map(d => { const team = rows.filter(r => r.date === d).reduce((s, r) => s + r.sales, 0), p = prod.get(d); return { d, team, p, diff: p === undefined ? null : team - p } })
  const bad = list.filter(x => x.diff !== null && Math.abs(x.diff) >= 1), noProd = list.filter(x => x.p === undefined && x.team > 0)
  const checked = list.filter(x => x.p !== undefined).length
  return <section className="glass-card p-5 space-y-3">
    <h2 className="font-semibold">Data Integrity Check · ตรวจความถูกต้องของออเดอร์</h2>
    <Explain>ทุกวัน ระบบเทียบยอดรวมของ “ตารางทีม” (ยอดรายพนักงาน) กับ “ตารางสินค้า” ในรูปรายงานเดียวกัน ถ้าออเดอร์ลงครบ ทั้งสองตารางต้องเท่ากัน</Explain>
    <div className="flex flex-wrap gap-3 text-sm">
      <span className="rounded-lg bg-green-50 px-3 py-2 text-green-800 ring-1 ring-green-100">✓ ตรงกัน <b>{checked - bad.length}</b> จาก {checked} วัน</span>
      {bad.length > 0 && <span className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900 ring-1 ring-amber-200">⚠️ ไม่ตรง <b>{bad.length}</b> วัน</span>}
      {noProd.length > 0 && <span className="rounded-lg bg-gray-50 px-3 py-2 text-gray-600 ring-1 ring-gray-200">ไม่มีตารางสินค้า {noProd.length} วัน</span>}
    </div>
    {bad.length > 0 && <div className="overflow-x-auto"><table className="tbl w-full text-sm whitespace-nowrap tabular-nums">
      <thead><tr className="text-left text-xs text-gray-500 border-b">{['วันที่', 'ยอดตารางทีม', 'ยอดตารางสินค้า', 'ต่างกัน', 'ข้อสังเกต'].map((h, i) => <th key={h} className={`py-2 px-2 font-medium ${i && i < 4 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
      <tbody>{bad.map(x => <tr key={x.d} className="border-b border-gray-100"><td className="py-2 px-2 font-medium">{dayName(x.d)}</td><td className="px-2 text-right">{baht(x.team)}</td><td className="px-2 text-right">{baht(x.p!)}</td><td className="px-2 text-right text-amber-800 font-semibold">{x.diff! > 0 ? '+' : ''}{baht(x.diff)}</td>
        <td className="px-2 text-xs text-gray-600 whitespace-normal">{x.d === '2026-10-07' ? 'รายงานสรุปเดือน ต.ค. นับยอดนี้ตามตารางสินค้า (11,040) แสดงว่าตารางทีมน่าจะขาด มิลติออยล์ P3 2 ชุด (2,180 บาท) ที่ยังไม่ได้ระบุพนักงาน' : 'ให้ทีมเช็กออเดอร์วันนี้ในระบบหลังบ้าน'}</td></tr>)}</tbody>
    </table></div>}
  </section>
}

/** ดาวน์โหลดข้อมูลรายวันรายพนักงานเป็นไฟล์ CSV (เปิดใน Excel ได้ ภาษาไทยไม่เพี้ยน) */
function exportCsv(rows: AgentDay[], name: string) {
  const head = ['วันที่', 'พนักงาน', 'โทรรวม', 'รับสาย', 'ไม่รับสาย', 'เวลาคุย (นาที)', 'ออเดอร์', 'ยอดขาย (บาท)', 'ที่มา', 'หมายเหตุ']
  const src = { image: 'รูปรายงาน', web: 'กรอกบนเว็บ', bot: 'น้องฟ้าใส' }
  const cell = (v: unknown) => { const t = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t }
  const lines = [head, ...rows.map(r => [r.date, agentLabel(r.agent), r.calls, r.answered, r.missed, r.talkSeconds === null ? '' : Math.round(r.talkSeconds / 60), r.orders, r.sales, src[r.source], r.note])].map(l => l.map(cell).join(','))
  const url = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a'); a.href = url; a.download = `crm-telesales-${name}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function ExportButton({ rows, name }: { rows: AgentDay[]; name: string }) {
  return <button type="button" onClick={() => exportCsv(rows, name)} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:border-blue-300"><Download size={13} aria-hidden />ดาวน์โหลด Excel (CSV)</button>
}

/** Agent Performance Trend: เทรนด์รายคนรายเดือน + จุดที่ควรโค้ช (Coaching Insight) */
function AgentTrend({ rows }: { rows: AgentDay[] }) {
  const months = [...new Set(rows.map(r => r.date.slice(0, 7)))].sort()
  const people = [...new Set(rows.filter(r => r.agent !== CENTER).map(r => r.agent))].sort()
  const team = totals(rows.filter(r => r.agent !== CENTER), [])
  const teamTalkPerDay = (() => { const rs = rows.filter(r => r.agent !== CENTER); return rs.length ? team.talkSeconds / rs.length : null })()
  const teamAov = team.agentOrders ? rows.filter(r => r.agent !== CENTER).reduce((s, r) => s + r.sales, 0) / team.agentOrders : null
  const stat = (rs: AgentDay[]) => { const t = totals(rs, []); return { sales: t.sales, orders: t.orders, conv: t.agentConv, answer: t.answerRate, aov: t.orders ? t.sales / t.orders : null, talkPerOrder: t.orders && t.talkSeconds ? t.talkSeconds / t.orders : null, perDay: rs.length ? t.sales / rs.length : null, talkPerDay: rs.length ? t.talkSeconds / rs.length : null } }
  const arrow = (cur: number | null, prev: number | null, higherIsBetter = true) => cur === null || prev === null || prev === 0 || cur === prev ? null : (cur > prev) === higherIsBetter ? <span className="text-green-700">▲</span> : <span className="text-red-600">▼</span>
  if (!people.length) return null
  const insights = people.map(p => {
    const s = stat(rows.filter(r => r.agent === p)), out: string[] = []
    if (s.conv !== null && team.agentConv !== null && s.conv < team.agentConv * 0.85 && s.talkPerDay !== null && teamTalkPerDay !== null && s.talkPerDay > teamTalkPerDay) out.push(`คุยนานกว่าค่าเฉลี่ยทีม แต่ปิดการขายได้ ${pct(s.conv)} ต่ำกว่าทีม (${pct(team.agentConv)}) → โค้ชเรื่อง closing (การปิดการขาย) และการจัดการข้อโต้แย้งลูกค้า`)
    else if (s.conv !== null && team.agentConv !== null && s.conv < team.agentConv * 0.85) out.push(`อัตราปิดการขาย ${pct(s.conv)} ต่ำกว่าทีม (${pct(team.agentConv)}) → ทบทวนสคริปต์และข้อเสนอ (offer)`)
    if (s.answer !== null && team.answerRate !== null && s.answer < team.answerRate * 0.85) out.push(`ลูกค้ารับสาย ${pct(s.answer)} ต่ำกว่าทีม (${pct(team.answerRate)}) → ลองเปลี่ยนช่วงเวลาโทร หรือคัดรายชื่อลูกค้า (lead quality)`)
    if (s.aov !== null && teamAov !== null && s.aov < teamAov * 0.85) out.push(`ยอดต่อออเดอร์ ${baht(s.aov)} ต่ำกว่าทีม (${baht(teamAov)}) → ฝึก upsell (เสนอแพ็กใหญ่ขึ้น) เช่น P3 → P4/P6`)
    if (s.conv !== null && team.agentConv !== null && s.conv > team.agentConv * 1.15) out.push(`ปิดการขายเก่งกว่าทีม (${pct(s.conv)}) → ให้แชร์เทคนิคเป็น best practice ให้ทีม`)
    return { p, out }
  }).filter(x => x.out.length)
  return <section className="glass-card p-5 space-y-3">
    <h2 className="font-semibold">Agent Performance Trend · เทรนด์ผลงานรายคน (รายเดือน)</h2>
    <Explain>▲ ▼ เทียบกับเดือนก่อนของคนเดียวกัน · ยอด/วัน = ยอดขาย ÷ วันทำงาน · เวลาคุย/ออเดอร์ = ใช้เวลาคุยกี่นาทีต่อ 1 ออเดอร์ (ยิ่งน้อยยิ่งมีประสิทธิภาพ) · เดือนล่าสุดอาจยังไม่ครบเดือน</Explain>
    <div className="overflow-x-auto"><table className="tbl w-full text-sm whitespace-nowrap tabular-nums">
      <thead><tr className="text-left text-xs text-gray-500 border-b">{['พนักงาน', 'เดือน', 'ยอดขาย', 'ยอด/วัน', 'ออเดอร์', 'รับสาย %', 'ปิดการขาย % (Conversion)', 'ยอด/ออเดอร์ (AOV)', 'เวลาคุย/ออเดอร์'].map((h, i) => <th key={h} className={`py-2 px-2 font-medium ${i > 1 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
      <tbody>{people.map(p => months.map((m, i) => {
        const rs = rows.filter(r => r.agent === p && r.date.startsWith(m)); if (!rs.length) return null
        const s = stat(rs), prevM = months[i - 1], ps = prevM ? stat(rows.filter(r => r.agent === p && r.date.startsWith(prevM))) : null
        const has = ps && rows.some(r => r.agent === p && r.date.startsWith(prevM))
        return <tr key={p + m} className={`border-b border-gray-100 ${i === 0 ? 'border-t-2 border-t-gray-200' : ''}`}>
          <td className="py-2 px-2 font-medium">{i === 0 || !rows.some(r => r.agent === p && r.date.startsWith(months[i - 1])) ? agentLabel(p) : ''}</td><td className="px-2">{monthName(m)}</td>
          <td className="px-2 text-right">{baht(s.sales)}</td><td className="px-2 text-right">{baht(s.perDay)} {has && arrow(s.perDay, ps!.perDay)}</td><td className="px-2 text-right">{num(s.orders)}</td>
          <td className="px-2 text-right">{pct(s.answer)} {has && arrow(s.answer, ps!.answer)}</td><td className="px-2 text-right">{pct(s.conv)} {has && arrow(s.conv, ps!.conv)}</td>
          <td className="px-2 text-right">{baht(s.aov)} {has && arrow(s.aov, ps!.aov)}</td><td className="px-2 text-right">{s.talkPerOrder === null ? '—' : `${Math.round(s.talkPerOrder / 60)} นาที`} {has && arrow(s.talkPerOrder, ps!.talkPerOrder, false)}</td>
        </tr>
      }))}</tbody>
    </table></div>
    {insights.length > 0 && <div className="rounded-xl bg-blue-50/60 p-4 ring-1 ring-blue-100">
      <h3 className="text-sm font-semibold text-blue-900">Coaching Insight · จุดที่ควรโค้ช</h3>
      <ul className="mt-2 space-y-1.5 text-sm text-gray-700">{insights.map(x => <li key={x.p}><b>{agentLabel(x.p)}:</b> {x.out.join(' · ')}</li>)}</ul>
      <p className="mt-2 text-xs text-gray-500">เทียบกับค่าเฉลี่ยทีมในช่วงที่เลือก แจ้งเมื่อต่างจากทีมเกิน 15%</p>
    </div>}
  </section>
}

function Agents({ rows, periodLabel }: { rows: AgentDay[]; periodLabel: string }) {
  const list = byAgent(rows)
  const people = list.filter(a => a.agent !== CENTER)
  const avg = totals(rows, [])
  const tone = (v: number | null, ref: number | null) => v === null || ref === null ? '' : v >= ref ? 'text-green-700' : 'text-red-600'
  return <div className="space-y-5">
    <section className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">{list.map(a => <div key={a.agent} className="glass-card p-5 space-y-3">
      <div className="flex justify-between items-start gap-2"><div><div className="font-semibold">{a.label}</div><div className="text-xs text-gray-500">{a.agent === CENTER ? `มีออเดอร์ ${a.workDays} วัน` : `ทำงาน ${a.workDays} วัน`} · ล่าสุด {a.lastDate ? dayName(a.lastDate) : '—'}</div></div><span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 tabular-nums">{pct(a.share)}</span></div>
      <div className="text-2xl font-bold tabular-nums">{baht(a.sales)} <span className="text-sm font-medium text-gray-400">บาท</span></div>
      {a.agent === CENTER ? <p className="text-xs text-gray-500 leading-relaxed">{num(a.orders)} ออเดอร์ที่ลูกค้าสั่งเข้ามาเองหรือไม่ได้ระบุพนักงาน ไม่มีข้อมูลการโทร</p>
        : <dl className="grid grid-cols-2 gap-y-1.5 text-xs tabular-nums">
          <dt className="text-gray-500">โทรออก</dt><dd className="text-right">{num(a.calls)} สาย</dd>
          <dt className="text-gray-500">รับสาย</dt><dd className={`text-right ${tone(a.answerRate, avg.answerRate)}`}>{pct(a.answerRate)}</dd>
          <dt className="text-gray-500">ปิดการขาย</dt><dd className={`text-right ${tone(a.conv, avg.agentConv)}`}>{pct(a.conv)}</dd>
          <dt className="text-gray-500">ออเดอร์</dt><dd className="text-right">{num(a.orders)}</dd>
          <dt className="text-gray-500">เวลาคุย/วัน</dt><dd className="text-right">{a.talkPerDay === null ? '—' : `${Math.round(a.talkPerDay / 60)} นาที`}</dd>
        </dl>}
    </div>)}</section>
    <section className="glass-card p-5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="font-semibold">ตารางเทียบพนักงาน · {periodLabel}</h2><ExportButton rows={rows} name={periodLabel.replace(/\s+/g, '')} /></div>
      <Explain>สีเขียว = ดีกว่าค่าเฉลี่ยของพนักงานทุกคน สีแดง = ต่ำกว่า (รับสายเฉลี่ย {pct(avg.answerRate)} · ปิดการขายเฉลี่ย {pct(avg.agentConv)}) · ตัวเลขรวมทุกวันที่พนักงานมีชื่อในรายงาน</Explain>
      <div className="overflow-x-auto"><table className="tbl w-full text-sm whitespace-nowrap tabular-nums">
        <thead><tr className="text-left text-xs text-gray-500 border-b">{['พนักงาน', 'วันทำงาน', 'โทรออก', 'รับสาย', 'รับสาย %', 'เวลาคุย/วัน', 'ออเดอร์', 'ปิดการขาย %', 'ยอดขาย (บาท)', 'สัดส่วนยอด'].map((h, i) => <th key={h} className={`py-2 px-2 font-medium ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
        <tbody>{list.map(a => <tr key={a.agent} className="border-b border-gray-100">
          <td className="py-2.5 px-2 font-medium">{a.label}</td><td className="px-2 text-right">{a.workDays}</td>
          <td className="px-2 text-right">{a.agent === CENTER ? '–' : num(a.calls)}</td><td className="px-2 text-right">{a.agent === CENTER ? '–' : num(a.answered)}</td>
          <td className={`px-2 text-right ${tone(a.answerRate, avg.answerRate)}`}>{a.agent === CENTER ? '–' : pct(a.answerRate)}</td>
          <td className="px-2 text-right">{a.talkPerDay === null ? '–' : `${Math.round(a.talkPerDay / 60)} นาที`}</td>
          <td className="px-2 text-right">{num(a.orders)}</td><td className={`px-2 text-right ${tone(a.conv, avg.agentConv)}`}>{pct(a.conv)}</td>
          <td className="px-2 text-right">{baht(a.sales)}</td><td className="px-2 text-right">{pct(a.share)}</td>
        </tr>)}</tbody>
      </table></div>
      {people.length === 0 && <p className="text-sm text-gray-500">ไม่มีข้อมูลพนักงานในช่วงนี้</p>}
    </section>
    <AgentTrend rows={rows} />
  </div>
}

function ToneLegend() {
  return <div className="flex flex-wrap gap-4 text-xs text-gray-600">สียอดขายรายวัน:{(['good', 'mid', 'low'] as const).map(t => <span key={t} className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: TONE_STYLE[t].bar }} />{TONE_STYLE[t].label}</span>)}</div>
}

function Daily({ rows, days, periodLabel, onEdit }: { rows: AgentDay[]; days: string[]; periodLabel: string; onEdit: () => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const list = byDay(rows, days).reverse()
  return <section className="glass-card p-5 space-y-3">
    <div className="flex flex-wrap justify-between gap-3 items-start"><h2 className="font-semibold">รายงานรายวัน · {periodLabel}</h2><div className="flex flex-wrap gap-2"><ExportButton rows={rows} name={periodLabel.replace(/\s+/g, '')} /><button onClick={onEdit} className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800">+ บันทึกรายงานวันใหม่</button></div></div>
    <ToneLegend />
    <Explain>วันล่าสุดอยู่บนสุด กดที่แถวเพื่อดูตัวเลขแยกรายพนักงาน · ป้าย “กรอกบนเว็บ” คือรายงานที่บันทึกผ่านหน้านี้ ซึ่งแทนที่ข้อมูลจากรูป</Explain>
    <div className="overflow-x-auto"><table className="tbl w-full text-sm whitespace-nowrap tabular-nums">
      <thead><tr className="text-left text-xs text-gray-500 border-b">{['วันที่', 'โทรออก', 'รับสาย %', 'ออเดอร์', 'ปิดการขาย %', 'ยอดขาย (บาท)', `ต้นทุน ${CRM_COGS_PCT}%`, 'เหลือ', 'จากศูนย์', 'ที่มา'].map((h, i) => <th key={h} className={`py-2 px-2 font-medium ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
      <tbody>{list.map(d => {
        const isOpen = open === d.date, src: AgentDay['source'] = d.agents.some(a => a.source === 'web') ? 'web' : d.agents.some(a => a.source === 'bot') ? 'bot' : 'image'
        return [<tr key={d.date} className="border-b border-gray-100 cursor-pointer hover:bg-blue-50/40" onClick={() => setOpen(isOpen ? null : d.date)}>
          <td className="py-2.5 px-2 font-medium"><button className="inline-flex items-center gap-1" aria-expanded={isOpen}>{isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}{dayName(d.date)}</button></td>
          <td className="px-2 text-right">{num(d.calls)}</td><td className="px-2 text-right">{pct(d.answerRate)}</td><td className="px-2 text-right">{num(d.orders)}</td><td className="px-2 text-right">{pct(d.conv)}</td>
          <td className="px-2 text-right font-semibold"><span className={`inline-block min-w-[72px] rounded-md px-2 py-0.5 ${d.agents.length ? TONE_STYLE[salesTone(d.sales)].cell : ''}`}>{baht(d.sales)}</span></td><td className="px-2 text-right text-red-600">{baht(crmLeft(d.sales).cogs)}</td><td className="px-2 text-right font-semibold text-green-700">{baht(crmLeft(d.sales).left)}</td><td className="px-2 text-right text-gray-500">{d.centerSales ? baht(d.centerSales) : '–'}</td>
          <td className="px-2 text-right">{d.agents.length ? <SourceBadge source={src} /> : <span className="text-xs text-gray-400">ไม่มีข้อมูล</span>}</td>
        </tr>, isOpen && <tr key={d.date + 'x'} className="bg-gray-50/70"><td colSpan={10} className="px-4 py-3">
          <table className="tbl w-full text-xs tabular-nums"><thead><tr className="text-gray-500 text-left">{['พนักงาน', 'โทรรวม', 'รับสาย', 'ไม่รับสาย', 'เวลาคุย', 'ออเดอร์', 'ยอดขาย', 'ที่มา'].map((h, i) => <th key={h} className={`py-1 px-2 font-medium ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
            <tbody>{d.agents.map(a => <tr key={a.agent} className="border-t border-gray-200"><td className="py-1.5 px-2">{agentLabel(a.agent)}{a.note && <span className="block text-gray-400">{a.note}</span>}</td><td className="px-2 text-right">{num(a.calls)}</td><td className="px-2 text-right">{num(a.answered)}</td><td className="px-2 text-right">{num(a.missed)}</td><td className="px-2 text-right">{formatTalkTime(a.talkSeconds)}</td><td className="px-2 text-right">{a.orders}</td><td className="px-2 text-right">{baht(a.sales)}</td><td className="px-2 text-right"><SourceBadge source={a.source} />{a.actor && <span className="block text-gray-400 mt-0.5">{a.actor.replace(/\s*\(.*\)$/, '')}</span>}</td></tr>)}</tbody>
          </table>
        </td></tr>]
      })}</tbody>
    </table></div>
  </section>
}

function Entry({ data, onSaved }: { data: Data; onSaved: () => void }) {
  const agents = useMemo(() => [...new Set(data.rows.filter(r => r.agent !== CENTER).map(r => r.agent))].sort(), [data])
  const recent = useMemo(() => { const last = data.rows.filter(r => r.agent !== CENTER).at(-1)?.date; return last ? [...new Set(data.rows.filter(r => r.date === last && r.agent !== CENTER).map(r => r.agent))] : [] }, [data])
  const [date, setDate] = useState(today())
  const [agent, setAgent] = useState(recent[0] ?? agents[0] ?? '')
  const [newAgent, setNewAgent] = useState('')
  const [f, setF] = useState({ calls: '', answered: '', missed: '', talk: '', orders: '', sales: '', note: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const who = agent === '__new' ? newAgent.trim().replace(/^agent\s+/i, '') : agent
  const existing = data.rows.find(r => r.date === date && r.agent === who)
  const center = who === CENTER
  useEffect(() => {
    setF(existing ? { calls: existing.calls?.toString() ?? '', answered: existing.answered?.toString() ?? '', missed: existing.missed?.toString() ?? '', talk: existing.talkSeconds === null ? '' : formatTalkTime(existing.talkSeconds), orders: String(existing.orders), sales: String(existing.sales), note: existing.note ?? '' } : { calls: '', answered: '', missed: '', talk: '', orders: '', sales: '', note: '' })
    setError('')
  }, [date, who, existing])
  const set = (k: keyof typeof f, v: string) => { setF(x => ({ ...x, [k]: v })); setMessage(''); setError('') }
  const n = (v: string) => v === '' ? null : Number(v)
  const calls = n(f.calls), answered = n(f.answered), orders = n(f.orders), sales = n(f.sales)
  const autoMissed = calls !== null && answered !== null && calls >= answered ? calls - answered : null
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!data.user || saving) return
    setSaving(true); setError(''); setMessage('')
    try {
      let talkSeconds: number | null = null
      if (!center) { try { talkSeconds = parseTalkTime(f.talk) } catch (err) { throw err instanceof InputError ? new Error(err.message) : err } }
      const body = { date, agent: who, expectedRevision: existing?.source === 'web' ? existing.revision : 0, data: { calls, answered, missed: f.missed === '' ? autoMissed : n(f.missed), talkSeconds, orders, sales, note: f.note } }
      const r = await fetch('/api/crm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const result = await r.json()
      if (!r.ok) throw new Error(result.error)
      setMessage(`บันทึกรายงาน ${agentLabel(who)} วันที่ ${dayName(date)} แล้ว (ครั้งที่ ${result.revision})`)
      onSaved()
    } catch (err) { setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ') }
    finally { setSaving(false) }
  }
  return <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-5 items-start">
    <form onSubmit={save} className="glass-card overflow-hidden">
      <div className="border-b border-gray-100 p-5"><h2 className="font-semibold">บันทึกรายงานประจำวัน (1 คนต่อ 1 ครั้ง)</h2><p className="text-xs text-gray-500 mt-1">ใช้ตัวเลขจากรายงานสรุปท้ายวันของระบบโทร · กรอกทีละพนักงาน ถ้ามีออเดอร์ที่ไม่ได้มาจากพนักงาน ให้เลือก “{CENTER_LABEL}”</p></div>
      {!data.user && <div className="m-5 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900"><a href="/api/employee-auth/start" className="inline-flex rounded-lg bg-blue-700 px-4 py-2.5 text-white font-semibold">เข้าสู่ระบบพนักงาน BizDrive</a><p className="text-xs mt-3">ใช้บัญชีเดียวกับหน้าบันทึกยอดขายรายวัน · หลังเข้าสู่ระบบ ระบบจะพาไปหน้าบันทึกยอดขาย ให้กดเมนู “CRM ทีมเทเลเซลล์” กลับมาที่หน้านี้</p></div>}
      {data.user && <div className="mx-5 mt-5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-xs text-green-900">บันทึกในชื่อ <b>{data.user.name}</b></div>}
      {!data.dbReady && <div className="mx-5 mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">ยังบันทึกไม่ได้จนกว่าผู้ดูแลจะสร้างตาราง crm_agent_days ในฐานข้อมูล (ไฟล์ db/crm-telesales.sql)</div>}
      <fieldset disabled={!data.user || saving || !data.dbReady} className="p-5 space-y-5">
        <legend className="sr-only">ข้อมูลรายงาน</legend>
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="text-xs font-medium text-gray-600">วันที่<input type="date" required value={date} max={today()} onChange={e => { setDate(e.target.value); setMessage('') }} className={inputClass} /></label>
          <label className="text-xs font-medium text-gray-600">พนักงาน<select value={agent} onChange={e => { setAgent(e.target.value); setMessage('') }} className={inputClass}>
            {agents.map(a => <option key={a} value={a}>{a}</option>)}
            <option value={CENTER}>{CENTER_LABEL}</option>
            <option value="__new">+ พนักงานใหม่…</option>
          </select></label>
          {agent === '__new' && <label className="text-xs font-medium text-gray-600 sm:col-span-2">ชื่อพนักงานใหม่ (ตามรายงาน เช่น PL 35)<input required maxLength={40} value={newAgent} onChange={e => setNewAgent(e.target.value)} placeholder="PL 35" className={inputClass} /></label>}
        </div>
        {existing && <p className="rounded-lg bg-blue-50 p-3 text-xs text-blue-900">มีรายงานวันนี้ของ {agentLabel(who)} อยู่แล้ว ({existing.source === 'web' ? `กรอกบนเว็บโดย ${existing.actor?.replace(/\s*\(.*\)$/, '')}` : 'จากรูปรายงาน'}) · ถ้าบันทึก จะแทนที่ตัวเลขเดิม</p>}
        {!center && <div className="grid sm:grid-cols-2 gap-4">
          <label className="text-xs font-medium text-gray-600">โทรรวม (สาย)<input type="number" min="0" step="1" required value={f.calls} onChange={e => set('calls', e.target.value)} className={inputClass} /></label>
          <label className="text-xs font-medium text-gray-600">รับสาย (สาย)<input type="number" min="0" step="1" required value={f.answered} onChange={e => set('answered', e.target.value)} className={inputClass} /></label>
          <label className="text-xs font-medium text-gray-600">ไม่รับสาย (สาย)<input type="number" min="0" step="1" value={f.missed} placeholder={autoMissed === null ? 'คำนวณให้อัตโนมัติ' : `คำนวณให้: ${autoMissed}`} onChange={e => set('missed', e.target.value)} className={inputClass} /></label>
          <label className="text-xs font-medium text-gray-600">เวลาคุย (ชม:นาที:วินาที)<input inputMode="numeric" value={f.talk} placeholder="เช่น 1:53:15" onChange={e => set('talk', e.target.value)} className={inputClass} /></label>
        </div>}
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="text-xs font-medium text-gray-600">ออเดอร์ (ไม่มีใส่ 0)<input type="number" min="0" step="1" required value={f.orders} onChange={e => set('orders', e.target.value)} className={inputClass} /></label>
          <label className="text-xs font-medium text-gray-600">ยอดขาย (บาท · ไม่มีใส่ 0)<input type="number" min="0" step="0.01" required value={f.sales} onChange={e => set('sales', e.target.value)} className={inputClass} /></label>
        </div>
        <label className="block text-xs font-medium text-gray-600">หมายเหตุ (ถ้ามี)<textarea rows={2} maxLength={500} value={f.note} onChange={e => set('note', e.target.value)} placeholder="เช่น ลาครึ่งวัน / ระบบโทรล่มช่วงบ่าย" className={inputClass} /></label>
        {message && <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">{message}</div>}
        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
        <div className="flex justify-end border-t border-gray-100 pt-4"><button type="submit" className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'กำลังบันทึก…' : 'บันทึกรายงาน'}</button></div>
      </fieldset>
    </form>
    <aside className="space-y-4">
      {!center && <div className="glass-card p-5 space-y-3"><h2 className="text-sm font-semibold">คำนวณจากที่กรอก</h2>
        {[['อัตรารับสาย', pct(calls && answered !== null ? answered / calls : null), 'รับสาย ÷ โทรรวม'], ['อัตราปิดการขาย', pct(answered && orders !== null ? orders / answered : null), 'ออเดอร์ ÷ รับสาย'], ['เฉลี่ย/ออเดอร์', orders && sales !== null ? `${baht(sales / orders)} บาท` : '—', 'ยอดขาย ÷ ออเดอร์']].map(([k, v, h]) => <div key={k} className="flex justify-between items-baseline gap-3"><div><div className="text-sm">{k}</div><div className="text-[11px] text-gray-400">{h}</div></div><div className="text-lg font-semibold tabular-nums">{v}</div></div>)}
      </div>}
      <div className="glass-card p-5 text-xs text-gray-500 space-y-2 leading-relaxed"><h2 className="font-semibold text-gray-900 text-sm">ข้อมูลบันทึกที่ไหน?</h2><p>บันทึกในฐานข้อมูลกลางของแดชบอร์ด แสดงในแท็บภาพรวม พนักงาน และรายวันทันที พร้อมชื่อผู้บันทึก</p><p>ถ้าบันทึกวันที่และพนักงานซ้ำกับข้อมูลเดิม ตัวเลขใหม่จะแทนที่ตัวเลขเดิม</p><p>หน้านี้แยกจาก “บันทึกยอดขายรายวัน” ช่อง CRM ซึ่งเป็นยอดรวมทั้งทีม</p></div>
    </aside>
  </div>
}
