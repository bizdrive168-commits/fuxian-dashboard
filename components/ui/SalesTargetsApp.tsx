'use client'
// หน้าเป้ายอดขาย — ยอดรวมทุกช่องทางเทียบเป้า ดูได้รายวัน / รายสัปดาห์ / รายเดือน / ช่วงที่เลือกเอง และย้อนหลัง
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts'
import {
  Target, RefreshCw, ChevronLeft, ChevronRight, CalendarDays, Download, Settings2, History, Plus, Trash2, AlertTriangle,
} from 'lucide-react'
import { formatCurrency, formatCompact, formatNumber } from '@/lib/utils/formatCurrency'
import {
  TARGET_CHANNELS, CHANNEL_KEYS, MARKETPLACE_KEYS, addDays, addMonths, dateRange, daysBetween, monthDates, monthDays, monthEnd,
  monthStart, periodOf, periodStats, shiftAnchor, thaiNow, weekStart,
  type DayRow, type MonthTarget, type PeriodStats, type ResolvedMonth, type TargetChannel, type TargetConfig, type ViewMode,
} from '@/lib/targets/model'

interface TargetChange { month: string; before: MonthTarget | null; after: MonthTarget | null; actor: string; at: string; revision: number }
interface ApiData {
  from: string; to: string
  revision: number; updatedAt: string | null
  config: TargetConfig
  history: TargetChange[]
  rows: DayRow[]
  months: Record<string, ResolvedMonth>
  freshness: Record<TargetChannel, string | null>
  lastSync: Record<string, string | null>
  oms?: { available: boolean; from: string; error?: string }
}
type FixedMode = Exclude<ViewMode, 'custom'>

const AUTO_REFRESH_MS = 5 * 60_000
const MAX_FETCH_DAYS = 800
const CH = Object.fromEntries(TARGET_CHANNELS.map(c => [c.key, c])) as Record<TargetChannel, typeof TARGET_CHANNELS[number]>
const ACTUAL_COLOR = '#1B3A8C'
const TARGET_COLOR = '#94A3B8'

// ── รูปแบบตัวเลข / วันที่ ─────────────────────────────────────────────────
const baht = (v: number) => formatCurrency(Math.round(v))
const pct = (v: number | null, digits = 1) => (v === null || !Number.isFinite(v) ? '—' : `${v.toFixed(digits)}%`)
const asDate = (d: string) => new Date(d + 'T00:00:00Z')
const thaiDay = (d: string) => asDate(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const thaiDayYear = (d: string) => asDate(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' })
const thaiWeekday = (d: string) => asDate(d).toLocaleDateString('th-TH', { weekday: 'short', timeZone: 'UTC' })
const thaiMonth = (m: string) => asDate(m + '-01').toLocaleDateString('th-TH', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const thaiMonthShort = (m: string) => asDate(m + '-01').toLocaleDateString('th-TH', { month: 'short', year: '2-digit', timeZone: 'UTC' })
const timeTh = (iso: string) => new Date(iso).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function periodTitle(mode: ViewMode, from: string, to: string) {
  if (mode === 'day') return `${thaiWeekday(from)} ${thaiDayYear(from)}`
  if (mode === 'month') return thaiMonth(from.slice(0, 7))
  if (mode === 'week') return `สัปดาห์ ${thaiDay(from)} – ${thaiDayYear(to)}`
  return from === to ? thaiDayYear(from) : `${thaiDayYear(from)} – ${thaiDayYear(to)}`
}
function shortPeriod(mode: FixedMode, from: string, to: string) {
  if (mode === 'day') return `${thaiWeekday(from)} ${thaiDayYear(from)}`
  if (mode === 'month') return thaiMonth(from.slice(0, 7))
  return `${thaiDay(from)} – ${thaiDayYear(to)}`
}

const STATUS: Record<PeriodStats['status'], { label: string; tone: string }> = {
  'done-hit': { label: '✓ ถึงเป้าแล้ว', tone: 'bg-green-100 text-green-800 border-green-200' },
  'done-miss': { label: '✕ ไม่ถึงเป้า', tone: 'bg-red-100 text-red-800 border-red-200' },
  ahead: { label: '▲ นำหน้าเป้า', tone: 'bg-green-100 text-green-800 border-green-200' },
  'on-track': { label: '● ตามเป้า', tone: 'bg-blue-100 text-blue-800 border-blue-200' },
  behind: { label: '▼ ช้ากว่าเป้า', tone: 'bg-red-100 text-red-800 border-red-200' },
  future: { label: 'ยังไม่ถึงช่วงนี้', tone: 'bg-gray-100 text-gray-600 border-gray-200' },
  'no-target': { label: 'ยังไม่ตั้งเป้า', tone: 'bg-gray-100 text-gray-600 border-gray-200' },
}
function StatusChip({ status }: { status: PeriodStats['status'] }) {
  const s = STATUS[status]
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${s.tone}`}>{s.label}</span>
}
const barTone = (p: number | null) => p === null ? '#CBD5E1' : p >= 100 ? '#10B981' : p >= 80 ? '#F59E0B' : '#EF4444'

/** แถบความคืบหน้า + ขีด "ควรได้ถึงตอนนี้" */
function ProgressBar({ value, marker, height = 10 }: { value: number | null; marker?: number | null; height?: number }) {
  const w = Math.max(0, Math.min(100, value ?? 0))
  return (
    <div className="relative w-full rounded-full bg-slate-100" style={{ height }} role="progressbar" aria-valuenow={Math.round(value ?? 0)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full transition-all" style={{ width: `${w}%`, background: barTone(value) }} />
      {marker !== null && marker !== undefined && marker > 0 && marker < 100 && (
        <div className="absolute -top-1 -bottom-1 w-0.5 bg-slate-700" style={{ left: `${marker}%` }} title="ควรได้ถึงตอนนี้" />
      )}
    </div>
  )
}

// ── ช่วงข้อมูลที่ต้องดึง ───────────────────────────────────────────────────
function viewPeriod(mode: ViewMode, anchor: string, customFrom: string, customTo: string) {
  if (mode === 'custom') return { from: customFrom, to: customTo }
  return periodOf(mode, anchor)
}
/** ดึงช่วงที่ดูอยู่ + ย้อนหลังสำหรับตารางประวัติ + เดือนปัจจุบัน (การ์ดเรียลไทม์ด้านบน) ในคำขอเดียว */
function fetchWindow(mode: ViewMode, anchor: string, customFrom: string, customTo: string, today: string) {
  let from: string, to: string
  if (mode === 'month') { from = monthStart(addMonths(anchor.slice(0, 7), -11)); to = monthEnd(anchor.slice(0, 7)) }
  else if (mode === 'week') { from = addDays(weekStart(anchor), -7 * 11); to = addDays(weekStart(anchor), 6) }
  else if (mode === 'day') { const m = anchor.slice(0, 7); from = [addDays(anchor, -29), monthStart(m)].sort()[0]; to = monthEnd(m) }
  else { from = customFrom; to = customTo }
  const nowFrom = [monthStart(today.slice(0, 7)), weekStart(today)].sort()[0]
  const nowTo = [monthEnd(today.slice(0, 7)), addDays(weekStart(today), 6)].sort()[1]
  const wideFrom = [from, nowFrom].sort()[0], wideTo = [to, nowTo].sort()[1]
  if (daysBetween(wideFrom, wideTo) <= MAX_FETCH_DAYS) return { from: wideFrom, to: wideTo }
  return { from, to }
}
function readUrl() {
  if (typeof window === 'undefined') return {}
  const p = new URLSearchParams(window.location.search)
  return { mode: p.get('mode'), date: p.get('date'), from: p.get('from'), to: p.get('to'), ch: p.get('ch') }
}
const DATE_RE = /^20\d{2}-\d{2}-\d{2}$/

export function SalesTargetsApp() {
  const [today, setToday] = useState(() => thaiNow().today)
  const [mode, setMode] = useState<ViewMode>('month')
  const [anchor, setAnchor] = useState(today)
  const [customFrom, setCustomFrom] = useState(monthStart(today.slice(0, 7)))
  const [customTo, setCustomTo] = useState(today)
  const [channels, setChannels] = useState<TargetChannel[]>(CHANNEL_KEYS)
  const [data, setData] = useState<ApiData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loadedAt, setLoadedAt] = useState<number | null>(null)
  const [version, setVersion] = useState(0)
  const [ready, setReady] = useState(false)
  const pending = useRef<AbortController | null>(null)

  // อ่านค่าจากลิงก์ (แชร์ลิงก์ให้คนอื่นเปิดเจอมุมเดียวกันได้)
  useEffect(() => {
    const u = readUrl()
    if (u.mode && ['day', 'week', 'month', 'custom'].includes(u.mode)) setMode(u.mode as ViewMode)
    if (u.date && DATE_RE.test(u.date)) setAnchor(u.date)
    if (u.from && u.to && DATE_RE.test(u.from) && DATE_RE.test(u.to) && u.from <= u.to) { setCustomFrom(u.from); setCustomTo(u.to) }
    if (u.ch) { const list = u.ch.split(',').filter(c => CHANNEL_KEYS.includes(c as TargetChannel)) as TargetChannel[]; if (list.length) setChannels(list) }
    setReady(true)
  }, [])
  useEffect(() => {
    if (!ready) return
    const p = new URLSearchParams({ mode })
    if (mode === 'custom') { p.set('from', customFrom); p.set('to', customTo) } else p.set('date', anchor)
    if (channels.length !== CHANNEL_KEYS.length) p.set('ch', channels.join(','))
    window.history.replaceState(null, '', `${window.location.pathname}?${p}`)
  }, [ready, mode, anchor, customFrom, customTo, channels])

  const customValid = DATE_RE.test(customFrom) && DATE_RE.test(customTo) && customFrom <= customTo && daysBetween(customFrom, customTo) <= MAX_FETCH_DAYS
  const win = mode === 'custom' && !customValid ? null : fetchWindow(mode, anchor, customFrom, customTo, today)
  const winKey = win ? `${win.from}:${win.to}` : ''

  const load = useCallback(async () => {
    if (!win) return
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setLoading(true); setError('')
    const timer = setTimeout(() => controller.abort(), 25_000)
    try {
      const res = await fetch(`/api/targets?from=${win.from}&to=${win.to}`, { cache: 'no-store', signal: controller.signal })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || 'โหลดข้อมูลไม่สำเร็จ')
      if (pending.current === controller) { setData(json); setLoadedAt(Date.now()) }
    } catch (e) {
      if (pending.current === controller) setError(e instanceof Error && e.name !== 'AbortError' ? e.message : 'โหลดข้อมูลไม่สำเร็จหรือใช้เวลานานเกินไป กดรีเฟรชเพื่อลองใหม่')
    } finally {
      clearTimeout(timer)
      if (pending.current === controller) setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [winKey])

  useEffect(() => { if (ready) void load() }, [ready, load, version])

  // เรียลไทม์: ดึงใหม่ทุก 5 นาที + ตอนกลับมาที่แท็บ + เปลี่ยนวันเมื่อเลยเที่ยงคืน
  useEffect(() => {
    const tick = () => {
      const t = thaiNow().today
      setToday(prev => (prev === t ? prev : t))
      setVersion(v => v + 1)
    }
    const id = setInterval(tick, AUTO_REFRESH_MS)
    const onVisible = () => { if (document.visibilityState === 'visible' && loadedAt && Date.now() - loadedAt > 60_000) tick() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible) }
  }, [loadedAt])

  const now = useMemo(() => thaiNow(), [loadedAt, today]) // eslint-disable-line react-hooks/exhaustive-deps
  const rows = data?.rows ?? []
  const period = viewPeriod(mode, anchor, customFrom, customTo)
  const covered = !!data && period.from >= data.from && period.to <= data.to
  const stats = covered ? periodStats(rows, period.from, period.to, channels, now) : null

  const quick = useMemo(() => {
    if (!data) return null
    return (['day', 'week', 'month'] as FixedMode[]).map(m => {
      const p = periodOf(m, now.today)
      return p.from >= data.from && p.to <= data.to ? { mode: m, ...p, stats: periodStats(rows, p.from, p.to, channels, now) } : null
    })
  }, [data, rows, channels, now])

  function go(m: ViewMode, a?: string) { setMode(m); if (a) setAnchor(a) }
  function toggleChannel(c: TargetChannel) {
    setChannels(prev => prev.includes(c) ? (prev.length === 1 ? prev : prev.filter(x => x !== c)) : CHANNEL_KEYS.filter(x => x === c || prev.includes(x)))
  }

  // เดือนที่ช่วงนี้แตะ — ใช้บอกว่าเป้ามาจากไหน
  const touchedMonths = covered ? [...new Set(dateRange(period.from, period.to).map(d => d.slice(0, 7)))] : []
  const resolvedTouched = touchedMonths.map(m => data?.months[m]).filter(Boolean) as ResolvedMonth[]
  const missingData = stats ? channels.filter(c => stats.byChannel[c].dataDays === 0 && period.from <= now.today) : []
  const partialData = stats ? channels.filter(c => {
    const b = stats.byChannel[c]
    const expected = Math.min(stats.expectedDataDays, daysBetween(period.from, [period.to, now.today].sort()[0]))
    return b.dataDays > 0 && b.dataDays < expected
  }) : []

  return (
    <div className="min-h-full">
      {/* หัวหน้า */}
      <div className="border-b border-[#DFE7F3] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div>
            <div className="flex items-center gap-2">
              <Target size={20} className="text-[#1B3A8C]" />
              <h1 className="text-lg font-bold text-gray-900">เป้ายอดขาย · ยอดรวมทุกช่องทาง</h1>
              <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-semibold text-green-800">อัปเดตอัตโนมัติทุก 5 นาที</span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">ตั้งเป้า · ติดตามยอดจริงเทียบเป้า รายวัน / รายสัปดาห์ / รายเดือน · ดูย้อนหลังได้ · เวลาไทย · ยอดจริง = ยอดสุทธิหลังหักออเดอร์ยกเลิก/คืนเงินแล้ว</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-gray-500">
            {loadedAt && <span>โหลดล่าสุด {new Date(loadedAt).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' })} น.</span>}
            <button onClick={() => setVersion(v => v + 1)} disabled={loading} className="flex items-center gap-1.5 rounded-lg border border-[#1B3A8C]/20 bg-[#1B3A8C]/10 px-3 py-1.5 text-xs text-[#1B3A8C] hover:bg-[#1B3A8C]/20 disabled:opacity-50">
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />{loading ? 'กำลังโหลด...' : 'รีเฟรช'}
            </button>
          </div>
        </div>
      </div>

      <div className="p-5 space-y-4">
        {error && <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</div>}

        {/* การ์ดเรียลไทม์: วันนี้ / สัปดาห์นี้ / เดือนนี้ — ไม่เปลี่ยนตามช่วงที่เลือกด้านล่าง */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(['day', 'week', 'month'] as FixedMode[]).map((m, i) => {
            const q = quick?.[i]
            const title = m === 'day' ? 'วันนี้' : m === 'week' ? 'สัปดาห์นี้' : 'เดือนนี้'
            return (
              <button key={m} onClick={() => go(m, now.today)} className="card p-4 text-left hover:shadow-[0_4px_16px_rgba(27,58,140,0.12)] transition-shadow">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-gray-600">{title}</span>
                  {q && <StatusChip status={q.stats.status} />}
                </div>
                <div className="text-[11px] text-gray-400">{q ? shortPeriod(m, q.from, q.to) : '—'}</div>
                <div className="mt-2 flex items-end justify-between gap-2">
                  <span className="text-2xl font-black text-gray-900">{q ? baht(q.stats.actual) : '—'}</span>
                  <span className="text-xl font-black" style={{ color: q ? barTone(q.stats.pct) : undefined }}>{q ? pct(q.stats.pct) : ''}</span>
                </div>
                <div className="my-2"><ProgressBar value={q?.stats.pct ?? null} marker={q && q.stats.target > 0 ? q.stats.expectedToDate / q.stats.target * 100 : null} /></div>
                <div className="text-xs text-gray-500">
                  {q?.stats.hasTarget
                    ? <>เป้า {baht(q.stats.target)} · {q.stats.remaining > 0 ? <>ขาดอีก <b className="text-gray-800">{baht(q.stats.remaining)}</b></> : <b className="text-green-700">เกินเป้า {baht(q.stats.comparedActual - q.stats.target)}</b>}</>
                    : 'ยังไม่ได้ตั้งเป้า'}
                </div>
                {q?.stats.hasTarget && m !== 'day' && q.stats.remaining > 0 && (
                  <div className="text-[11px] text-gray-500 mt-0.5">ต้องทำเฉลี่ยวันละ {baht(q.stats.neededPerDay)} อีก {q.stats.daysLeft} วัน</div>
                )}
              </button>
            )
          })}
        </div>

        {/* ตัวเลือกช่วงเวลา + ช่องทาง */}
        <div className="card p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-gray-200 bg-white p-0.5" role="tablist" aria-label="มุมมอง">
              {([['day', 'รายวัน'], ['week', 'รายสัปดาห์'], ['month', 'รายเดือน'], ['custom', 'กำหนดเอง']] as [ViewMode, string][]).map(([m, label]) => (
                <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold ${mode === m ? 'bg-[#1B3A8C] text-white' : 'text-gray-600 hover:bg-gray-50'}`}>{label}</button>
              ))}
            </div>
            {mode !== 'custom' ? (
              <div className="flex items-center gap-1.5">
                <button aria-label="ช่วงก่อนหน้า" onClick={() => setAnchor(a => shiftAnchor(mode, a, -1))} className="rounded-lg border border-gray-200 bg-white p-1.5 hover:border-gray-300"><ChevronLeft size={16} /></button>
                <span className="min-w-[180px] text-center text-sm font-bold text-gray-900">{periodTitle(mode, period.from, period.to)}</span>
                <button aria-label="ช่วงถัดไป" onClick={() => setAnchor(a => shiftAnchor(mode, a, 1))} className="rounded-lg border border-gray-200 bg-white p-1.5 hover:border-gray-300"><ChevronRight size={16} /></button>
                <label className="flex items-center gap-1 text-xs text-gray-500 ml-1"><CalendarDays size={13} />
                  {mode === 'month'
                    ? <input type="month" value={anchor.slice(0, 7)} onChange={e => e.target.value && setAnchor(`${e.target.value}-01`)} className="rounded-lg border border-[#DFE7F3] bg-white px-2 py-1 text-xs" aria-label="เลือกเดือน" />
                    : <input type="date" value={anchor} onChange={e => e.target.value && setAnchor(e.target.value)} className="rounded-lg border border-[#DFE7F3] bg-white px-2 py-1 text-xs" aria-label="เลือกวันที่" />}
                </label>
                {anchor !== now.today && <button onClick={() => setAnchor(now.today)} className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800">กลับมาปัจจุบัน</button>}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
                <span>ตั้งแต่</span>
                <input type="date" value={customFrom} max={customTo} onChange={e => setCustomFrom(e.target.value)} className="rounded-lg border border-[#DFE7F3] bg-white px-2 py-1 text-xs" aria-label="วันเริ่ม" />
                <span>ถึง</span>
                <input type="date" value={customTo} min={customFrom} onChange={e => setCustomTo(e.target.value)} className="rounded-lg border border-[#DFE7F3] bg-white px-2 py-1 text-xs" aria-label="วันสิ้นสุด" />
                {[['7 วันล่าสุด', addDays(now.today, -6), now.today], ['30 วันล่าสุด', addDays(now.today, -29), now.today], ['ไตรมาสนี้', `${now.today.slice(0, 4)}-${String(Math.floor((+now.today.slice(5, 7) - 1) / 3) * 3 + 1).padStart(2, '0')}-01`, now.today], ['ปีนี้', `${now.today.slice(0, 4)}-01-01`, now.today]].map(([label, f, t]) => (
                  <button key={label} onClick={() => { setCustomFrom(f); setCustomTo(t) }} className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs hover:border-gray-300">{label}</button>
                ))}
                {!customValid && <span className="text-red-600">ช่วงวันที่ไม่ถูกต้อง (ไม่เกิน {MAX_FETCH_DAYS} วัน)</span>}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-gray-500 mr-1">ช่องทาง:</span>
            {TARGET_CHANNELS.map(c => {
              const on = channels.includes(c.key)
              return (
                <button key={c.key} onClick={() => toggleChannel(c.key)} aria-pressed={on}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${on ? 'border-gray-300 bg-white text-gray-900' : 'border-dashed border-gray-200 bg-gray-50 text-gray-400'}`}>
                  <span className="h-2 w-2 rounded-full" style={{ background: on ? c.color : '#CBD5E1' }} />{c.label}
                </button>
              )
            })}
            <span className="w-px h-5 bg-gray-200 mx-1" />
            <button onClick={() => setChannels(CHANNEL_KEYS)} className="rounded-lg px-2 py-1 text-xs text-blue-800 hover:bg-blue-50">ทุกช่องทาง</button>
            <button onClick={() => setChannels(MARKETPLACE_KEYS)} className="rounded-lg px-2 py-1 text-xs text-blue-800 hover:bg-blue-50">เฉพาะมาร์เก็ตเพลส</button>
          </div>
        </div>

        {!data && loading && <div className="card p-6 text-sm text-gray-500">กำลังรวมยอดทุกช่องทาง...</div>}

        {data && stats && (
          <>
            <Notices data={data} stats={stats} channels={channels} months={resolvedTouched} missing={missingData} partial={partialData} today={now.today} periodFrom={period.from} />
            <PeriodPanel stats={stats} mode={mode} title={periodTitle(mode, period.from, period.to)} today={now.today} />
            {stats.totalDays > 1 && <PeriodCharts rows={rows} from={period.from} to={period.to} channels={channels} today={now.today} />}
            {mode === 'day' && <DayContext rows={rows} anchor={anchor} channels={channels} now={now} onOpen={() => go('month', anchor)} />}
            <ChannelTable stats={stats} channels={channels} freshness={data.freshness} lastSync={data.lastSync} />
            {mode === 'month' && <WeekBreakdown rows={rows} from={period.from} to={period.to} channels={channels} now={now} onOpen={d => go('week', d)} />}
            <DailyTable rows={rows} from={mode === 'day' ? [addDays(anchor, -29), data.from].sort()[1] : period.from} to={mode === 'day' ? anchor : period.to} channels={channels} today={now.today}
              title={mode === 'day' ? '30 วันล่าสุดถึงวันที่เลือก' : 'รายวันในช่วงนี้'} onOpen={d => go('day', d)} />
            <HistoryTable rows={rows} mode={mode} anchor={anchor} customFrom={customFrom} customTo={customTo} channels={channels} now={now} dataFrom={data.from} onOpen={(m, a) => go(m, a)} />
          </>
        )}
        {data && !stats && !loading && mode === 'custom' && !customValid && <div className="card p-6 text-sm text-gray-500">เลือกช่วงวันที่ให้ถูกต้องก่อน</div>}

        {data && <TargetEditor data={data} initialMonth={(mode === 'custom' ? customFrom : anchor).slice(0, 7)} onSaved={() => setVersion(v => v + 1)} />}
        {data && <ChangeLog history={data.history} />}
      </div>
    </div>
  )
}

// ── ป้ายเตือนเรื่องข้อมูลและที่มาของเป้า ─────────────────────────────────────
function Notices({ data, stats, channels, months, missing, partial, today, periodFrom }: {
  data: ApiData; stats: PeriodStats; channels: TargetChannel[]; months: ResolvedMonth[]; missing: TargetChannel[]; partial: TargetChannel[]; today: string; periodFrom: string
}) {
  const carried = months.filter(m => m.source.kind === 'carried')
  const none = months.filter(m => m.source.kind === 'none')
  const sheet = months.filter(m => m.source.kind === 'sheet')
  const manualMissing = missing.filter(c => !MARKETPLACE_KEYS.includes(c))
  const syncMissing = missing.filter(c => MARKETPLACE_KEYS.includes(c))
  const stale = MARKETPLACE_KEYS.filter(c => channels.includes(c) && data.freshness[c] && data.freshness[c]! < addDays(today, -1))
  const omsDown = data.oms && !data.oms.available && channels.some(c => c === 'facebook' || c === 'line') && periodFrom <= today
  // ตรวจ 3 พ.ย. 69: ช่วง 22–31 ต.ค. ระบบออเดอร์เก็บยอดเพจ FB+LINE ได้ ~69% ของชีตทีม — ลบเมื่อทีมยืนยันว่าเข้าครบ
  const omsPartial = !!data.oms?.available && channels.some(c => c === 'facebook' || c === 'line') && stats.to >= data.oms.from && periodFrom <= today
  if (!omsDown && !omsPartial && !carried.length && !none.length && !sheet.length && !missing.length && !partial.length && !stale.length && !stats.untargetedDays) return null
  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 space-y-1.5">
      {omsPartial && <div>⚠️ <b>ยอด Facebook / LINE จากระบบออเดอร์อาจยังไม่ครบ</b> — ช่วง 22–31 ต.ค. ระบบเก็บได้ราว 69% ของยอดในชีตที่ทีมกรอก (ออเดอร์บางส่วนไม่ได้โพสต์ในกลุ่ม Telegram) % ของเป้าจึงอาจต่ำกว่าความจริง</div>}
      {omsDown && <div>⚠️ <b>ยังดึงยอด Facebook / LINE จากระบบออเดอร์ไม่ได้</b> — ระหว่างนี้ใช้ยอดจากหน้าบันทึกยอดขายรายวันแทน (ผู้ดูแลต้องรัน db/dashboard-oms-daily-sales.sql ใน Supabase)</div>}
      {manualMissing.length > 0 && periodFrom <= today && (
        <div className="flex gap-1.5"><AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span><b>{manualMissing.map(c => CH[c].label).join(' / ')} ยังไม่มียอดขายในช่วงนี้</b> — ช่องเหล่านี้ยังไม่มียอดเข้าระบบ ต้องกรอกที่ <Link href="/daily-sales" className="underline font-semibold">หน้าบันทึกยอดขายรายวัน</Link>
            {' '}ระหว่างนี้ % ของเป้ารวมจะต่ำกว่าความจริง (เป้าของช่องนี้ยังนับอยู่) — กดปิดช่องนั้นด้านบนเพื่อดูเฉพาะช่องที่มีข้อมูล
            {manualMissing.some(c => data.freshness[c]) && <> · ข้อมูลล่าสุด: {manualMissing.map(c => `${CH[c].label} ${data.freshness[c] ? thaiDayYear(data.freshness[c]!) : 'ไม่มี'}`).join(', ')}</>}
          </span>
        </div>
      )}
      {syncMissing.length > 0 && periodFrom <= today && <div>⚠️ {syncMissing.map(c => CH[c].label).join(' / ')} ยังไม่มีข้อมูลที่ซิงก์เข้ามาในช่วงนี้</div>}
      {stale.length > 0 && <div>⚠️ ข้อมูลซิงก์ค้าง: {stale.map(c => `${CH[c].label} ถึง ${thaiDayYear(data.freshness[c]!)}`).join(' · ')} — ยอดของช่องนั้นยังไม่รวมวันหลังจากนี้</div>}
      {partial.length > 0 && <div>ℹ️ บางวันยังไม่มีข้อมูล: {partial.map(c => `${CH[c].label} ${stats.byChannel[c].dataDays}/${stats.expectedDataDays} วัน`).join(' · ')}</div>}
      {carried.map(m => m.source.kind === 'carried' && (
        <div key={m.month}>ℹ️ เดือน{thaiMonth(m.month)} ยังไม่ได้ตั้งเป้า — ใช้เป้าของ{thaiMonth(m.source.from)}{m.source.origin === 'sheet' ? ' (จากหน้าบันทึกยอดขายรายวัน)' : ''} ไปก่อน ตั้งเป้าจริงได้ที่กล่อง “ตั้งเป้ายอดขาย” ด้านล่าง</div>
      ))}
      {sheet.map(m => <div key={m.month}>ℹ️ เป้าเดือน{thaiMonth(m.month)} มาจากหน้าบันทึกยอดขายรายวัน — ตั้งในหน้านี้เมื่อไหร่จะใช้ของหน้านี้แทน</div>)}
      {none.length > 0 && <div>ℹ️ ยังไม่มีเป้าของ {none.map(m => thaiMonth(m.month)).join(', ')} — ช่วงนั้นจึงคิด % ไม่ได้</div>}
      {stats.untargetedDays > 0 && <div>ℹ️ ช่วงนี้มี {stats.untargetedDays} วันที่ไม่มีเป้า — % ของเป้าคิดจากยอด {baht(stats.comparedActual)} ของวันที่มีเป้าเท่านั้น (ยอดรวมทั้งช่วง {baht(stats.actual)})</div>}
    </div>
  )
}

// ── กล่องหลักของช่วงที่เลือก ────────────────────────────────────────────────
function PeriodPanel({ stats: s, mode, title, today }: { stats: PeriodStats; mode: ViewMode; title: string; today: string }) {
  const running = s.from <= today && s.to >= today
  const marker = s.target > 0 && running ? s.expectedToDate / s.target * 100 : null
  const cells: { label: string; value: string; sub?: string; tone?: string; subTone?: string }[] = [
    { label: 'ทำได้แล้ว', value: pct(s.pct), sub: s.hasTarget ? `${baht(s.comparedActual)} จาก ${baht(s.target)}` : 'ยังไม่ได้ตั้งเป้า', tone: s.pct === null ? undefined : barTone(s.pct) },
    { label: s.remaining > 0 ? 'ยังขาดอีก' : 'เกินเป้า', value: s.hasTarget ? baht(s.remaining > 0 ? s.remaining : s.comparedActual - s.target) : '—', sub: s.hasTarget ? `${pct(s.pct === null ? null : Math.max(0, 100 - s.pct))} ของเป้า` : undefined, tone: s.remaining > 0 ? undefined : '#047857' },
  ]
  if (running && s.hasTarget) {
    cells.push(
      { label: 'ควรได้ถึงตอนนี้', value: baht(s.expectedToDate), sub: `${s.gapToPace >= 0 ? '▲ นำหน้า' : '▼ ตามหลัง'} ${baht(Math.abs(s.gapToPace))} (ได้ ${pct(s.pacePct, 0)} ของที่ควรได้)`, subTone: s.gapToPace >= 0 ? '#047857' : '#B91C1C' },
      { label: 'ต้องทำต่อวันจากนี้', value: s.remaining > 0 ? baht(s.neededPerDay) : '—', sub: `เหลือ ${s.daysLeft} วัน (รวมวันนี้)` },
    )
  }
  if (s.totalDays > 1 && s.from <= today) cells.push({ label: 'เฉลี่ยต่อวันตอนนี้', value: baht(s.avgPerDay), sub: `${s.elapsedDays.toFixed(s.elapsedDays % 1 ? 1 : 0)} จาก ${s.totalDays} วัน` })
  if (running && s.totalDays > 1) cells.push({ label: 'คาดการณ์สิ้นช่วง', value: baht(s.forecast), sub: s.forecastPct !== null ? `${pct(s.forecastPct)} ของเป้า ถ้าขายเท่าค่าเฉลี่ยตอนนี้` : 'ถ้าขายเท่าค่าเฉลี่ยตอนนี้', tone: s.forecastPct === null ? undefined : barTone(s.forecastPct) })
  cells.push({ label: 'จำนวนออเดอร์', value: formatNumber(s.orders), sub: s.orders > 0 ? `เฉลี่ย ${baht(s.actual / s.orders)} / ออเดอร์` : 'เฉพาะช่องที่มีข้อมูลออเดอร์' })
  if (s.from <= today) cells.push({ label: 'วันที่มีข้อมูล', value: `${s.dataDays}/${s.expectedDataDays} วัน`, sub: s.dataDays < s.expectedDataDays ? 'บางวันยังไม่มีข้อมูลเข้ามา' : 'ครบทุกวัน' })

  return (
    <div className="glass-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><span className="kicker">{mode === 'day' ? 'รายวัน' : mode === 'week' ? 'รายสัปดาห์' : mode === 'month' ? 'รายเดือน' : 'ช่วงที่เลือก'}</span><span className="text-sm font-bold text-gray-800">{title}</span></div>
        <StatusChip status={s.status} />
      </div>
      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)]">
        <div>
          <div className="text-xs text-gray-500">ยอดขายจริง</div>
          <div className="text-4xl font-black tracking-tight text-gray-900 leading-tight">{baht(s.actual)}</div>
          <div className="text-sm text-gray-500 mt-1">เป้า <b className="text-gray-800">{s.hasTarget ? baht(s.target) : '—'}</b></div>
          <div className="mt-4"><ProgressBar value={s.pct} marker={marker} height={16} /></div>
          <div className="mt-1.5 flex justify-between text-[11px] text-gray-500">
            <span>0%</span>
            {marker !== null && <span>ขีดดำ = ควรได้ถึงตอนนี้ ({pct(marker, 0)})</span>}
            <span>100%</span>
          </div>
          <div className="mt-3 text-5xl font-black leading-none" style={{ color: barTone(s.pct) }}>{pct(s.pct)}</div>
          <div className="text-xs text-gray-500 mt-1">ของเป้า</div>
        </div>
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          {cells.map(c => (
            <div key={c.label} className="rounded-xl border border-line bg-soft p-3">
              <div className="text-xs text-gray-500">{c.label}</div>
              <div className="text-xl font-black leading-tight mt-0.5" style={{ color: c.tone ?? '#0f172a' }}>{c.value}</div>
              {c.sub && <div className="text-[11px] mt-1 leading-snug" style={{ color: c.subTone ?? '#475569', fontWeight: c.subTone ? 700 : undefined }}>{c.sub}</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ── กราฟ ───────────────────────────────────────────────────────────────────
const tooltipStyle = { backgroundColor: '#fff', border: '1px solid #DFE7F3', borderRadius: 10, fontSize: 12, boxShadow: '0 8px 20px rgba(16,38,95,0.10)' }
const axisTick = { fill: '#64748b', fontSize: 11 }

function seriesFor(rows: DayRow[], from: string, to: string, channels: TargetChannel[], today: string) {
  let cumA = 0, cumT = 0
  return rows.filter(r => r.date >= from && r.date <= to).map(r => {
    const has = channels.some(c => r.actual[c] !== null && r.actual[c] !== undefined)
    const a = channels.reduce((s, c) => s + (r.actual[c] ?? 0), 0)
    const t = channels.reduce((s, c) => s + (r.target[c] ?? 0), 0)
    cumT += t
    if (r.date <= today) cumA += a
    return { date: r.date, label: thaiDay(r.date), actual: has ? a : null, target: t, cumActual: r.date <= today ? cumA : null, cumTarget: cumT }
  })
}

function PeriodCharts({ rows, from, to, channels, today }: { rows: DayRow[]; from: string; to: string; channels: TargetChannel[]; today: string }) {
  const series = seriesFor(rows, from, to, channels, today)
  const fmtTip = (v: unknown, name: unknown) => [v === null || v === undefined ? '—' : baht(Number(v)), String(name)] as [string, string]
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="glass-card p-4">
        <h3 className="text-sm font-bold text-gray-800">ยอดขายรายวัน เทียบเป้ารายวัน</h3>
        <p className="text-xs text-gray-500 mb-2">แท่ง = ยอดจริง · เส้นประ = เป้าของวันนั้น</p>
        <ResponsiveContainer width="100%" height={260}>
          <ComposedChart data={series} margin={{ top: 5, right: 10, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F7" vertical={false} />
            <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={12} />
            <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={v => formatCompact(v)} width={48} />
            <Tooltip contentStyle={tooltipStyle} formatter={fmtTip} cursor={{ fill: 'rgba(27,58,140,0.06)' }} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="actual" name="ยอดจริง" fill={ACTUAL_COLOR} radius={[4, 4, 0, 0]} maxBarSize={28} />
            <Line type="stepAfter" dataKey="target" name="เป้ารายวัน" stroke={TARGET_COLOR} strokeWidth={2} strokeDasharray="5 4" dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="glass-card p-4">
        <h3 className="text-sm font-bold text-gray-800">ยอดสะสม เทียบเป้าสะสม</h3>
        <p className="text-xs text-gray-500 mb-2">เส้นทึบอยู่เหนือเส้นประ = นำหน้าเป้า · อยู่ใต้ = ช้ากว่าเป้า</p>
        <ResponsiveContainer width="100%" height={260}>
          <ComposedChart data={series} margin={{ top: 5, right: 10, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F7" vertical={false} />
            <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={12} />
            <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={v => formatCompact(v)} width={48} />
            <Tooltip contentStyle={tooltipStyle} formatter={fmtTip} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line type="monotone" dataKey="cumActual" name="ยอดสะสม" stroke={ACTUAL_COLOR} strokeWidth={2.5} dot={series.length <= 14 ? { r: 4 } : false} connectNulls />
            <Line type="linear" dataKey="cumTarget" name="เป้าสะสม" stroke={TARGET_COLOR} strokeWidth={2} strokeDasharray="5 4" dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

/** มุมมองรายวัน: บอกว่าเดือนนั้นถึงวันที่เลือกไปถึงไหนแล้ว */
function DayContext({ rows, anchor, channels, now, onOpen }: { rows: DayRow[]; anchor: string; channels: TargetChannel[]; now: { today: string; fraction: number }; onOpen: () => void }) {
  const m = anchor.slice(0, 7)
  const s = periodStats(rows, monthStart(m), anchor, channels, now)
  const full = periodStats(rows, monthStart(m), monthEnd(m), channels, now)
  return (
    <button onClick={onOpen} className="w-full card p-4 text-left">
      <div className="text-xs text-gray-500">สะสมเดือน{thaiMonth(m)} ถึง {thaiDay(anchor)}</div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
        <span>ยอด <b className="text-gray-900">{baht(s.actual)}</b></span>
        <span>เป้าถึงวันนี้ <b className="text-gray-900">{s.hasTarget ? baht(s.target) : '—'}</b> ({pct(s.pct)})</span>
        <span>เป้าทั้งเดือน <b className="text-gray-900">{full.hasTarget ? baht(full.target) : '—'}</b> · ทำได้ {pct(full.hasTarget ? s.actual / full.target * 100 : null)}</span>
        <span className="text-blue-800 text-xs">ดูทั้งเดือน →</span>
      </div>
    </button>
  )
}

// ── ตารางแยกช่องทาง ──────────────────────────────────────────────────────────
function ChannelTable({ stats, channels, freshness, lastSync }: { stats: PeriodStats; channels: TargetChannel[]; freshness: ApiData['freshness']; lastSync: ApiData['lastSync'] }) {
  const total = stats.actual
  return (
    <div className="glass-card p-5">
      <h3 className="text-sm font-bold text-gray-800">แยกตามช่องทาง</h3>
      <p className="text-xs text-gray-500 mb-3">เป้าของแต่ละช่องมาจากเป้ารายเดือนที่ตั้งไว้ กระจายตามจำนวนวันในช่วงนี้</p>
      <div className="overflow-x-auto">
        <table className="tbl w-full text-xs min-w-[860px]">
          <thead>
            <tr className="text-gray-500">
              <th className="text-left py-2 px-2">ช่องทาง</th>
              <th className="text-right py-2 px-2">ยอดจริง</th>
              <th className="text-right py-2 px-2">เป้า</th>
              <th className="text-left py-2 px-2 w-[200px]">% ของเป้า</th>
              <th className="text-right py-2 px-2">ขาด / เกิน</th>
              <th className="text-right py-2 px-2">สัดส่วนยอด</th>
              <th className="text-left py-2 px-2">ข้อมูลถึง</th>
            </tr>
          </thead>
          <tbody>
            {channels.map(c => {
              const b = stats.byChannel[c]
              const diff = b.comparedActual - b.target
              return (
                <tr key={c} className="border-b border-gray-100">
                  <td className="py-2 px-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-gray-800"><span className="h-2.5 w-2.5 rounded-full" style={{ background: CH[c].color }} />{CH[c].label}</span>
                    <span className="block text-[10px] text-gray-400">{CH[c].source}</span>
                  </td>
                  <td className="text-right py-2 px-2"><span className="font-bold text-gray-900">{b.dataDays ? baht(b.actual) : '—'}</span></td>
                  <td className="text-right py-2 px-2 text-gray-600">{b.target > 0 ? baht(b.target) : '—'}</td>
                  <td className="py-2 px-2">
                    <div className="flex items-center gap-2"><div className="flex-1"><ProgressBar value={b.pct} height={8} /></div><span className="w-14 text-right font-bold text-gray-800">{pct(b.pct)}</span></div>
                  </td>
                  <td className="text-right py-2 px-2">{b.target > 0 ? <span className={diff >= 0 ? 'text-green-700 font-semibold' : 'text-red-700 font-semibold'}>{diff >= 0 ? '+' : '−'}{baht(Math.abs(diff))}</span> : '—'}</td>
                  <td className="text-right py-2 px-2 text-gray-600">{total > 0 ? pct(b.actual / total * 100) : '—'}</td>
                  <td className="py-2 px-2 text-gray-600">
                    {freshness[c] ? thaiDayYear(freshness[c]!) : 'ไม่มีข้อมูล'}
                    {lastSync[c] && <span className="block text-[10px] text-gray-400">ซิงก์ {timeTh(lastSync[c]!)}</span>}
                  </td>
                </tr>
              )
            })}
            <tr className="border-t-2 border-gray-200">
              <td className="py-2 px-2 font-black text-gray-900">รวม</td>
              <td className="text-right py-2 px-2"><span className="font-black text-gray-900">{baht(stats.actual)}</span></td>
              <td className="text-right py-2 px-2"><span className="font-bold text-gray-800">{stats.hasTarget ? baht(stats.target) : '—'}</span></td>
              <td className="py-2 px-2"><div className="flex items-center gap-2"><div className="flex-1"><ProgressBar value={stats.pct} height={8} /></div><span className="w-14 text-right font-black text-gray-900">{pct(stats.pct)}</span></div></td>
              <td className="text-right py-2 px-2">{stats.hasTarget ? <span className={stats.comparedActual >= stats.target ? 'text-green-700 font-bold' : 'text-red-700 font-bold'}>{stats.comparedActual >= stats.target ? '+' : '−'}{baht(Math.abs(stats.comparedActual - stats.target))}</span> : '—'}</td>
              <td className="text-right py-2 px-2 text-gray-600">100%</td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── ตารางรายสัปดาห์ในเดือน ────────────────────────────────────────────────────
function WeekBreakdown({ rows, from, to, channels, now, onOpen }: { rows: DayRow[]; from: string; to: string; channels: TargetChannel[]; now: { today: string; fraction: number }; onOpen: (d: string) => void }) {
  const weeks = [...new Set(dateRange(from, to).map(weekStart))].map(ws => {
    const f = [ws, from].sort()[1], t = [addDays(ws, 6), to].sort()[0]
    return { f, t, s: periodStats(rows, f, t, channels, now) }
  })
  return (
    <div className="glass-card p-5">
      <h3 className="text-sm font-bold text-gray-800 mb-1">รายสัปดาห์ในเดือนนี้</h3>
      <p className="text-xs text-gray-500 mb-3">สัปดาห์เริ่มวันจันทร์ · สัปดาห์ที่คร่อมเดือนนับเฉพาะวันในเดือนนี้ · กดแถวเพื่อดูสัปดาห์นั้น</p>
      <div className="overflow-x-auto">
        <table className="tbl w-full text-xs min-w-[720px]">
          <thead><tr className="text-gray-500">{['สัปดาห์', 'ยอดจริง', 'เป้า', '% ของเป้า', 'ขาด / เกิน', 'สถานะ'].map(h => <th key={h} className={`py-2 px-2 ${h === 'สัปดาห์' || h === '% ของเป้า' || h === 'สถานะ' ? 'text-left' : 'text-right'}`}>{h}</th>)}</tr></thead>
          <tbody>
            {weeks.map(({ f, t, s }) => (
              <tr key={f} onClick={() => onOpen(f)} className="border-b border-gray-100 cursor-pointer hover:bg-blue-50/40">
                <td className="py-2 px-2 font-semibold text-gray-800">{thaiDay(f)} – {thaiDay(t)} <span className="text-[10px] text-gray-400">({daysBetween(f, t)} วัน)</span></td>
                <td className="text-right py-2 px-2 font-bold text-gray-900">{s.dataDays ? baht(s.actual) : <span className="text-gray-300">—</span>}</td>
                <td className="text-right py-2 px-2 text-gray-600">{s.hasTarget ? baht(s.target) : '—'}</td>
                <td className="py-2 px-2 w-[200px]"><div className="flex items-center gap-2"><div className="flex-1"><ProgressBar value={s.pct} height={8} /></div><span className="w-14 text-right font-bold">{pct(s.pct)}</span></div></td>
                <td className="text-right py-2 px-2">{s.hasTarget && s.status !== 'future' ? <span className={s.comparedActual >= s.target ? 'text-green-700' : 'text-red-700'}>{s.comparedActual >= s.target ? '+' : '−'}{baht(Math.abs(s.comparedActual - s.target))}</span> : '—'}</td>
                <td className="py-2 px-2"><StatusChip status={s.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── ตารางรายวันแบบละเอียด + ดาวน์โหลด CSV ─────────────────────────────────────
function DailyTable({ rows, from, to, channels, today, title, onOpen }: { rows: DayRow[]; from: string; to: string; channels: TargetChannel[]; today: string; title: string; onOpen: (d: string) => void }) {
  const list = rows.filter(r => r.date >= from && r.date <= to)
  let cumA = 0, cumT = 0
  const lines = list.map(r => {
    const has = channels.some(c => r.actual[c] !== null && r.actual[c] !== undefined)
    const a = channels.reduce((s, c) => s + (r.actual[c] ?? 0), 0)
    const t = channels.reduce((s, c) => s + (r.target[c] ?? 0), 0)
    cumT += t; if (r.date <= today) cumA += a
    return { r, has, a, t, cumA, cumT }
  })
  function downloadCsv() {
    const head = ['วันที่', ...channels.map(c => CH[c].label), 'ยอดรวม', 'เป้ารายวัน', '% ของเป้าวัน', 'ยอดสะสม', 'เป้าสะสม', '% สะสม']
    const body = lines.map(l => [l.r.date, ...channels.map(c => l.r.actual[c] ?? ''), l.has ? l.a.toFixed(2) : '', l.t.toFixed(2), l.t > 0 && l.has ? (l.a / l.t * 100).toFixed(1) : '', l.cumA.toFixed(2), l.cumT.toFixed(2), l.cumT > 0 ? (l.cumA / l.cumT * 100).toFixed(1) : ''])
    const csv = '﻿' + [head, ...body].map(row => row.map(v => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `sales-target-${from}_${to}.csv`
    a.click(); URL.revokeObjectURL(a.href)
  }
  return (
    <div className="glass-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h3 className="text-sm font-bold text-gray-800">{title} <span className="text-xs font-normal text-gray-500">({thaiDayYear(from)} – {thaiDayYear(to)})</span></h3>
        <button onClick={downloadCsv} className="flex items-center gap-1.5 rounded-lg border border-[#DFE7F3] bg-white px-3 py-1.5 text-xs text-gray-600 hover:border-[#1B3A8C] hover:text-[#1B3A8C]"><Download size={13} />ดาวน์โหลด CSV</button>
      </div>
      <p className="text-xs text-gray-500 mb-3">“—” = ยังไม่มีข้อมูลวันนั้น (ไม่ใช่ขายได้ 0) · กดแถวเพื่อดูวันนั้น</p>
      <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
        <table className="tbl w-full text-xs" style={{ minWidth: 760 + channels.length * 90 }}>
          <thead className="sticky top-0 z-10">
            <tr className="text-gray-500">
              <th className="text-left py-2 px-2">วันที่</th>
              {channels.map(c => <th key={c} className="text-right py-2 px-2"><span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: CH[c].color }} />{CH[c].label}</span></th>)}
              <th className="text-right py-2 px-2">ยอดรวม</th>
              <th className="text-right py-2 px-2">เป้าวัน</th>
              <th className="text-right py-2 px-2">% วัน</th>
              <th className="text-right py-2 px-2">ยอดสะสม</th>
              <th className="text-right py-2 px-2">เป้าสะสม</th>
              <th className="text-right py-2 px-2">% สะสม</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(({ r, has, a, t, cumA, cumT }) => {
              const future = r.date > today
              const dayPct = t > 0 && has ? a / t * 100 : null
              return (
                <tr key={r.date} onClick={() => onOpen(r.date)} className={`border-b border-gray-100 cursor-pointer hover:bg-blue-50/40 ${r.date === today ? 'bg-amber-50/60' : ''} ${future ? 'opacity-50' : ''}`}>
                  <td className="py-1.5 px-2 whitespace-nowrap"><span className="font-semibold text-gray-800">{thaiDay(r.date)}</span> <span className="text-[10px] text-gray-400">{thaiWeekday(r.date)}{r.date === today ? ' · วันนี้' : ''}</span></td>
                  {channels.map(c => <td key={c} className="text-right py-1.5 px-2 text-gray-600">{r.actual[c] === null || r.actual[c] === undefined ? <span className="text-gray-300">—</span> : formatNumber(Math.round(r.actual[c]!))}</td>)}
                  <td className="text-right py-1.5 px-2"><span className="font-bold text-gray-900">{has ? formatNumber(Math.round(a)) : <span className="text-gray-300">—</span>}</span></td>
                  <td className="text-right py-1.5 px-2 text-gray-500">{t > 0 ? formatNumber(Math.round(t)) : '—'}</td>
                  <td className="text-right py-1.5 px-2"><span className="font-semibold" style={{ color: dayPct === null ? '#94a3b8' : barTone(dayPct) }}>{pct(dayPct, 0)}</span></td>
                  <td className="text-right py-1.5 px-2 text-gray-700">{future ? '' : formatNumber(Math.round(cumA))}</td>
                  <td className="text-right py-1.5 px-2 text-gray-500">{cumT > 0 ? formatNumber(Math.round(cumT)) : '—'}</td>
                  <td className="text-right py-1.5 px-2"><span className="font-semibold" style={{ color: future || cumT === 0 ? '#94a3b8' : barTone(cumA / cumT * 100) }}>{future || cumT === 0 ? '' : pct(cumA / cumT * 100, 0)}</span></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── ย้อนหลัง ─────────────────────────────────────────────────────────────────
function HistoryTable({ rows, mode, anchor, customFrom, customTo, channels, now, dataFrom, onOpen }: {
  rows: DayRow[]; mode: ViewMode; anchor: string; customFrom: string; customTo: string; channels: TargetChannel[]; now: { today: string; fraction: number }; dataFrom: string
  onOpen: (m: ViewMode, anchor: string) => void
}) {
  // กำหนดเอง → แตกเป็นรายเดือนในช่วงนั้น · โหมดอื่น → ย้อนหลังตามหน่วยของโหมด
  const unit: FixedMode = mode === 'custom' || mode === 'month' ? 'month' : mode
  let periods: { from: string; to: string }[]
  if (mode === 'custom') {
    periods = [...new Set(dateRange(customFrom, customTo).map(d => d.slice(0, 7)))].reverse()
      .map(m => ({ from: [monthStart(m), customFrom].sort()[1], to: [monthEnd(m), customTo].sort()[0] }))
  } else {
    const count = mode === 'day' ? 30 : 12
    periods = Array.from({ length: count }, (_, i) => periodOf(unit, shiftAnchor(unit, anchor, -i))).filter(p => p.from >= dataFrom)
  }
  const list = periods.map(p => ({ ...p, s: periodStats(rows, p.from, p.to, channels, now) }))
  const withTarget = list.filter(x => x.s.hasTarget && x.s.to < now.today)
  const hit = withTarget.filter(x => x.s.actual >= x.s.target).length
  const chart = [...list].reverse().map(x => ({ label: unit === 'month' ? thaiMonthShort(x.from.slice(0, 7)) : unit === 'week' ? thaiDay(x.from) : thaiDay(x.from), actual: x.s.actual, target: x.s.hasTarget ? x.s.target : null }))
  const unitName = unit === 'month' ? 'เดือน' : unit === 'week' ? 'สัปดาห์' : 'วัน'
  return (
    <div className="glass-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-gray-800 flex items-center gap-1.5"><History size={15} />{mode === 'custom' ? 'แยกรายเดือนในช่วงที่เลือก' : `ย้อนหลัง ${list.length} ${unitName}`}</h3>
        {withTarget.length > 0 && <span className="text-xs text-gray-600">ถึงเป้า <b className="text-gray-900">{hit}/{withTarget.length}</b> {unitName}ที่จบแล้ว</span>}
      </div>
      <p className="text-xs text-gray-500 mb-2">กดแถวเพื่อเปิดดูช่วงนั้นแบบละเอียด</p>
      {chart.length > 1 && (
        <ResponsiveContainer width="100%" height={220}>
          <ComposedChart data={chart} margin={{ top: 5, right: 10, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F7" vertical={false} />
            <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={8} />
            <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={v => formatCompact(v)} width={48} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown, n: unknown) => [v === null || v === undefined ? '—' : baht(Number(v)), String(n)] as [string, string]} cursor={{ fill: 'rgba(27,58,140,0.06)' }} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="actual" name="ยอดจริง" fill={ACTUAL_COLOR} radius={[4, 4, 0, 0]} maxBarSize={36} />
            <Line type="monotone" dataKey="target" name="เป้า" stroke={TARGET_COLOR} strokeWidth={2} strokeDasharray="5 4" dot={{ r: 3 }} connectNulls={false} />
          </ComposedChart>
        </ResponsiveContainer>
      )}
      <div className="overflow-x-auto mt-2">
        <table className="tbl w-full text-xs min-w-[820px]">
          <thead><tr className="text-gray-500">
            <th className="text-left py-2 px-2">ช่วง</th><th className="text-right py-2 px-2">ยอดจริง</th><th className="text-right py-2 px-2">เป้า</th>
            <th className="text-left py-2 px-2 w-[200px]">% ของเป้า</th><th className="text-right py-2 px-2">ขาด / เกิน</th><th className="text-right py-2 px-2">ออเดอร์</th>
            <th className="text-right py-2 px-2">เฉลี่ย/วัน</th><th className="text-left py-2 px-2">สถานะ</th>
          </tr></thead>
          <tbody>
            {list.map(({ from, to, s }) => (
              <tr key={from} onClick={() => onOpen(unit, from)} className={`border-b border-gray-100 cursor-pointer hover:bg-blue-50/40 ${from <= now.today && to >= now.today ? 'bg-amber-50/60' : ''}`}>
                <td className="py-2 px-2 font-semibold text-gray-800 whitespace-nowrap">{unit === 'month' && mode !== 'custom' ? thaiMonth(from.slice(0, 7)) : shortPeriod(unit, from, to)}{mode === 'custom' && <span className="block text-[10px] text-gray-400">{thaiDay(from)} – {thaiDay(to)}</span>}</td>
                <td className="text-right py-2 px-2 font-bold text-gray-900">{s.dataDays ? baht(s.actual) : <span className="text-gray-300">—</span>}</td>
                <td className="text-right py-2 px-2 text-gray-600">{s.hasTarget ? baht(s.target) : '—'}</td>
                <td className="py-2 px-2"><div className="flex items-center gap-2"><div className="flex-1"><ProgressBar value={s.pct} height={8} /></div><span className="w-14 text-right font-bold">{pct(s.pct)}</span></div></td>
                <td className="text-right py-2 px-2">{s.hasTarget && s.status !== 'future' ? <span className={s.comparedActual >= s.target ? 'text-green-700' : 'text-red-700'}>{s.comparedActual >= s.target ? '+' : '−'}{baht(Math.abs(s.comparedActual - s.target))}</span> : '—'}</td>
                <td className="text-right py-2 px-2 text-gray-600">{formatNumber(s.orders)}</td>
                <td className="text-right py-2 px-2 text-gray-600">{s.elapsedDays > 0 ? baht(s.avgPerDay) : '—'}</td>
                <td className="py-2 px-2"><StatusChip status={s.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── ตั้งเป้า ──────────────────────────────────────────────────────────────────
function TargetEditor({ data, initialMonth, onSaved }: { data: ApiData; initialMonth: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(initialMonth)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [weights, setWeights] = useState<{ date: string; weight: string }[]>([])
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const saved = data.config.months[month]
  const resolved = data.months[month]
  const fill = useCallback((t: MonthTarget | null | undefined) => {
    setDraft(Object.fromEntries(CHANNEL_KEYS.map(c => [c, t?.channels[c] !== undefined ? String(t.channels[c]) : ''])))
    setWeights(Object.entries(t?.dayWeights ?? {}).map(([date, w]) => ({ date, weight: String(w) })))
    setNote(t?.note ?? '')
  }, [])
  // ตามช่วงที่ดูอยู่เฉพาะตอนที่กล่องปิด — ระหว่างกรอกอยู่ห้ามเปลี่ยนเดือนใต้มือ
  useEffect(() => { if (!open) setMonth(initialMonth) }, [initialMonth, open])
  useEffect(() => { setMsg(null) }, [month])
  useEffect(() => { fill(saved ?? resolved?.target ?? null) }, [month, data.revision]) // eslint-disable-line react-hooks/exhaustive-deps

  const nums = CHANNEL_KEYS.map(c => (draft[c] ?? '').trim() === '' ? null : Number(draft[c]))
  const invalid = nums.some(n => n !== null && (!Number.isFinite(n) || n < 0)) || weights.some(w => !w.date.startsWith(month) || !(Number(w.weight) >= 0) || !Number.isFinite(Number(w.weight)))
  const total = nums.reduce<number>((s, n) => s + (n ?? 0), 0)
  const days = monthDays(month)
  const wMap = Object.fromEntries(weights.filter(w => w.date.startsWith(month) && Number.isFinite(Number(w.weight))).map(w => [w.date, Number(w.weight)]))
  const weightSum = monthDates(month).reduce((s, d) => s + (wMap[d] ?? 1), 0)
  const normalDay = weightSum > 0 ? total / weightSum : 0

  const sourceText = saved ? 'ตั้งในหน้านี้แล้ว'
    : resolved?.source.kind === 'sheet' ? 'ยังไม่ได้ตั้งในหน้านี้ — ตอนนี้ใช้เป้าจากหน้าบันทึกยอดขายรายวัน'
    : resolved?.source.kind === 'carried' ? `ยังไม่ได้ตั้ง — ตอนนี้ยกเป้า${thaiMonth(resolved.source.from)}มาใช้`
    : 'ยังไม่ได้ตั้งเป้า'

  async function submit(target: MonthTarget | null) {
    setSaving(true); setMsg(null)
    try {
      const res = await fetch('/api/targets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ month, target, baseRevision: data.revision }) })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || 'บันทึกไม่สำเร็จ')
      setMsg({ ok: true, text: target ? `บันทึกเป้า${thaiMonth(month)}แล้ว` : `ล้างเป้า${thaiMonth(month)}แล้ว` })
      onSaved()
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ' })
    } finally { setSaving(false) }
  }
  function save() {
    const channels: MonthTarget['channels'] = {}
    CHANNEL_KEYS.forEach((c, i) => { if (nums[i] !== null) channels[c] = nums[i]! })
    void submit({ channels, dayWeights: wMap, note })
  }
  function copyPrev() {
    const prev = addMonths(month, -1)
    const t = data.config.months[prev] ?? data.months[prev]?.target
    if (t) { setDraft(Object.fromEntries(CHANNEL_KEYS.map(c => [c, t.channels[c] !== undefined ? String(t.channels[c]) : '']))); setMsg(null) }
    else setMsg({ ok: false, text: `ไม่พบเป้าของ${thaiMonth(prev)}` })
  }

  return (
    <div className="glass-card p-5">
      <button onClick={() => setOpen(o => !o)} className="flex w-full items-center justify-between gap-2 text-left" aria-expanded={open}>
        <span className="flex items-center gap-2 text-sm font-bold text-gray-800"><Settings2 size={16} />ตั้งเป้ายอดขาย (รายเดือนต่อช่องทาง)</span>
        <span className="text-xs text-blue-800">{open ? 'ซ่อน' : 'เปิดตั้งเป้า'}</span>
      </button>
      {open && (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-gray-600">เดือน <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} className="ml-1 rounded-lg border border-[#DFE7F3] bg-white px-2 py-1 text-xs" /></label>
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${saved ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>{sourceText}</span>
            <button onClick={copyPrev} className="rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs hover:border-gray-300">คัดลอกเป้าจากเดือนก่อน</button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {TARGET_CHANNELS.map((c, i) => (
              <label key={c.key} className="block text-xs font-medium text-gray-600">
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: c.color }} />{c.label} · เป้าทั้งเดือน (บาท)</span>
                <input type="number" inputMode="decimal" min={0} step="1" value={draft[c.key] ?? ''} placeholder="ไม่ตั้งเป้า"
                  onChange={e => setDraft(d => ({ ...d, [c.key]: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-[#DFE7F3] bg-white px-3 py-2 text-sm focus:border-[#1B3A8C] focus:outline-none" />
                <span className="text-[10px] text-gray-400">{nums[i] !== null && Number.isFinite(nums[i]) ? `≈ วันละ ${baht(nums[i]! / weightSum)} · สัปดาห์ละ ${baht(nums[i]! / weightSum * 7)}` : ' '}</span>
              </label>
            ))}
          </div>
          <div className="rounded-xl border border-line bg-soft p-3 text-sm">
            เป้ารวมทั้งเดือน <b className="text-gray-900">{baht(total)}</b> · {days} วัน · วันปกติวันละ <b className="text-gray-900">{baht(normalDay)}</b> · สัปดาห์ละประมาณ <b className="text-gray-900">{baht(normalDay * 7)}</b>
          </div>

          <div>
            <div className="text-xs font-semibold text-gray-700">วันพิเศษ (เช่น แคมเปญ {month.slice(5, 7)}.{month.slice(5, 7)}) — ให้วันนั้นมีเป้ากี่เท่าของวันปกติ</div>
            <p className="text-[11px] text-gray-500">เป้าทั้งเดือนเท่าเดิม แค่ย้ายน้ำหนักไปไว้วันพิเศษ วันอื่นจะลดลงให้เอง · ใส่ 0 = วันหยุดไม่มีเป้า</p>
            <div className="mt-2 space-y-1.5">
              {weights.map((w, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2 text-xs">
                  <input type="date" value={w.date} min={monthStart(month)} max={monthEnd(month)} onChange={e => setWeights(ws => ws.map((x, j) => j === i ? { ...x, date: e.target.value } : x))} className="rounded-lg border border-[#DFE7F3] bg-white px-2 py-1" />
                  <span>×</span>
                  <input type="number" min={0} max={50} step="0.5" value={w.weight} onChange={e => setWeights(ws => ws.map((x, j) => j === i ? { ...x, weight: e.target.value } : x))} className="w-20 rounded-lg border border-[#DFE7F3] bg-white px-2 py-1" />
                  <span className="text-gray-500">เท่า = เป้าวันนั้น {Number.isFinite(Number(w.weight)) ? baht(normalDay * Number(w.weight)) : '—'}</span>
                  {!w.date.startsWith(month) && <span className="text-red-600">ต้องเป็นวันในเดือนนี้</span>}
                  <button onClick={() => setWeights(ws => ws.filter((_, j) => j !== i))} aria-label="ลบวันพิเศษ" className="rounded p-1 text-gray-400 hover:text-red-600"><Trash2 size={14} /></button>
                </div>
              ))}
              <button onClick={() => setWeights(ws => [...ws, { date: `${month}-${month.slice(5, 7)}`, weight: '2' }])} className="flex items-center gap-1 rounded-lg border border-dashed border-gray-300 px-2.5 py-1 text-xs text-gray-600 hover:border-gray-400"><Plus size={13} />เพิ่มวันพิเศษ</button>
            </div>
          </div>
          <label className="block text-xs text-gray-600">หมายเหตุ (ไม่บังคับ)
            <input value={note} maxLength={500} onChange={e => setNote(e.target.value)} className="mt-1 w-full rounded-lg border border-[#DFE7F3] bg-white px-3 py-2 text-sm" placeholder="เช่น เป้าตามแผนการตลาด Q4" />
          </label>
          {msg && <div role="status" className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}`}>{msg.text}</div>}
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={save} disabled={saving || invalid || total <= 0} className="theme-blue text-sm disabled:opacity-50">{saving ? 'กำลังบันทึก...' : `บันทึกเป้า${thaiMonth(month)}`}</button>
            {saved && <button onClick={() => { if (confirm(`ล้างเป้า${thaiMonth(month)}? (ประวัติยังเก็บไว้)`)) void submit(null) }} disabled={saving} className="rounded-full border border-red-200 px-4 py-2 text-xs text-red-700 hover:bg-red-50">ล้างเป้าเดือนนี้</button>}
            {invalid && <span className="text-xs text-red-600">ตรวจตัวเลขอีกครั้ง (ต้องเป็น 0 ขึ้นไป)</span>}
          </div>
          <p className="text-[11px] text-gray-400">หน้านี้เปิดได้โดยไม่ต้องล็อกอิน ทุกการแก้ไขถูกเก็บในประวัติด้านล่าง ย้อนกลับได้</p>
        </div>
      )}
    </div>
  )
}

function ChangeLog({ history }: { history: TargetChange[] }) {
  if (!history.length) return null
  const sum = (t: MonthTarget | null) => t ? Object.values(t.channels).reduce((s, v) => s + (v ?? 0), 0) : null
  return (
    <details className="glass-card p-5">
      <summary className="cursor-pointer text-sm font-bold text-gray-800">ประวัติการแก้ไขเป้า ({history.length} ครั้งล่าสุด)</summary>
      <div className="overflow-x-auto mt-3">
        <table className="tbl w-full text-xs min-w-[640px]">
          <thead><tr className="text-gray-500"><th className="text-left py-2 px-2">เวลา</th><th className="text-left py-2 px-2">เดือน</th><th className="text-right py-2 px-2">เป้าเดิม</th><th className="text-right py-2 px-2">เป้าใหม่</th><th className="text-left py-2 px-2">ผู้แก้ไข</th></tr></thead>
          <tbody>
            {history.map(h => (
              <Fragment key={h.revision}>
                <tr className="border-b border-gray-100">
                  <td className="py-1.5 px-2 whitespace-nowrap">{timeTh(h.at)}</td>
                  <td className="py-1.5 px-2">{thaiMonth(h.month)}</td>
                  <td className="text-right py-1.5 px-2 text-gray-500">{sum(h.before) === null ? '—' : baht(sum(h.before)!)}</td>
                  <td className="text-right py-1.5 px-2 font-semibold">{sum(h.after) === null ? 'ล้างเป้า' : baht(sum(h.after)!)}</td>
                  <td className="py-1.5 px-2 text-gray-600">{h.actor}</td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}
