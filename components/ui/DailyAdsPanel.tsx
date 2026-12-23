'use client'

import { useEffect, useState } from 'react'
import { RefreshCw, ExternalLink, AlertCircle, CheckCircle2 } from 'lucide-react'
import { summarize, ratio, metricDate, type DailyAdsReport, type Channel } from '@/lib/daily-ads/model'
import { monthDays } from '@/lib/daily-ads/entries'

const money = (n: number | null) => n === null ? '—' : n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const percent = (n: number | null) => n === null ? '—' : `${(n * 100).toFixed(2)}%`
const labels = { overview: 'ภาพรวมและเป้าขาย', daily: 'ยอดรายวัน', crm: 'งาน CRM', cash: 'เงินรับจริง', checks: 'ตรวจข้อมูล', compare: 'เทียบกับระบบเดิม' }
type Tab = keyof typeof labels
type Metric = { date: string; platform: string; gmv: number; adSpend: number }
const thChannel = (channel: Channel) => channel === 'Tiktok' ? 'TikTok' : channel === 'Line' ? 'LINE' : channel

export function DailyAdsPanel({ refreshVersion = 0, reportData }: { refreshVersion?: number; reportData?: DailyAdsReport }) {
  const [report, setReport] = useState<DailyAdsReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const [tab, setTab] = useState<Tab>('overview')
  const [from, setFrom] = useState('2026-12-01')
  const [to, setTo] = useState('2026-12-31')
  const [metrics, setMetrics] = useState<Metric[] | null>(null)
  const [compareError, setCompareError] = useState('')
  useEffect(() => {
    if (reportData) { setReport(reportData); setLoading(false); setError(''); return }
    const controller = new AbortController()
    setLoading(true); setError(''); setReport(null)
    fetch('/api/daily-ads', { cache: 'no-store', signal: controller.signal })
      .then(async r => { const data = await r.json(); if (!r.ok) throw new Error(data.error || 'อ่านชีตไม่สำเร็จ'); return data as DailyAdsReport })
      .then(setReport).catch(e => { if (!controller.signal.aborted) setError(e.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [version, refreshVersion, reportData])
  const month = reportData?.month ?? report?.month ?? '2026-12'
  const lastDay = `${month}-${monthDays(month)}`
  useEffect(() => { setFrom(`${month}-01`); setTo(`${month}-${monthDays(month)}`) }, [month])
  const validRange = from >= `${month}-01` && to <= lastDay && from <= to
  const summary = report && validRange ? summarize(report, from, to) : null
  const compareTo = report?.lastDate && report.lastDate < to ? report.lastDate : to
  useEffect(() => {
    if (tab !== 'compare' || !report || !validRange) return
    if (from > compareTo) { setMetrics([]); setCompareError(''); return }
    const controller = new AbortController()
    setMetrics(null); setCompareError('')
    fetch(`/api/dashboard?range=custom&from=${from}&to=${compareTo}&platform=all`, { signal: controller.signal, cache: 'no-store' })
      .then(async r => { if (!r.ok) throw new Error('อ่านระบบเดิมไม่สำเร็จ'); return r.json() })
      .then(d => setMetrics(d.dailyData.map((m: Metric) => ({ ...m, date: metricDate(m.date, report.month) }))))
      .catch(e => { if (!controller.signal.aborted) setCompareError(e.message) })
    return () => controller.abort()
  }, [tab, report, from, compareTo, validRange])

  return <section id="daily-ads" aria-label="ยอดขายรวม 6 ช่องทางจาก Google Sheets" className="glass-card overflow-hidden border border-blue-200">
    <div className="p-4 sm:p-5 border-b border-gray-100 bg-gradient-to-r from-blue-50 to-white">
      <div className="flex justify-between items-start gap-3 flex-wrap">
        <div><div className="text-xs text-blue-700 font-medium mb-1">DAILY SALES · {reportData ? 'ข้อมูลที่บันทึกในระบบ' : 'GOOGLE SHEETS'}</div><h2 className="font-bold text-lg text-gray-900">ยอดขายรวม 6 ช่องทาง</h2><p className="text-xs text-gray-600 mt-1">Facebook · LINE · TikTok · Shopee · Lazada · CRM — {new Date(`${month}-01T00:00:00+07:00`).toLocaleDateString('th-TH', { month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' })}</p></div>
        {!reportData && <button onClick={() => setVersion(v => v + 1)} disabled={loading} className="flex items-center gap-2 rounded-lg bg-blue-700 text-white px-3 py-2 text-xs disabled:opacity-50"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} />ดึงจากชีตล่าสุด</button>}
      </div>
      <div className="flex gap-3 items-center flex-wrap mt-4 text-xs">
        <label>ตั้งแต่ <input aria-label="รายงาน: ตั้งแต่วันที่" type="date" min={`${month}-01`} max={lastDay} value={from} onChange={e => setFrom(e.target.value)} className="ml-1 border border-gray-200 rounded p-1.5 bg-white" /></label>
        <label>ถึง <input aria-label="รายงาน: ถึงวันที่" type="date" min={`${month}-01`} max={lastDay} value={to} onChange={e => setTo(e.target.value)} className="ml-1 border border-gray-200 rounded p-1.5 bg-white" /></label>
        <span className="text-gray-500">ช่วงวันที่สำหรับรายงานนี้</span>
      </div>
      {report && <p className="text-xs text-gray-500 mt-3">ข้อมูลถึง {report.lastDate ?? 'ยังไม่มีข้อมูล'} {report.source && <a href={report.source} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-700 ml-2">ดูชีตต้นทาง <ExternalLink size={12} /></a>}</p>}
    </div>
    <div role="tablist" aria-label="มุมมองรายงานชีต" className="flex gap-1 p-2 overflow-x-auto border-b border-gray-100">
      {(Object.entries(labels) as [Tab, string][]).map(([key, label]) => <button key={key} role="tab" aria-selected={key === tab} onClick={() => setTab(key)} className={`shrink-0 text-xs px-3 py-2 rounded-lg ${key === tab ? 'bg-blue-100 text-blue-900 font-semibold' : 'text-gray-500 hover:bg-gray-50'}`}>{label}</button>)}
    </div>
    <div className="p-4 sm:p-5 space-y-4" role="tabpanel">
      {loading && <p className="text-sm text-gray-500" role="status">กำลังอ่านข้อมูลทุกช่องทางจาก Google Sheets…</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error} · กดดึงจากชีตล่าสุดเพื่อลองอีกครั้ง</p>}
      {!validRange && <p role="alert" className="text-sm text-red-700">เลือกวันที่ภายในเดือนรายงาน และวันเริ่มต้นต้องไม่เกินวันสิ้นสุด</p>}
      {summary && report && <>
        <p className="text-xs text-gray-500">{summary.daily.length ? `ยอดที่บันทึก ${from} ถึง ${compareTo}` : 'ยังไม่มีข้อมูลในช่วงวันที่เลือก'} · ช่องว่างคือยังไม่กรอก · ตัวเลขอาจยังไม่ครบ ดูแท็บตรวจข้อมูล</p>
        {tab === 'overview' && <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[['ยอดขายที่บันทึก', `฿${money(summary.sales)}`], ['เป้าทั้งเดือน', `฿${money(summary.target)}`], ['ค่า Ads ที่บันทึก', `฿${money(summary.ads)}`], ['ยอดขายรวม / Ads (MER)', summary.mer === null ? '—' : `${summary.mer.toFixed(2)} เท่า`]].map(([label, value]) => <div key={label} className="bg-gray-50 rounded-xl p-3"><div className="text-xs text-gray-500">{label}</div><div className="text-lg sm:text-xl font-bold text-gray-900 mt-1 break-words">{value}</div></div>)}
          </div>
          <div className="overflow-x-auto"><table className="w-full text-xs whitespace-nowrap"><thead><tr className="text-left text-gray-500 border-b">{['ช่องทาง', 'ยอดขาย', 'เป้าทั้งเดือน', '% เป้าเดือน', 'ค่า Ads', 'ยอดขาย/Ads', 'ออเดอร์ที่บันทึก', 'AOV', 'วันต้องตรวจ'].map(x => <th key={x} className="px-3 py-2">{x}</th>)}</tr></thead><tbody>{summary.totals.map(c => <tr key={c.channel} className="border-b border-gray-100"><td className="px-3 py-3 font-semibold">{thChannel(c.channel)}</td><td className="px-3">{c.knownSales ? money(c.sales) : '—'}</td><td className="px-3">{money(c.target)}</td><td className="px-3">{c.knownSales ? percent(ratio(c.sales, c.target)) : '—'}</td><td className="px-3">{c.channel === 'Line' || c.channel === 'CRM' ? 'ไม่มีในชีต' : money(c.ads)}</td><td className="px-3">{c.mer === null ? '—' : c.mer.toFixed(2)}</td><td className="px-3">{c.orders}</td><td className="px-3">{money(c.aov)}</td><td className="px-3 text-amber-700">{c.missing}</td></tr>)}</tbody></table></div>
          {from === `${month}-01` && to >= (report.lastDate ?? '') && report.lastDate && <div className="bg-blue-50 rounded-xl p-3 text-xs text-blue-900 space-y-2"><p>ทำได้ {percent(ratio(summary.sales, summary.target))} ของเป้าเดือน · ขั้นต่ำรายวัน ฿{money(report.dailyMinimum)}</p><p>ยอดที่ยังต้องทำ ฿{money(Math.max(0, summary.target - summary.sales))} · เฉลี่ยต่อวันที่เหลือ ฿{money(ratio(Math.max(0, summary.target - summary.sales), monthDays(month) - Number(report.lastDate.slice(-2))))}</p></div>}
          <p className="text-xs text-gray-500">ยอดขาย/Ads รวมยอด organic จึงไม่ใช่ ROAS เฉพาะโฆษณา · AOV ใช้ออเดอร์ที่บันทึก หากข้อมูลไม่ครบอาจคลาดเคลื่อน · ยังไม่มีต้นทุนครบสำหรับคำนวณกำไรของทั้ง 6 ช่องทาง</p>
        </>}
        {tab === 'daily' && <div className="overflow-x-auto"><table className="w-full text-xs whitespace-nowrap"><thead><tr className="text-left border-b">{['วันที่', ...report.rows.slice(0, 6).map(r => thChannel(r.channel)), 'รวม', `ขั้นต่ำ ${money(report.dailyMinimum)}`, 'ข้อมูล'].map(x => <th className="p-2" key={x}>{x}</th>)}</tr></thead><tbody>{summary.daily.map(d => <tr key={d.date} className="border-b border-gray-100"><td className="p-2">{d.date}</td>{report.rows.filter(r => r.date === d.date).map(r => <td className="p-2" key={r.channel}>{money(r.sales)}</td>)}<td className="p-2 font-semibold">{money(d.sales)}</td><td className={`p-2 ${d.sales >= report.dailyMinimum ? 'text-green-700' : 'text-amber-700'}`}>{d.sales >= report.dailyMinimum ? 'ถึงขั้นต่ำ' : 'ยังไม่ถึง'}</td><td className="p-2">{d.complete ? 'ครบ' : 'ต้องตรวจ'}</td></tr>)}</tbody></table></div>}
        {tab === 'crm' && <>
          <p className="text-sm">โทรรวม <b>{summary.crm.calls.toLocaleString()}</b> · รับสาย <b>{summary.crm.answered.toLocaleString()}</b> · อัตรารับสาย <b>{percent(ratio(summary.crm.answered, summary.crm.calls))}</b></p>
          <div className="overflow-x-auto"><table className="w-full text-xs whitespace-nowrap"><thead><tr className="text-left border-b">{['วัน', 'โทรรวม', 'รับสาย', 'ไม่รับสาย', 'ออเดอร์', 'Con% จากรับสาย', 'ยอดขาย', 'AOV'].map(x => <th key={x} className="p-2">{x}</th>)}</tr></thead><tbody>{report.rows.filter(r => r.channel === 'CRM' && r.date >= from && r.date <= compareTo).map(r => <tr key={r.date} className="border-b border-gray-100">{[r.date, r.calls ?? '—', r.answered ?? '—', r.missed ?? '—', r.orders ?? '—', percent(r.cvr), money(r.sales), money(ratio(r.sales, r.orders))].map((x, i) => <td key={i} className="p-2">{x}</td>)}</tr>)}</tbody></table></div>
        </>}
        {tab === 'cash' && <>
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">ข้อมูลเงินรับจริงยังไม่ครบ และหัวสรุปในต้นฉบับระบุเดือนกันยายน ต้องตรวจวันที่กับหลักฐานก่อนปิดบัญชี ยอดขายกับวันที่รับเงินไม่ตรงกัน จึงยังคำนวณหนี้ค้างรับจากส่วนต่างไม่ได้</div>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">{(['goship', 'tiktok', 'shopee', 'lazada'] as const).map((k, i) => <div key={k} className="p-3 rounded-xl bg-gray-50"><div className="text-xs text-gray-500">{['Goship FB + LINE', 'TikTok', 'Shopee', 'Lazada'][i]}</div><div className="font-bold mt-1">{summary.cash[k].days ? `฿${money(summary.cash[k].amount)}` : 'ยังไม่กรอก'}</div><div className="text-xs text-gray-500 mt-1">บันทึก {summary.cash[k].days} วัน</div></div>)}<div className="p-3 rounded-xl bg-gray-50"><div className="text-xs text-gray-500">ยอดโอน FB + LINE ตามวันขาย</div><div className="font-bold mt-1">฿{money(summary.cash.transfer)}</div></div></div>
          <p className="text-xs text-gray-500">ไม่รวมเงินรับ CRM เพราะยังไม่ทราบวิธีชำระและการซ้ำซ้อน · ไม่ใช้ยอด Real sale ของมาร์เก็ตเพลสแทนเงินรับจริง</p>
          <p className="text-xs text-gray-500">ตารางเงินรับใช้วันที่รับเงินจริง {from} ถึง {to} จึงอาจมีรายการหลังวันขายล่าสุด</p>
          <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="text-left border-b">{['วันที่รับ', 'Goship', 'TikTok', 'Shopee', 'Lazada'].map(x => <th className="p-2" key={x}>{x}</th>)}</tr></thead><tbody>{report.receipts.filter(r => r.date >= from && r.date <= to).map(r => <tr key={r.date} className="border-b border-gray-100">{[r.date, money(r.goship), money(r.tiktok), money(r.shopee), money(r.lazada)].map((x, i) => <td key={i} className="p-2">{x}</td>)}</tr>)}</tbody></table></div>
        </>}
        {tab === 'checks' && <>
          <p className="flex items-center gap-2 text-sm"><AlertCircle size={16} className="text-amber-600" />พบ {summary.issues.length} รายการวัน/ช่องทางที่ต้องตรวจ · วันหลัง {report.lastDate} ยังรอข้อมูล</p>
          <p className="text-xs text-gray-500">ระบบคำนวณ CVR TikTok ด้วยผู้เข้าชมวันเดียวกัน และ Con% CRM จากออเดอร์/รับสายเอง ไม่ใช้สูตรที่ผิดในต้นฉบับ · ถ้าไม่มีรายการจริงให้กรอก 0</p>
          <div className="max-h-96 overflow-auto"><table className="w-full text-xs"><thead><tr className="text-left border-b"><th className="p-2">วันที่</th><th className="p-2">ช่องทาง</th><th className="p-2">ต้องแก้</th></tr></thead><tbody>{summary.issues.map(r => <tr key={r.date + r.channel} className="border-b border-gray-100"><td className="p-2 whitespace-nowrap">{r.date}</td><td className="p-2">{thChannel(r.channel)}</td><td className="p-2 text-amber-800">{r.issues.join(' · ')}</td></tr>)}</tbody></table></div>
          {summary.daily.length > 0 && !summary.issues.length && <p className="flex gap-2 text-green-700"><CheckCircle2 size={16} />ข้อมูลหลักครบในช่วงนี้</p>}
        </>}
        {tab === 'compare' && <>
          <p className="text-xs text-gray-600">เทียบเฉพาะวันที่มีในทั้งสองแหล่ง แสดงแยกโดยไม่บวกยอดซ้ำ ยอดขายในชีตเป็น Real sale ส่วนระบบเดิมเป็น GMV นิยามและเวลาตัดยอดอาจต่างกัน</p>
          {compareError && <p role="alert" className="text-red-700 text-sm">{compareError}</p>}
          {!metrics && !compareError && <p className="text-sm text-gray-500">กำลังอ่านข้อมูลระบบเดิม…</p>}
          {metrics && <div className="overflow-x-auto"><table className="w-full text-xs whitespace-nowrap"><thead><tr className="text-left border-b">{['ช่องทาง', 'วันที่เทียบได้', 'ยอดชีตในวันที่ร่วมกัน', 'GMV ระบบเดิม', 'ชีต − ระบบเดิม', 'ค่า Ads ชีต', 'ค่า Ads ระบบเดิม'].map(x => <th key={x} className="p-2">{x}</th>)}</tr></thead><tbody>{(['Shopee', 'Lazada', 'Tiktok'] as const).map(channel => {
            const stored = metrics.filter(m => m.platform === channel.toLowerCase())
            const dates = new Set(stored.map(m => m.date))
            const common = report.rows.filter(r => r.channel === channel && r.date >= from && r.date <= compareTo && r.sales !== null && dates.has(r.date))
            const keys = new Set(common.map(r => r.date))
            const old = stored.filter(m => keys.has(m.date))
            const sheetSales = common.reduce((s, r) => s + (r.sales ?? 0), 0), gmv = old.reduce((s, r) => s + r.gmv, 0)
            return <tr key={channel} className="border-b border-gray-100"><td className="p-2 font-semibold">{thChannel(channel)}</td><td className="p-2">{keys.size} วัน</td>{[sheetSales, gmv, sheetSales - gmv, common.reduce((s, r) => s + (r.ads ?? 0), 0), old.reduce((s, r) => s + r.adSpend, 0)].map((n, i) => <td key={i} className="p-2">{keys.size ? money(n) : 'ไม่มีข้อมูลร่วมกัน'}</td>)}</tr>
          })}</tbody></table></div>}
        </>}
        {!summary.daily.length && <p className="text-sm text-gray-500">ยังไม่มีข้อมูลที่บันทึกในช่วงวันที่เลือก</p>}
      </>}
    </div>
  </section>
}
