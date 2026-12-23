'use client'
// นับวันแต่ละสีต่อเดือน (ทั้งทีม) ด้วยเกณฑ์สีเดิม salesTone · เทียบเดือนที่ดูกับเดือนก่อนหน้า
import { useEffect, useMemo, useState } from 'react'
import { byDay, type AgentDay } from '@/lib/crm/model'
import { countToneDays, TONE_STYLE, type ToneDays } from '@/lib/crm/focus'
import { prevMonth } from '@/lib/crm/campaign'

const MONTHS = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
const monthName = (m: string) => { const [y, mm] = m.split('-').map(Number); return `${MONTHS[mm]} ${y + 543}` }
const TONES = [['good', '🟢', 'เขียว'], ['mid', '🟠', 'ส้ม'], ['low', '🔴', 'แดง']] as const

function Line({ name, c, strong }: { name: string; c: ToneDays; strong?: boolean }) {
  return <div className={`rounded-xl border p-3 ${strong ? 'border-blue-300 bg-blue-50/40' : 'border-gray-200 bg-white'}`}>
    <p className="text-sm leading-relaxed"><b>{name}:</b> {TONES.map(([k, icon, label], i) => <span key={k} className="whitespace-nowrap">{i > 0 && ' · '}{icon} {label} <b className="tabular-nums">{c[k]}</b> วัน</span>)} <span className="whitespace-nowrap text-gray-500">(จาก {c.total} วันที่มีข้อมูล)</span></p>
    {c.total > 0 && <div className="mt-2 flex h-2.5 overflow-hidden rounded-full" aria-hidden>{TONES.map(([k]) => c[k] > 0 && <span key={k} style={{ width: `${c[k] / c.total * 100}%`, background: k === 'mid' ? '#F97316' : TONE_STYLE[k].bar }} />)}</div>}
  </div>
}

export function ToneDaysBar({ rows, days, months, month, currentMonth }: { rows: AgentDay[]; days: string[]; months: string[]; month: string; currentMonth: string }) {
  const [m, setM] = useState(month)
  useEffect(() => { setM(month) }, [month])
  const daily = useMemo(() => byDay(rows, days), [rows, days])
  const i = months.indexOf(m), before = prevMonth(m)
  const name = (x: string) => x === currentMonth ? `เดือนนี้ (${monthName(x)})` : x === prevMonth(currentMonth) ? `เดือนที่แล้ว (${monthName(x)})` : monthName(x)
  const btn = 'rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 hover:border-blue-300 disabled:cursor-not-allowed disabled:opacity-40'
  if (i < 0) return null
  return <section className="glass-card p-5 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-semibold">จำนวนวันแต่ละสีต่อเดือน · ทั้งทีม</h2>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn} disabled={i <= 0} onClick={() => setM(months[i - 1])} aria-label="ดูเดือนก่อนหน้า">◀</button>
        <select aria-label="เลือกเดือน" value={m} onChange={e => setM(e.target.value)} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900">{[...months].reverse().map(x => <option key={x} value={x}>{name(x)}</option>)}</select>
        <button type="button" className={btn} disabled={i >= months.length - 1} onClick={() => setM(months[i + 1])} aria-label="ดูเดือนถัดไป">▶</button>
      </div>
    </div>
    <div className="grid gap-3 md:grid-cols-2">
      <Line name={name(m)} c={countToneDays(daily, m)} strong />
      {months.includes(before) ? <Line name={name(before)} c={countToneDays(daily, before)} /> : <div className="rounded-xl border border-dashed border-gray-200 p-3 text-sm text-gray-500">{monthName(before)}: ไม่มีข้อมูลให้เทียบ</div>}
    </div>
    <p className="text-xs leading-relaxed text-gray-500">เกณฑ์สีเดิมจากยอดขายทีมต่อวัน: เขียว = {TONE_STYLE.good.label} · ส้ม = {TONE_STYLE.mid.label} (ในกราฟและตารางเป็นสีเหลือง) · แดง = {TONE_STYLE.low.label} บาท · นับเฉพาะวันที่มีรายงาน ไม่ขึ้นกับตัวกรองวันที่ด้านบน</p>
  </section>
}
