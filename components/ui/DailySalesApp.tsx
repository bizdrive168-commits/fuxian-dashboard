'use client'
import { useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { Save, ArrowLeft, RefreshCw, ClipboardPen, ChartNoAxesCombined, History, Settings2 } from 'lucide-react'
import { channels, deriveRow, ratio, summarize, type Channel, type DailyAdsReport } from '@/lib/daily-ads/model'
import { numberFields, receiptFields, monthDays, type NumberField, type SavedEdit } from '@/lib/daily-ads/entries'
import { DailyAdsPanel } from './DailyAdsPanel'
import type { SheetSyncStatus } from '@/lib/daily-ads/store'

interface Data { report: DailyAdsReport; edits: SavedEdit[]; syncs: SheetSyncStatus[]; importedAt: string | null; user: { name: string; email?: string } | null; history: { kind: string; key: string; revision: number; createdAt: string; actor: string }[] }
type Mode = 'entry' | 'receipt' | 'settings'
type Draft = Record<string, string>
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const fmt = (n: number | null) => n === null ? '—' : n.toLocaleString('th-TH', { maximumFractionDigits: 2, minimumFractionDigits: 2 })
const fieldLabels: Record<NumberField, string> = { sales: 'ยอดขายจริง (บาท)', ads: 'ค่าโฆษณา (บาท)', orders: 'จำนวนออเดอร์', visitors: 'ผู้เข้าชมร้าน', transfer: 'ยอดโอน (บาท)', cod: 'ยอด COD (บาท)', calls: 'โทรรวม (สาย)', answered: 'รับสาย (สาย)', missed: 'ไม่รับสาย (สาย)', conversionValue: 'ยอดขายจากโฆษณา (บาท)', adOrders: 'ออเดอร์จากโฆษณา', newMessages: 'ข้อความใหม่', oldMessages: 'ข้อความเดิม', talkSeconds: 'เวลาคุยรวม (วินาที)', size: 'Size ตามรายงานเดิม' }
const channelFields: Record<Channel, NumberField[]> = {
  Facebook: ['sales', 'ads', 'transfer', 'cod', 'orders', 'visitors', 'newMessages', 'oldMessages', 'conversionValue'],
  Line: ['sales', 'transfer', 'cod', 'orders'],
  Tiktok: ['ads', 'sales', 'orders', 'visitors', 'conversionValue', 'adOrders'],
  Shopee: ['ads', 'sales', 'orders', 'visitors', 'conversionValue', 'adOrders'],
  Lazada: ['ads', 'sales', 'orders', 'conversionValue', 'adOrders'],
  CRM: ['calls', 'answered', 'missed', 'talkSeconds', 'orders', 'sales', 'size'],
}
const cashLabels = { goship: 'Goship: Facebook + LINE (บาท)', tiktok: 'TikTok รับจริง (บาท)', shopee: 'Shopee รับจริง (บาท)', lazada: 'Lazada รับจริง (บาท)', returned: 'ยอดตีกลับ (บาท)' }
const inputClass = 'w-full mt-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-50'

export function DailySalesApp() {
  const [month, setMonth] = useState(today().slice(0, 7))
  const [date, setDate] = useState(today())
  const [channel, setChannel] = useState<Channel>('Facebook')
  const [mode, setMode] = useState<Mode>('entry')
  const [view, setView] = useState<'edit' | 'report' | 'history'>('edit')
  const [data, setData] = useState<Data | null>(null)
  const [draft, setDraft] = useState<Draft>({})
  const [dirty, setDirty] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [version, setVersion] = useState(0)
  const [syncs, setSyncs] = useState<SheetSyncStatus[]>([])
  const [loginFailed, setLoginFailed] = useState(false)
  useEffect(() => { setLoginFailed(new URLSearchParams(window.location.search).get('employee_login') === 'failed') }, [])
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setData(null); setError('')
    fetch(`/api/daily-sales?month=${month}`, { signal: controller.signal, cache: 'no-store' })
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error); return d as Data })
      .then(d => { setData(d); setSyncs(d.syncs ?? []) }).catch(e => { if (!controller.signal.aborted) setError(e.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [month, version])
  const waitingForSheet = syncs.some(s => ['pending', 'syncing', 'error'].includes(s.status))
  useEffect(() => {
    if (!waitingForSheet) return
    const controller = new AbortController()
    const timer = setInterval(() => {
      fetch(`/api/daily-sales?month=${month}`, { signal: controller.signal, cache: 'no-store' }).then(async r => { if (r.ok) { const d = await r.json(); if (!controller.signal.aborted) setSyncs(d.syncs ?? []) } }).catch(() => {})
    }, 10000)
    return () => { controller.abort(); clearInterval(timer) }
  }, [month, waitingForSheet])
  useEffect(() => {
    if (syncs.length && syncs.every(s => s.status === 'synced')) setMessage(m => m.includes('กำลังส่ง') ? 'บันทึกในระบบและ Google Sheets สำเร็จแล้ว' : m)
  }, [syncs])
  useEffect(() => {
    if (!data) return
    const values: Draft = {}
    if (mode === 'settings') {
      for (const c of channels) values[c] = String(data.report.targets[c])
      values.dailyMinimum = String(data.report.dailyMinimum)
    } else if (mode === 'receipt') {
      const r = data.report.receipts.find(r => r.date === date)
      for (const f of receiptFields) values[f] = r?.[f] == null ? '' : String(r[f])
      values.note = r?.note ?? ''
    } else {
      const r = data.report.rows.find(r => r.date === date && r.channel === channel)
      for (const f of numberFields) values[f] = r?.[f] == null ? '' : String(r[f])
      values.note = r?.note ?? ''
    }
    setDraft(values); setDirty(false)
  }, [data, mode, date, channel])
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const canLeave = () => !dirty || window.confirm('มีข้อมูลที่ยังไม่ได้บันทึก ต้องการเปลี่ยนรายการและทิ้งข้อมูลที่กรอกไว้หรือไม่?')
  const change = (key: string, value: string) => { setDraft(d => ({ ...d, [key]: value })); setDirty(true); setMessage(''); setError('') }
  const key = mode === 'settings' ? month : mode === 'receipt' ? date : `${date}:${channel}`
  const saved = data?.edits.find(e => e.kind === mode && e.key === key)
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!data?.user || saving) return
    setSaving(true); setError(''); setMessage('')
    const n = (key: string) => draft[key] === '' || draft[key] === undefined ? null : Number(draft[key])
    const payload = mode === 'settings' ? { targets: Object.fromEntries(channels.map(c => [c, n(c)])), dailyMinimum: n('dailyMinimum') } : { ...Object.fromEntries((mode === 'receipt' ? receiptFields : numberFields).map(f => [f, n(f)])), note: draft.note ?? '' }
    try {
      const r = await fetch('/api/daily-sales', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: mode, date, month, channel, expectedRevision: saved?.revision ?? 0, data: payload }) })
      const result = await r.json()
      if (!r.ok) throw new Error(result.error)
      setDirty(false); setMessage(`บันทึกในระบบแล้ว · กำลังส่งไป Google Sheets · ${new Date(result.updatedAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}`)
      setVersion(v => v + 1)
    } catch (e) { setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ') }
    finally { setSaving(false) }
  }
  async function importSource() {
    if (!canLeave()) return
    setSaving(true); setError(''); setMessage('')
    try {
      const r = await fetch('/api/daily-sales', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'import' }) })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error)
      setMessage('นำเข้าข้อมูลต้นทางแล้ว ข้อมูลที่กรอกในเว็บยังคงอยู่'); setVersion(v => v + 1)
    } catch (e) { setError(e instanceof Error ? e.message : 'นำเข้าไม่สำเร็จ') }
    finally { setSaving(false) }
  }
  async function retrySheet() {
    setSaving(true); setError('')
    try {
      const r = await fetch('/api/daily-sales', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'sync', month }) })
      const result = await r.json()
      if (!r.ok) throw new Error(result.error)
      setSyncs(s => s.map(x => x.status === 'synced' ? x : { ...x, status: 'pending', error: null }))
      setMessage('กำลังส่งรายการที่ค้างไป Google Sheets')
    } catch (e) { setError(e instanceof Error ? e.message : 'ส่งข้อมูลไม่สำเร็จ') }
    finally { setSaving(false) }
  }
  const previewBase = data?.report.rows.find(r => r.date === date && r.channel === channel)
  const preview = previewBase ? deriveRow({ ...previewBase, ...Object.fromEntries(numberFields.map(f => [f, draft[f] === '' || draft[f] === undefined ? null : Number(draft[f])])) }) : null
  const summary = data ? summarize(data.report, `${month}-01`, `${month}-${monthDays(month)}`) : null
  const fields = mode === 'receipt' ? receiptFields : channelFields[channel]
  return <div className="min-h-full text-gray-900">
    <header className="border-b border-gray-200 bg-white px-5 py-5 sm:px-8">
      <Link href="/dashboard" className="text-xs text-gray-500 inline-flex gap-1 items-center"><ArrowLeft size={14} />กลับแดชบอร์ดเดิม</Link>
      <div className="flex justify-between items-start gap-4 flex-wrap mt-4"><div><div className="text-xs tracking-wider font-semibold text-blue-700">DAILY SALES WORKSPACE</div><h1 className="text-2xl font-bold mt-1">บันทึกยอดขายประจำวัน</h1><p className="text-sm text-gray-500 mt-2">กรอกครั้งเดียว · สรุป 6 ช่องทาง · ติดตามเงินรับจริง</p></div><label className="text-xs text-gray-500">เดือนรายงาน<input type="month" aria-label="เดือนรายงาน" min="2020-01" max="2099-12" value={month} disabled={saving} onChange={e => { if (e.target.value && canLeave()) { setMonth(e.target.value); setDate(`${e.target.value}-01`); setMessage('') } }} className={inputClass} /></label></div>
    </header>
    <div className="p-4 sm:p-6 max-w-[1600px] mx-auto space-y-5">
      {data?.user && <div className="flex flex-wrap justify-between items-center gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-xs text-green-900"><span>บัญชีพนักงาน BizDrive · <b>{data.user.name}</b> {data.user.email && `(${data.user.email})`}</span><form method="POST" action="/api/employee-auth/logout"><button className="underline" type="submit">ออกจากหน้ายอดขาย</button></form></div>}
      {loginFailed && <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">ยืนยันบัญชีพนักงานไม่สำเร็จหรือลิงก์หมดอายุ กรุณากดเข้าสู่ระบบพนักงานอีกครั้ง</div>}
      <div className="flex flex-wrap gap-2 items-center">{([['edit', ClipboardPen, 'กรอกข้อมูล'], ['report', ChartNoAxesCombined, 'รายงานและเป้าขาย'], ['history', History, 'ประวัติการแก้ไข']] as const).map(([v, Icon, label]) => <button key={v} onClick={() => setView(v)} className={`rounded-lg px-4 py-2.5 text-sm flex items-center gap-2 border ${view === v ? 'bg-blue-700 text-white border-blue-700' : 'bg-white border-gray-200 text-gray-600'}`}><Icon size={16} />{label}</button>)}<button aria-label="โหลดข้อมูลล่าสุด" disabled={loading || saving} onClick={() => { if (canLeave()) { setDirty(false); setVersion(v => v + 1) } }} className="ml-auto rounded-lg p-2.5 border border-gray-200 bg-white"><RefreshCw size={16} className={loading ? 'animate-spin' : ''} /></button></div>
      {message && <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">{message}</div>}
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {loading && <p role="status" className="text-sm text-gray-500">กำลังโหลดข้อมูลเดือน {month}…</p>}
      {data && summary && <>
        {syncs.length > 0 && <div className={`rounded-xl border p-4 text-xs ${syncs.every(s => s.status === 'synced') ? 'border-green-200 bg-green-50 text-green-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
          <div className="flex items-center justify-between flex-wrap gap-3"><span className="font-semibold">Google Sheets · {syncs.filter(s => s.status === 'synced').length}/{syncs.length} รายการส่งสำเร็จ {syncs.every(s => s.status === 'synced') ? '✓' : '· รายการที่เหลือยังรอส่ง'}</span>{data.user && syncs.some(s => s.status !== 'synced') && <button type="button" disabled={saving} onClick={retrySheet} className="underline font-semibold">ลองส่งชีตอีกครั้ง</button>}</div>
          {syncs.filter(s => s.status === 'error' || s.status === 'blocked').slice(0, 3).map(s => <p className="mt-2" key={s.kind + s.key}>{s.key}: {s.error}</p>)}
          {syncs.some(s => s.status === 'error') && <p className="mt-2">ข้อมูลในเว็บบันทึกแล้ว ระบบจะลองส่งชีตใหม่อัตโนมัติภายในประมาณ 5 นาที</p>}
        </div>}
        {view === 'edit' && <>
          {!data.user && <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900"><a href="/api/employee-auth/start" className="inline-flex rounded-lg bg-blue-700 px-4 py-2.5 text-white font-semibold">เข้าสู่ระบบพนักงาน BizDrive</a><p className="text-xs mt-3">ใช้บัญชีเดียวกับระบบพนักงาน หากเข้าสู่ระบบไว้แล้วจะกลับมาหน้านี้ได้ทันที</p></div>}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[['ยอดขายเดือนนี้', `฿${fmt(summary.sales)}`], ['ค่าโฆษณาที่บันทึก', `฿${fmt(summary.ads)}`], ['เป้ายอดขายเดือนนี้', `฿${fmt(summary.target)}`], ['ข้อมูลที่ต้องตรวจ', `${summary.issues.length} วัน/ช่องทาง`]].map(([label, value]) => <div key={label} className="glass-card p-4"><p className="text-xs text-gray-500">{label}</p><p className="text-lg font-bold mt-2">{value}</p></div>)}</div>
          <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-5 items-start">
            <form onSubmit={save} className="glass-card overflow-hidden">
              <div className="border-b border-gray-100 p-4 flex gap-2 flex-wrap">{([['entry', 'ยอดขายและ Ads'], ['receipt', 'เงินรับจริง / COD'], ['settings', 'ตั้งเป้าขาย']] as const).map(([m, label]) => <button type="button" key={m} disabled={saving} onClick={() => { if (canLeave()) { setMode(m); setError(''); setMessage('') } }} className={`rounded-lg px-3 py-2 text-xs font-medium ${mode === m ? 'bg-blue-100 text-blue-900' : 'text-gray-500 hover:bg-gray-50'}`}>{m === 'settings' && <Settings2 size={12} className="inline mr-1" />}{label}</button>)}</div>
              <fieldset disabled={!data.user || saving} className="p-5 space-y-5">
                <legend className="sr-only">{mode === 'entry' ? 'กรอกยอดขายรายช่องทาง' : mode === 'receipt' ? 'กรอกเงินรับจริง' : 'ตั้งเป้ารายเดือน'}</legend>
                {mode !== 'settings' && <div className="grid sm:grid-cols-2 gap-4"><label className="text-xs font-medium text-gray-600">{mode === 'receipt' ? 'วันที่รับเงินจริง' : 'วันที่ขาย'}<input type="date" aria-label={mode === 'receipt' ? 'วันที่รับเงินจริง' : 'วันที่ขาย'} required min={`${month}-01`} max={`${month}-${monthDays(month)}`} value={date} onChange={e => { if (e.target.value && canLeave()) { setDate(e.target.value); setMessage('') } }} className={inputClass} /></label>{mode === 'entry' && <label className="text-xs font-medium text-gray-600">ช่องทาง<select aria-label="ช่องทาง" value={channel} onChange={e => { if (canLeave()) { setChannel(e.target.value as Channel); setMessage('') } }} className={inputClass}>{channels.map(c => <option key={c} value={c}>{c === 'Tiktok' ? 'TikTok' : c === 'Line' ? 'LINE' : c}</option>)}</select></label>}</div>}
                {mode === 'entry' && <p className="text-xs text-gray-500">กรอกเฉพาะข้อมูลจริง · ไม่มีรายการให้ใส่ 0 · ยังไม่ทราบให้เว้นว่าง{channel === 'Facebook' ? ' · หากกรอกข้อความใหม่และเดิมครบ ระบบจะรวมให้อัตโนมัติ' : ''}</p>}
                {mode === 'receipt' && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">บันทึกตามวันที่เงินเข้าจริง แยกจากวันขาย ยอดตีกลับเก็บแยกและไม่หักยอดเงินรับซ้ำ</p>}
                <div className="grid sm:grid-cols-2 gap-4">{mode === 'settings' ? [...channels, 'dailyMinimum'].map(f => <label key={f} className="text-xs font-medium text-gray-600">{f === 'dailyMinimum' ? 'ขั้นต่ำยอดขายต่อวัน (บาท)' : `${f} เป้ารายเดือน (บาท)`}<input type="number" min="0" max="10000000000" step="0.01" required aria-label={f === 'dailyMinimum' ? 'ขั้นต่ำยอดขายต่อวัน' : `เป้า ${f}`} value={draft[f] ?? ''} onChange={e => change(f, e.target.value)} className={inputClass} /></label>) : fields.map(f => {
                  const label = mode === 'receipt' ? cashLabels[f as keyof typeof cashLabels] : f === 'visitors' && channel === 'Facebook' ? 'ข้อความทั้งหมด' : fieldLabels[f as NumberField]
                  const integer = ['orders', 'visitors', 'calls', 'answered', 'missed', 'adOrders', 'newMessages', 'oldMessages', 'talkSeconds'].includes(f)
                  return <label key={f} className="text-xs font-medium text-gray-600">{label}<input type="number" min="0" max="10000000000" step={integer ? '1' : '0.01'} aria-label={label} value={draft[f] ?? ''} placeholder="ยังไม่กรอก" onChange={e => change(f, e.target.value)} className={inputClass} /></label>
                })}</div>
                {mode !== 'settings' && <label className="block text-xs font-medium text-gray-600">หมายเหตุ<textarea aria-label="หมายเหตุ" rows={3} maxLength={2000} value={draft.note ?? ''} onChange={e => change('note', e.target.value)} placeholder="เช่น โปรโมชัน / ข้อมูลยังรอตรวจ / เลขอ้างอิงรับเงิน" className={inputClass} /></label>}
                <div className="flex justify-between items-center gap-3 border-t border-gray-100 pt-4"><span className="text-xs text-gray-500">{dirty ? 'มีข้อมูลที่ยังไม่บันทึก' : saved ? `แก้ไขครั้งที่ ${saved.revision} · ${saved.actor}` : 'ข้อมูลตั้งต้น / ยังไม่มีการบันทึกผ่านเว็บ'}</span><button type="submit" disabled={!dirty || saving} className="flex items-center gap-2 rounded-lg bg-blue-700 text-white px-5 py-2.5 text-sm font-semibold disabled:opacity-40"><Save size={16} />{saving ? 'กำลังบันทึก…' : 'บันทึกข้อมูล'}</button></div>
              </fieldset>
            </form>
            <aside className="space-y-4">
              {mode === 'entry' && preview && <div className="glass-card p-5 space-y-4"><h2 className="text-sm font-semibold">คำนวณจากข้อมูลที่กรอก</h2>{[['ยอดขาย', `฿${fmt(preview.sales)}`], ['AOV', `฿${fmt(ratio(preview.sales, preview.orders))}`], ['ยอดขาย / Ads', ratio(preview.sales, preview.ads)?.toFixed(2) ?? '—'], ['CVR / Con%', preview.cvr === null ? '—' : `${(preview.cvr * 100).toFixed(2)}%`]].map(([label, value]) => <div key={label} className="flex justify-between gap-3 text-xs"><span className="text-gray-500">{label}</span><b>{value}</b></div>)}<p className="text-[11px] text-gray-500">ตัวเลขส่วนนี้เป็นตัวอย่างก่อนบันทึก รายงานจะเปลี่ยนเมื่อบันทึกสำเร็จ</p>{preview.issues.length > 0 && <div className="text-xs text-amber-800 bg-amber-50 rounded-lg p-3 space-y-1">{preview.issues.map(x => <p key={x}>• {x}</p>)}</div>}</div>}
              <div className="glass-card p-5 text-xs text-gray-500 space-y-3"><h2 className="font-semibold text-gray-900">ข้อมูลบันทึกที่ไหน?</h2><p>บันทึกในฐานข้อมูลกลาง แล้วส่งยอดกลับ Google Sheets ตามวันและช่องทางอัตโนมัติ ตรวจสถานะส่งชีตได้ด้านบน</p><p>ข้อมูลเดิมนำเข้าจากชีต ข้อมูลที่แก้ในเว็บมีสิทธิ์เหนือข้อมูลนำเข้า และเก็บประวัติทุกครั้ง</p><p>เขียนทับยอดของรายการเดิม ไม่เพิ่มยอดซ้ำ และไม่บวกซ้ำกับรายงานมาร์เก็ตเพลสเดิม</p>{month !== '2026-10' && <p className="text-amber-800">เดือนนี้ยังไม่ผูกชีตปลายทาง ข้อมูลเก็บในเว็บได้ แต่ต้องให้ผู้ดูแลเพิ่มชีตก่อนส่งอัตโนมัติ</p>}{data.importedAt && <p>นำเข้าชีตเมื่อ {new Date(data.importedAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}</p>}{month === '2026-10' && data.user && <button type="button" disabled={saving || loading} onClick={importSource} className="text-blue-700 underline">นำเข้าชีตต้นทางอีกครั้ง (คงข้อมูลที่แก้บนเว็บ)</button>}</div>
            </aside>
          </div>
        </>}
        {view === 'report' && <DailyAdsPanel reportData={data.report} />}
        {view === 'history' && <div className="glass-card p-5"><h2 className="font-semibold mb-4">ประวัติการแก้ไขล่าสุด</h2><div className="overflow-x-auto"><table className="tbl w-full text-xs whitespace-nowrap"><thead><tr className="text-left border-b">{['เวลา', 'รายการ', 'ประเภท', 'ครั้งที่', 'ผู้บันทึก'].map(x => <th key={x} className="p-2">{x}</th>)}</tr></thead><tbody>{data.history.map((r, i) => <tr key={i} className="border-b border-gray-100"><td className="p-2">{new Date(r.createdAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}</td><td className="p-2">{r.key}</td><td className="p-2">{{ entry: 'ยอดขาย', receipt: 'เงินรับจริง', settings: 'เป้าขาย', import: 'นำเข้าชีต' }[r.kind] ?? r.kind}</td><td className="p-2">{r.revision || '—'}</td><td className="p-2">{r.actor}</td></tr>)}</tbody></table></div>{!data.history.length && <p className="text-sm text-gray-500">ยังไม่มีการแก้ไขในเดือนนี้</p>}</div>}
      </>}
    </div>
  </div>
}
