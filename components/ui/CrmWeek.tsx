'use client'
// ส่วนเปรียบเทียบ 2 ช่วงเวลา (ทีม รายวัน พนักงาน รายสินค้าตามรหัส) — ใช้ทั้งแท็บ "เทียบ 7 วัน" และหน้า "ภาพรวม"
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowUp, ArrowDown, Info } from 'lucide-react'
import { CENTER, formatTalkTime, type AgentDay } from '@/lib/crm/model'
import { isFocusProduct, salesTone, TONE_STYLE } from '@/lib/crm/focus'
import { addDays, change, periods, summarize, BASE_PRODUCTS, type Period, type ProductData } from '@/lib/crm/compare'

const MONTHS = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
const WD = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.']
const parts = (d: string) => d.split('-').map(Number)
const weekday = (d: string) => { const [y, m, dd] = parts(d); return WD[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()] }
export const dayName = (d: string) => { const [y, m, dd] = parts(d); return `${weekday(d)} ${dd} ${MONTHS[m]} ${String(y + 543).slice(2)}` }
const shortDay = (d: string) => { const [, m, dd] = parts(d); return `${dd} ${MONTHS[m]}` }
const baht = (n: number | null) => n === null ? '—' : Math.round(n).toLocaleString('th-TH')
const num = (n: number | null, digits = 0) => n === null ? '—' : n.toLocaleString('th-TH', { maximumFractionDigits: digits, minimumFractionDigits: digits })
const pct = (n: number | null) => n === null ? '—' : (n * 100).toFixed(1) + '%'
export const periodLabel = (p: Period) => p.from === p.to ? dayName(p.from) : `${dayName(p.from)} – ${dayName(p.to)}`

function Explain({ children }: { children: ReactNode }) {
  return <p className="flex gap-2 text-xs leading-relaxed text-gray-500"><Info size={14} className="mt-0.5 shrink-0 text-blue-400" aria-hidden /> <span>{children}</span></p>
}
export function FocusBadge() { return <span className="ml-1.5 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white align-middle">โปรเน้น</span> }
/** ป้ายบอกเพิ่ม/ลด · rateDiff = แสดงเป็นจุด % แทน % เปลี่ยนแปลง */
function Delta({ cur, prev, rateDiff }: { cur: number | null; prev: number | null; rateDiff?: boolean }) {
  if (cur === null || prev === null) return <span className="text-gray-400">—</span>
  const v = rateDiff ? cur - prev : change(cur, prev)
  if (v === null) return <span className="text-gray-400">{cur > 0 ? 'ใหม่' : '—'}</span>
  if (Math.abs(v) < 0.0005) return <span className="text-gray-500">เท่าเดิม</span>
  const Icon = v > 0 ? ArrowUp : ArrowDown
  return <span className={`inline-flex items-center gap-0.5 font-medium ${v > 0 ? 'text-green-700' : 'text-red-600'}`}><Icon size={12} aria-hidden />{rateDiff ? `${(Math.abs(v) * 100).toFixed(1)} จุด` : `${(Math.abs(v) * 100).toFixed(0)}%`}</span>
}
const th = 'py-2 px-2 font-medium text-right first:text-left'
function Head({ cols }: { cols: (string | false | undefined)[] }) {
  return <thead><tr className="text-xs text-gray-500 border-b">{cols.map((h, i) => h === false || h === undefined ? null : <th key={i} className={th}>{h}</th>)}</tr></thead>
}
function Kpi({ label, value, unit, cur, prev, rateDiff, hasPrev, prevText }: { label: string; value: string; unit?: string; cur: number | null; prev: number | null; rateDiff?: boolean; hasPrev: boolean; prevText: string }) {
  return <div className="glass-card p-4 flex flex-col gap-1">
    <div className="text-xs font-semibold text-gray-500">{label}</div>
    <div className="text-2xl font-bold tabular-nums text-gray-900">{value}{unit && <span className="ml-1 text-sm font-medium text-gray-400">{unit}</span>}</div>
    {hasPrev && <div className="text-xs text-gray-500 flex flex-wrap items-center gap-1"><Delta cur={cur} prev={prev} rateDiff={rateDiff} /> <span>จาก {prevText}</span></div>}
  </div>
}

/** ช่องรวมของตารางสินค้ารายช่วง: ≤14 วัน = รายวัน · ≤62 วัน = รายสัปดาห์ (เริ่มวันจันทร์) · มากกว่านั้น = รายเดือน */
function buckets(p: Period) {
  const n = p.calendar.length
  if (n <= 14) return p.calendar.map(d => ({ key: d, label: `${weekday(d)} ${shortDay(d)}`, from: d, to: d }))
  if (n <= 62) {
    const out: { key: string; label: string; from: string; to: string }[] = []
    let start = p.from
    while (start <= p.to) {
      const [y, m, dd] = parts(start), wd = new Date(Date.UTC(y, m - 1, dd)).getUTCDay()
      const end = [addDays(start, (7 - wd) % 7), p.to].sort()[0]
      out.push({ key: start, label: start === end ? shortDay(start) : `${shortDay(start)}–${shortDay(end)}`, from: start, to: end })
      start = addDays(end, 1)
    }
    return out
  }
  return [...new Set(p.calendar.map(d => d.slice(0, 7)))].map(m => ({ key: m, label: `${MONTHS[+m.slice(5)]} ${String(+m.slice(0, 4) + 543).slice(2)}`, from: `${m}-01`, to: p.calendar.filter(d => d.startsWith(m)).at(-1)! }))
}

export function Comparison({ rows, cur, prev, curName, prevName, title, controls, sameWeekday, note, pdata = BASE_PRODUCTS }: {
  rows: AgentDay[]; pdata?: ProductData; cur: Period; prev: Period; curName: string; prevName: string; title: string; controls?: ReactNode; sameWeekday?: boolean; note?: ReactNode
}) {
  const a = useMemo(() => summarize(rows, cur, pdata), [rows, cur, pdata])
  const b = useMemo(() => summarize(rows, prev, pdata), [rows, prev, pdata])
  const hasPrev = b.days > 0
  const bestDay = [...a.daily].sort((x, y) => y.sales - x.sales)[0]
  const topProduct = a.products[0]
  const topAgent = a.agents.filter(x => x.agent !== CENTER).sort((x, y) => y.sales - x.sales)[0]
  const salesChange = change(a.sales, b.sales), perDayChange = change(a.perDay, b.perDay)
  const unequal = hasPrev && a.days !== b.days

  const metrics: { name: string; what: string; cur: number | null; prev: number | null; fmt: (n: number | null) => string; rateDiff?: boolean }[] = [
    { name: 'ยอดขายรวม', what: 'รวมออเดอร์ที่เข้าทางศูนย์', cur: a.sales, prev: b.sales, fmt: baht },
    { name: 'ออเดอร์', what: 'จำนวนครั้งที่ลูกค้าสั่งซื้อ', cur: a.orders, prev: b.orders, fmt: n => num(n) },
    { name: 'วันที่มีรายงาน', what: 'วันอาทิตย์และวันหยุดไม่มีรายงาน', cur: a.days, prev: b.days, fmt: n => num(n) },
    { name: 'ยอดเฉลี่ยต่อวัน', what: 'ยอดขาย ÷ วันที่มีรายงาน', cur: a.perDay, prev: b.perDay, fmt: baht },
    { name: 'ออเดอร์เฉลี่ยต่อวัน', what: 'ออเดอร์ ÷ วันที่มีรายงาน', cur: a.days ? a.orders / a.days : null, prev: b.days ? b.orders / b.days : null, fmt: n => num(n, 1) },
    { name: 'ยอดเฉลี่ยต่อออเดอร์', what: 'ยอดขาย ÷ ออเดอร์ (ลูกค้า 1 คนจ่ายเท่าไร)', cur: a.aov, prev: b.aov, fmt: baht },
    { name: 'จำนวนชุดสินค้าที่ขาย', what: 'นับจากตารางสินค้า เช่น P3 1 ชุด = 1', cur: a.units, prev: b.units, fmt: n => num(n) },
    { name: 'ราคาเฉลี่ยต่อชุดที่ขาย', what: 'ยอดสินค้า ÷ จำนวนชุด', cur: a.unitPrice, prev: b.unitPrice, fmt: baht },
    { name: 'ชุดต่อออเดอร์', what: 'ลูกค้า 1 คนซื้อกี่ชุด', cur: a.unitsPerOrder, prev: b.unitsPerOrder, fmt: n => num(n, 2) },
    { name: 'โทรออก', what: 'สายที่พนักงานโทรหาลูกค้า', cur: a.calls, prev: b.calls, fmt: n => num(n) },
    { name: 'ลูกค้ารับสาย', what: 'สายที่ได้คุยกับลูกค้าจริง', cur: a.answered, prev: b.answered, fmt: n => num(n) },
    { name: 'อัตรารับสาย', what: 'รับสาย ÷ โทรออก', cur: a.answerRate, prev: b.answerRate, fmt: pct, rateDiff: true },
    { name: 'อัตราปิดการขาย (พนักงาน)', what: 'ออเดอร์ของพนักงาน ÷ สายที่รับ', cur: a.agentConv, prev: b.agentConv, fmt: pct, rateDiff: true },
    { name: 'อัตราปิดการขาย (รวมศูนย์)', what: 'ออเดอร์ทั้งหมด ÷ สายที่รับ', cur: a.conv, prev: b.conv, fmt: pct, rateDiff: true },
    { name: 'ยอดขายต่อ 1 สายที่โทร', what: 'ยอดของพนักงาน ÷ โทรออก', cur: a.salesPerCall, prev: b.salesPerCall, fmt: n => num(n, 1) },
    { name: 'ยอดขายต่อ 1 สายที่รับ', what: 'ยอดของพนักงาน ÷ สายที่รับ', cur: a.salesPerAnswered, prev: b.salesPerAnswered, fmt: n => num(n, 1) },
    { name: 'เวลาคุยเฉลี่ยต่อคนต่อวัน', what: 'Talk time รวม ÷ จำนวนวันทำงานของพนักงาน', cur: a.talkPerAgentDay, prev: b.talkPerAgentDay, fmt: n => n === null ? '—' : formatTalkTime(Math.round(n)) },
    { name: 'ยอดจากศูนย์', what: 'ออเดอร์ที่ไม่ได้มาจากพนักงานคนใด', cur: a.centerSales, prev: b.centerSales, fmt: baht },
    { name: 'สัดส่วนยอดจากศูนย์', what: 'ยอดจากศูนย์ ÷ ยอดขายรวม', cur: a.centerShare, prev: b.centerShare, fmt: pct, rateDiff: true },
  ]

  const prevSameDay = (d: string) => b.daily.find(x => x.date === addDays(d, -7)) ?? null
  const agentNames = [...new Set([...a.agents, ...b.agents].map(x => x.agent))].sort((x, y) => x === CENTER ? 1 : y === CENTER ? -1 : x.localeCompare(y))
  const sales = (list: typeof a.products, c: string) => list.find(p => p.code === c)?.sales ?? 0
  const codes = [...new Set([...a.products, ...b.products].map(p => p.code))].sort((x, y) => sales(a.products, y) - sales(a.products, x) || sales(b.products, y) - sales(b.products, x))
  const info = (code: string) => a.products.find(p => p.code === code) ?? b.products.find(p => p.code === code)!
  const families = [...new Set(codes.map(c => info(c).family))].map(family => {
    const pa = a.products.filter(p => p.family === family), pb = b.products.filter(p => p.family === family)
    return { family, ua: pa.reduce((s, p) => s + p.units, 0), ub: pb.reduce((s, p) => s + p.units, 0), sa: pa.reduce((s, p) => s + p.sales, 0), sb: pb.reduce((s, p) => s + p.sales, 0) }
  }).sort((x, y) => y.sa - x.sa)
  const missingProducts = [...cur.days, ...(hasPrev ? prev.days : [])].filter(d => !pdata.days.has(d))
  const cols = buckets(cur)
  const cell = (p: typeof a.products[number], from: string, to: string) => Object.entries(p.byDate).filter(([d]) => d >= from && d <= to).reduce((s, [, v]) => ({ units: s.units + v.units, sales: s.sales + v.sales }), { units: 0, sales: 0 })
  const anyProductDay = (from: string, to: string) => cur.days.some(d => d >= from && d <= to && pdata.days.has(d))
  const prevText = prevName

  return <div className="space-y-5">
    <section className="glass-card p-5 border-l-4 border-l-blue-600 space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-blue-800">{title}</h2>
          {note && <p className="mt-1 text-xs text-gray-500">{note}</p>}
        </div>
        {controls}
      </div>
      <div className={`grid gap-2 text-sm ${hasPrev ? 'sm:grid-cols-2' : ''}`}>
        <div className="rounded-lg bg-blue-50 px-3 py-2"><span className="text-xs text-blue-700">{curName}</span><div className="font-semibold">{periodLabel(cur)}</div><div className="text-xs text-gray-500">มีรายงาน {a.days} วัน</div></div>
        {hasPrev
          ? <div className="rounded-lg bg-gray-50 px-3 py-2"><span className="text-xs text-gray-500">เทียบกับ {prevName}</span><div className="font-semibold">{periodLabel(prev)}</div><div className="text-xs text-gray-500">มีรายงาน {b.days} วัน</div></div>
          : <p className="text-xs text-gray-500">ไม่มีข้อมูลช่วงก่อนหน้าให้เทียบ (ข้อมูลเริ่ม 3 ก.ย. 2569) ลองเลือกช่วงเวลาแคบลง เช่น ทั้งเดือน หรือ 7 วันล่าสุด จากตัวกรองด้านบน</p>}
      </div>
      <ul className="space-y-1.5 text-sm text-gray-700 leading-relaxed list-disc pl-5">
        <li>ยอดขาย <b className="tabular-nums">{baht(a.sales)}</b> บาท จาก {num(a.orders)} ออเดอร์ใน {a.days} วันที่มีรายงาน เฉลี่ยวันละ <b>{baht(a.perDay)}</b> บาท
          {hasPrev && salesChange !== null && <> · {salesChange >= 0 ? <>มากกว่า{prevName} <b className="text-green-700">{pct(salesChange)}</b></> : <>น้อยกว่า{prevName} <b className="text-red-600">{pct(-salesChange)}</b></>}</>}</li>
        {unequal && perDayChange !== null && <li>จำนวนวันที่มีรายงานไม่เท่ากัน ({a.days} กับ {b.days} วัน) ให้ดูยอดเฉลี่ยต่อวัน: {perDayChange >= 0 ? <b className="text-green-700">เพิ่มขึ้น {pct(perDayChange)}</b> : <b className="text-red-600">ลดลง {pct(-perDayChange)}</b>} ({baht(b.perDay)} → {baht(a.perDay)} บาท/วัน)</li>}
        <li>ลูกค้าจ่ายเฉลี่ย <b>{baht(a.aov)}</b> บาทต่อออเดอร์{hasPrev && <> (ก่อนหน้า {baht(b.aov)})</>} · โทร 100 สาย ลูกค้ารับ {a.answerRate === null ? '—' : Math.round(a.answerRate * 100)} สาย · คุยกับลูกค้า 100 คน ขายได้ {a.conv === null ? '—' : (a.conv * 100).toFixed(1)} คน</li>
        {topAgent && <li>พนักงานที่ทำยอดได้มากที่สุดคือ <b>{topAgent.label}</b> ({baht(topAgent.sales)} บาท · {pct(topAgent.share)} ของยอด) · ยอดจากศูนย์ {baht(a.centerSales)} บาท ({pct(a.centerShare)})</li>}
        {bestDay && <li>วันที่ขายดีที่สุดคือ <b>{dayName(bestDay.date)}</b> ยอด {baht(bestDay.sales)} บาท จาก {bestDay.orders} ออเดอร์</li>}
        {topProduct && <li>สินค้าขายดีที่สุดคือ <b>{topProduct.short}</b> {num(topProduct.units)} ชุด ยอด {baht(topProduct.sales)} บาท ({pct(a.productSales ? topProduct.sales / a.productSales : null)} ของยอดสินค้า)</li>}
      </ul>
    </section>

    <section className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3" aria-label="ตัวเลขหลัก">
      <Kpi label="ยอดขายรวม" value={baht(a.sales)} unit="บาท" cur={a.sales} prev={b.sales} hasPrev={hasPrev} prevText={prevText} />
      <Kpi label="ยอดเฉลี่ยต่อวัน" value={baht(a.perDay)} unit="บาท" cur={a.perDay} prev={b.perDay} hasPrev={hasPrev} prevText={prevText} />
      <Kpi label="ออเดอร์" value={num(a.orders)} cur={a.orders} prev={b.orders} hasPrev={hasPrev} prevText={prevText} />
      <Kpi label="ยอดเฉลี่ยต่อออเดอร์" value={baht(a.aov)} unit="บาท" cur={a.aov} prev={b.aov} hasPrev={hasPrev} prevText={prevText} />
      <Kpi label="อัตรารับสาย" value={pct(a.answerRate)} cur={a.answerRate} prev={b.answerRate} rateDiff hasPrev={hasPrev} prevText={prevText} />
      <Kpi label="อัตราปิดการขาย" value={pct(a.conv)} cur={a.conv} prev={b.conv} rateDiff hasPrev={hasPrev} prevText={prevText} />
    </section>

    <section className="glass-card p-5 space-y-3">
      <h2 className="font-semibold">ตัวเลขทั้งหมด{hasPrev ? ' เทียบ 2 ช่วง' : ''}</h2>
      <Explain>{hasPrev ? 'ลูกศรเขียว = เพิ่มขึ้น · แดง = ลดลง · อัตรา (%) แสดงเป็น “จุด” เช่น 30% → 32% = เพิ่ม 2 จุด · ' : ''}คอลัมน์ขวาบอกว่าแต่ละตัวคำนวณจากอะไร</Explain>
      <div className="overflow-x-auto"><table className="tbl w-full text-sm whitespace-nowrap tabular-nums">
        <Head cols={['ตัวชี้วัด', hasPrev && prevName, curName, hasPrev && 'เปลี่ยนแปลง', 'คำนวณจาก']} />
        <tbody>{metrics.map(m => <tr key={m.name} className="border-b border-gray-100">
          <td className="py-2.5 px-2 font-medium">{m.name}</td>
          {hasPrev && <td className="px-2 text-right text-gray-500">{m.fmt(m.prev)}</td>}
          <td className="px-2 text-right font-semibold">{m.fmt(m.cur)}</td>
          {hasPrev && <td className="px-2 text-right"><Delta cur={m.cur} prev={m.prev} rateDiff={m.rateDiff} /></td>}
          <td className="px-2 text-right text-xs text-gray-400 whitespace-normal min-w-[180px]">{m.what}</td>
        </tr>)}</tbody>
      </table></div>
    </section>

    {cur.calendar.length <= 31 && <section className="glass-card p-5 space-y-3">
      <h2 className="font-semibold">รายวัน</h2>
      <p className="flex flex-wrap gap-4 text-xs text-gray-600">สียอดขายรายวัน:{(['good', 'mid', 'low'] as const).map(t => <span key={t} className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: TONE_STYLE[t].bar }} />{TONE_STYLE[t].label}</span>)}</p>
      {sameWeekday && <Explain>คอลัมน์ขวาสุดเทียบยอดกับวันเดียวกันของสัปดาห์ก่อน (เช่น จันทร์กับจันทร์)</Explain>}
      <div className="overflow-x-auto"><table className="tbl w-full text-sm whitespace-nowrap tabular-nums">
        <Head cols={['วันที่', 'โทรออก', 'รับสาย', 'รับสาย %', 'ออเดอร์', 'ปิดการขาย %', 'ยอดขาย', 'เฉลี่ย/ออเดอร์', 'ชุดที่ขาย', 'จากศูนย์', sameWeekday && 'สัปดาห์ก่อน', sameWeekday && 'เทียบ']} />
        <tbody>
          {cur.calendar.map(d => {
            const r = a.daily.find(x => x.date === d), p = prevSameDay(d)
            const units = a.products.reduce((s, x) => s + (x.byDate[d]?.units ?? 0), 0)
            if (!r) return <tr key={d} className="border-b border-gray-100 text-gray-400"><td className="py-2 px-2">{dayName(d)}</td><td colSpan={9} className="px-2 text-center text-xs">ไม่มีรายงาน{weekday(d) === 'อา.' ? ' (วันอาทิตย์)' : ''}</td>{sameWeekday && <><td className="px-2 text-right">{p ? baht(p.sales) : '—'}</td><td /></>}</tr>
            return <tr key={d} className="border-b border-gray-100">
              <td className="py-2.5 px-2 font-medium">{dayName(d)}</td>
              <td className="px-2 text-right">{num(r.calls)}</td><td className="px-2 text-right">{num(r.answered)}</td><td className="px-2 text-right">{pct(r.answerRate)}</td>
              <td className="px-2 text-right">{num(r.orders)}</td><td className="px-2 text-right">{pct(r.conv)}</td>
              <td className="px-2 text-right font-semibold"><span className={`inline-block min-w-[72px] rounded-md px-2 py-0.5 ${TONE_STYLE[salesTone(r.sales)].cell}`}>{baht(r.sales)}</span></td><td className="px-2 text-right">{baht(r.aov)}</td>
              <td className="px-2 text-right">{pdata.days.has(d) ? num(units) : '—'}</td><td className="px-2 text-right">{r.centerSales ? baht(r.centerSales) : '–'}</td>
              {sameWeekday && <><td className="px-2 text-right text-gray-500">{p ? baht(p.sales) : '—'}</td>
                <td className="px-2 text-right">{p ? <Delta cur={r.sales} prev={p.sales} /> : <span className="text-gray-400">—</span>}</td></>}
            </tr>
          })}
          {([[`รวม${curName}`, a], ...(hasPrev ? [[`รวม${prevName}`, b]] : [])] as [string, typeof a][]).map(([name, s]) => <tr key={name} className="row-total">
            <td className="py-2.5 px-2">{name}</td>
            <td className="px-2 text-right">{num(s.calls)}</td><td className="px-2 text-right">{num(s.answered)}</td><td className="px-2 text-right">{pct(s.answerRate)}</td>
            <td className="px-2 text-right">{num(s.orders)}</td><td className="px-2 text-right">{pct(s.conv)}</td>
            <td className="px-2 text-right">{baht(s.sales)}</td><td className="px-2 text-right">{baht(s.aov)}</td>
            <td className="px-2 text-right">{num(s.units)}</td><td className="px-2 text-right">{baht(s.centerSales)}</td>{sameWeekday && <td colSpan={2} />}
          </tr>)}
        </tbody>
      </table></div>
    </section>}

    <section className="glass-card p-5 space-y-3">
      <h2 className="font-semibold">พนักงานขาย{hasPrev ? ' เทียบ 2 ช่วง' : ''}</h2>
      <Explain>ปิดการขาย % ของพนักงาน = ออเดอร์ของคนนั้น ÷ สายที่ลูกค้ารับ · “ศูนย์” ไม่มีข้อมูลการโทร{hasPrev ? ' · ตัวเลขในวงเล็บ = ' + prevName : ''}</Explain>
      <div className="overflow-x-auto"><table className="tbl w-full text-sm whitespace-nowrap tabular-nums">
        <Head cols={['พนักงาน', 'วันทำงาน', 'โทรออก', 'รับสาย %', hasPrev ? 'ออเดอร์ (ก่อน → ล่าสุด)' : 'ออเดอร์', 'ปิดการขาย %', 'เฉลี่ย/ออเดอร์', 'สัดส่วนยอด', hasPrev && 'ยอดก่อนหน้า', 'ยอดขาย', hasPrev && 'เทียบ']} />
        <tbody>{agentNames.map(n => {
          const x = a.agents.find(v => v.agent === n), y = hasPrev ? b.agents.find(v => v.agent === n) : undefined
          const paren = (v: ReactNode) => hasPrev ? <span className="text-gray-400"> ({v})</span> : null
          return <tr key={n} className="border-b border-gray-100">
            <td className="py-2.5 px-2 font-medium">{(x ?? y)!.label}</td>
            <td className="px-2 text-right">{x?.workDays ?? 0}{paren(y?.workDays ?? 0)}</td>
            <td className="px-2 text-right">{n === CENTER ? '–' : <>{num(x?.calls ?? 0)}{paren(num(y?.calls ?? 0))}</>}</td>
            <td className="px-2 text-right">{n === CENTER ? '–' : <>{pct(x?.answerRate ?? null)} {hasPrev && <Delta cur={x?.answerRate ?? null} prev={y?.answerRate ?? null} rateDiff />}</>}</td>
            <td className="px-2 text-right">{hasPrev ? <>{y?.orders ?? 0} → <b>{x?.orders ?? 0}</b></> : <b>{x?.orders ?? 0}</b>}</td>
            <td className="px-2 text-right">{n === CENTER ? '–' : <>{pct(x?.conv ?? null)} {hasPrev && <Delta cur={x?.conv ?? null} prev={y?.conv ?? null} rateDiff />}</>}</td>
            <td className="px-2 text-right">{baht(x?.aov ?? null)}</td>
            <td className="px-2 text-right">{pct(x?.share ?? null)}</td>
            {hasPrev && <td className="px-2 text-right text-gray-500">{baht(y?.sales ?? 0)}</td>}
            <td className="px-2 text-right font-semibold">{baht(x?.sales ?? 0)}</td>
            {hasPrev && <td className="px-2 text-right"><Delta cur={x?.sales ?? 0} prev={y?.sales ?? 0} /></td>}
          </tr>
        })}</tbody>
      </table></div>
    </section>

    <section className="glass-card p-5 space-y-3">
      <h2 className="font-semibold">รายสินค้าตามรหัส{hasPrev ? ' เทียบ 2 ช่วง' : ''}</h2>
      <Explain>“ชุด” คือจำนวนแพ็กที่ขาย เช่น มิลติออยล์ P3 (3 กล่อง) 1 ชุด ราคา 1,090 บาท · จำนวนชุด = ยอดเงิน ÷ ราคาต่อชุด · ยอดเฉลี่ย/ชุด = ยอดเงิน ÷ จำนวนชุด{hasPrev ? ' · ตัวเลขในวงเล็บ = ' + prevName : ''}</Explain>
      <div className="overflow-x-auto"><table className="tbl w-full text-sm whitespace-nowrap tabular-nums">
        <Head cols={['รหัสสินค้า', 'สินค้า', 'ราคา/ชุด', hasPrev ? 'ชุด (ก่อน → ล่าสุด)' : 'ชุด', hasPrev && 'เทียบ', hasPrev && 'ยอดก่อนหน้า', 'ยอดขาย', hasPrev && 'เทียบ', 'สัดส่วนยอด', 'ยอดเฉลี่ย/ชุด', 'วันที่ขายได้']} />
        <tbody>
          {codes.map(c => {
            const x = a.products.find(p => p.code === c), y = hasPrev ? b.products.find(p => p.code === c) : undefined, i = info(c)
            const hot = isFocusProduct(i)
            return <tr key={c} className="border-b border-gray-100">
              <td className="py-2.5 px-2 font-mono text-xs text-gray-500">{c}</td>
              <td className="px-2"><div className="font-medium">{i.short}{hot && <FocusBadge />}</div><div className="text-[11px] text-gray-400">{i.name}</div></td>
              <td className="px-2 text-right">{baht(i.unitPrice)}</td>
              <td className="px-2 text-right">{hasPrev ? <>{y?.units ?? 0} → <b>{x?.units ?? 0}</b></> : <b>{x?.units ?? 0}</b>}</td>
              {hasPrev && <td className="px-2 text-right"><Delta cur={x?.units ?? 0} prev={y?.units ?? 0} /></td>}
              {hasPrev && <td className="px-2 text-right text-gray-500">{baht(y?.sales ?? 0)}</td>}
              <td className="px-2 text-right font-semibold">{baht(x?.sales ?? 0)}</td>
              {hasPrev && <td className="px-2 text-right"><Delta cur={x?.sales ?? 0} prev={y?.sales ?? 0} /></td>}
              <td className="px-2 text-right">{pct(x && a.productSales ? x.sales / a.productSales : null)}</td>
              <td className="px-2 text-right">{baht(x ? x.sales / x.units : null)}</td>
              <td className="px-2 text-right">{x?.daysSold ?? 0}{hasPrev && <span className="text-gray-400"> ({y?.daysSold ?? 0})</span>}</td>
            </tr>
          })}
          <tr className="row-total"><td className="py-2.5 px-2" colSpan={3}>รวมทุกสินค้า</td>
            <td className="px-2 text-right">{hasPrev ? `${num(b.units)} → ${num(a.units)}` : num(a.units)}</td>{hasPrev && <td className="px-2 text-right"><Delta cur={a.units} prev={b.units} /></td>}
            {hasPrev && <td className="px-2 text-right">{baht(b.productSales)}</td>}<td className="px-2 text-right">{baht(a.productSales)}</td>{hasPrev && <td className="px-2 text-right"><Delta cur={a.productSales} prev={b.productSales} /></td>}
            <td className="px-2 text-right">100%</td><td className="px-2 text-right">{baht(a.unitPrice)}</td><td />
          </tr>
        </tbody>
      </table></div>
    </section>

    <section className="glass-card p-5 space-y-3">
      <h2 className="font-semibold">รวมตามกลุ่มสินค้า</h2>
      <div className="overflow-x-auto"><table className="tbl w-full text-sm whitespace-nowrap tabular-nums">
        <Head cols={['กลุ่มสินค้า', hasPrev ? 'ชุด (ก่อน → ล่าสุด)' : 'ชุด', hasPrev && 'ยอดก่อนหน้า', 'ยอดขาย', hasPrev && 'เทียบ', 'สัดส่วนยอด', '']} />
        <tbody>{families.map(f => <tr key={f.family} className="border-b border-gray-100">
          <td className="py-2.5 px-2 font-medium">{f.family}</td><td className="px-2 text-right">{hasPrev ? <>{f.ub} → <b>{f.ua}</b></> : <b>{f.ua}</b>}</td>
          {hasPrev && <td className="px-2 text-right text-gray-500">{baht(f.sb)}</td>}<td className="px-2 text-right font-semibold">{baht(f.sa)}</td>
          {hasPrev && <td className="px-2 text-right"><Delta cur={f.sa} prev={f.sb} /></td>}<td className="px-2 text-right">{pct(a.productSales ? f.sa / a.productSales : null)}</td>
          <td className="px-2 w-1/4 min-w-[120px]"><div className="h-2.5 rounded-full bg-blue-50"><div className="h-2.5 rounded-full bg-blue-600" style={{ width: `${Math.max(1, families[0].sa ? f.sa / families[0].sa * 100 : 0)}%` }} /></div></td>
        </tr>)}</tbody>
      </table></div>
    </section>

    <section className="glass-card p-5 space-y-3">
      <h2 className="font-semibold">สินค้าแต่ละรหัส ขายได้กี่ชุด {cols.length === cur.calendar.length ? 'รายวัน' : cols[0]?.key.length === 7 ? 'รายเดือน' : 'รายสัปดาห์'}</h2>
      <Explain>ตัวเลข = จำนวนชุดที่ขาย · ชี้ที่ตัวเลขเพื่อดูยอดเงิน · ช่องว่าง = ไม่ได้ขาย · “—” = ไม่มีข้อมูลสินค้า</Explain>
      <div className="overflow-x-auto"><table className="tbl w-full text-sm whitespace-nowrap tabular-nums">
        <thead><tr className="text-xs text-gray-500 border-b"><th className={th}>สินค้า</th>{cols.map(c => <th key={c.key} className={th}>{c.label}</th>)}<th className={`${th} col-total`}>รวม</th></tr></thead>
        <tbody>
          {a.products.map(p => <tr key={p.code} className="border-b border-gray-100">
            <td className="py-2 px-2"><div className="font-medium">{p.short}{isFocusProduct(p) && <FocusBadge />}</div><div className="font-mono text-[11px] text-gray-400">{p.code}</div></td>
            {cols.map(c => { const v = cell(p, c.from, c.to); return <td key={c.key} className={`px-2 text-right ${v.units ? 'bg-blue-50 text-blue-900 font-medium' : 'text-gray-300'}`} title={v.units ? `${baht(v.sales)} บาท` : undefined}>{v.units || ''}</td> })}
            <td className="px-2 text-right col-total">{p.units}</td>
          </tr>)}
          <tr className="row-total"><td className="py-2 px-2">รวม (ชุด)</td>{cols.map(c => <td key={c.key} className="px-2 text-right">{anyProductDay(c.from, c.to) ? a.products.reduce((s, p) => s + cell(p, c.from, c.to).units, 0) : '—'}</td>)}<td className="px-2 text-right col-total">{a.units}</td></tr>
          <tr className="row-total"><td className="py-2 px-2">ยอดสินค้า (บาท)</td>{cols.map(c => <td key={c.key} className="px-2 text-right">{anyProductDay(c.from, c.to) ? baht(a.products.reduce((s, p) => s + cell(p, c.from, c.to).sales, 0)) : '—'}</td>)}<td className="px-2 text-right col-total">{baht(a.productSales)}</td></tr>
        </tbody>
      </table></div>
    </section>

    <details className="glass-card p-5 text-xs leading-relaxed text-gray-600">
      <summary className="cursor-pointer font-semibold text-gray-800">ข้อควรรู้ของตัวเลขชุดนี้</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>ข้อมูลรายสินค้ามาจากตารางสินค้าในรูปรายงานรายวัน รายงานที่กรอกบนเว็บอย่างเดียวไม่ได้แยกสินค้า ถ้ามีวันแบบนั้นจะไม่มีตัวเลขชุดสินค้า{missingProducts.length ? ` (ในช่วงนี้: ${missingProducts.map(shortDay).join(', ')})` : ''}</li>
        <li>“ชุดต่อออเดอร์” จะแสดงเฉพาะเมื่อทุกวันในช่วงมีข้อมูลสินค้า</li>
        <li>รูปวันที่ 7 ต.ค. ตารางสินค้า (11,040 บาท) ไม่ตรงกับยอดทีม (8,860 บาท) ถ้าช่วงที่เลือกรวมวันนั้น ยอดสินค้าจะมากกว่ายอดขาย 2,180 บาท</li>
        <li>ยอดขาย ออเดอร์ และการโทร มาจากตารางทีมในรูปรายงาน หรือจากที่กรอกบนเว็บ (ถ้ามี จะแทนที่ของรูป)</li>
      </ul>
    </details>
  </div>
}

export function Week({ rows, days, pdata, endAt, extra }: { rows: AgentDay[]; days: string[]; pdata?: ProductData; endAt?: string; extra?: ReactNode }) {
  const last = days.at(-1) ?? ''
  const [end, setEnd] = useState(endAt || last)
  useEffect(() => { setEnd(endAt || last) }, [endAt, last])
  const { cur, prev } = useMemo(() => periods(end || last, days), [end, last, days])
  return <Comparison rows={rows} pdata={pdata} cur={cur} prev={prev} curName="7 วันล่าสุด" prevName="7 วันก่อนหน้า" title={`เทียบ 7 วัน (ถึง ${dayName(end || last)}) กับ 7 วันก่อนหน้า`} sameWeekday
    note="นับตามวันปฏิทิน 7 วันติดกัน (รวมวันอาทิตย์ที่ไม่มีรายงาน) เพื่อให้เทียบกันได้ยุติธรรม"
    controls={<div className="flex flex-wrap items-end gap-2">{extra}<label className="flex flex-col gap-1 text-xs text-gray-500">ดูถึงวันที่
      <select value={end || last} onChange={e => setEnd(e.target.value)} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900">
        {[...days].reverse().map(d => <option key={d} value={d}>{dayName(d)}{d === last ? ' (ล่าสุด)' : ''}</option>)}
      </select>
    </label></div>} />
}
