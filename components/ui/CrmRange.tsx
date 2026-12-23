'use client'
// เทียบยอดรูปสรุปหลายวัน ("รายงานยอดขาย 1-12/12/69" จากกลุ่ม LINE NCP) กับยอดรายวันที่ CRM นับได้
import { useState } from 'react'
import { Scale } from 'lucide-react'
import { checkRange, dayLabel, lineText, rangeLabel, rangeMatches, rangeSegments, type RangeReport } from '@/lib/crm/range'
import type { AgentDay } from '@/lib/crm/model'
import type { ProductData } from '@/lib/crm/compare'

const baht = (n: number) => Math.round(n).toLocaleString('th-TH')
function Diff({ n }: { n: number }) {
  return n === 0 ? <span className="text-green-700">✓ ตรง</span> : <span className={`font-semibold ${n > 0 ? 'text-red-700' : 'text-amber-800'}`}>{n > 0 ? 'ขาด' : 'เกิน'} {baht(Math.abs(n))}</span>
}

export function RangePanel({ ranges, rows, days, pdata }: { ranges: RangeReport[]; rows: AgentDay[]; days: string[]; pdata: ProductData }) {
  const list = [...ranges].sort((a, b) => a.to === b.to ? (a.from < b.from ? 1 : -1) : a.to < b.to ? 1 : -1)
  const key = (r: RangeReport) => `${r.from}|${r.to}`
  const [pick, setPick] = useState('')
  const r = list.find(x => key(x) === pick) ?? list[0]
  const title = <h2 className="font-semibold flex flex-wrap items-center gap-2"><Scale size={18} className="text-blue-700" aria-hidden />เทียบยอดกับรูปสรุปของทีม{r && <span className="font-normal text-gray-500">· {rangeLabel(r.from, r.to)}</span>}</h2>
  if (!r) return <section className="glass-card p-5 space-y-3">{title}<p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-600">ยังไม่มีข้อมูล · ส่งรูป “รายงานยอดขาย 1-12/12/69” ในกลุ่ม LINE NCP แล้วน้องฟ้าใสจะเทียบให้อัตโนมัติ</p></section>
  const c = checkRange(r, rows, days, pdata), ok = rangeMatches(c), segments = rangeSegments(r, ranges, rows)
  const over = c.off.filter(l => l.diff < 0 && l.days.length)
  return <section className="glass-card p-5 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">{title}
      {list.length > 1 && <select aria-label="เลือกรูปสรุป" value={key(r)} onChange={e => setPick(e.target.value)} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900">{list.map(x => <option key={key(x)} value={key(x)}>{rangeLabel(x.from, x.to)}</option>)}</select>}
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-xl border border-gray-100 bg-white p-4"><div className="text-xs text-gray-500">ยอดในรูปสรุป</div><div className="mt-1 text-2xl font-bold tabular-nums">{baht(c.image)}</div></div>
      <div className="rounded-xl border border-gray-100 bg-white p-4"><div className="text-xs text-gray-500">CRM นับได้จากรายงานรายวัน</div><div className="mt-1 text-2xl font-bold tabular-nums">{baht(c.crm)}</div></div>
      <div className={`rounded-xl border p-4 ${ok ? 'border-green-200 bg-green-50 text-green-900' : 'border-amber-300 bg-amber-50 text-amber-900'}`}><div className="text-xs">ผลเทียบ</div><div className="mt-1 text-2xl font-bold tabular-nums">{ok ? '✅ ตรงกัน' : c.diff ? `${c.diff > 0 ? 'CRM ขาด' : 'CRM เกิน'} ${baht(Math.abs(c.diff))}` : 'รายสินค้าไม่ตรง'}</div></div>
    </div>
    {!ok && <ul className="space-y-1 rounded-lg bg-amber-50 p-3 text-sm leading-relaxed text-amber-900">
      {c.missing.length > 0 && <li>📅 ไม่มีรายงานวันที่ <b>{c.missing.map(dayLabel).join(', ')}</b> ใน CRM ให้ส่งรูปรายงานวันนั้นเข้ากลุ่ม NCP หรือกรอกในแท็บ “บันทึกรายงาน”</li>}
      {segments.filter(s => s.diff).map(s => <li key={s.to}>ช่วง {rangeLabel(s.from, s.to)}: CRM {s.diff > 0 ? 'ขาด' : 'เกิน'} <b>{baht(Math.abs(s.diff))}</b> บาท</li>)}
      {over.map(l => <li key={l.code}>{l.label}: {lineText(l)} · CRM มีขายวันที่ {l.days.map(dayLabel).join(', ')} อาจเป็นออเดอร์ที่ยกเลิกหรือแก้ภายหลัง</li>)}
      {c.teamVsProducts !== 0 && <li>ใน CRM เอง ยอดตารางทีมกับตารางสินค้าต่างกัน {baht(Math.abs(c.teamVsProducts))} บาท ดูหัวข้อ “ตรวจออเดอร์”</li>}
    </ul>}
    <div className="overflow-x-auto"><table className="tbl w-full text-sm whitespace-nowrap tabular-nums">
      <thead><tr>{['สินค้า', 'รูป (ชุด)', 'CRM (ชุด)', 'รูป (บาท)', 'CRM (บาท)', 'CRM เทียบรูป'].map((h, i) => <th key={h} className={i ? 'num' : ''}>{h}</th>)}</tr></thead>
      <tbody>
        {c.lines.map(l => <tr key={l.code}><td title={l.code}>{l.label}</td><td className="num">{l.imgQty ?? '—'}</td><td className="num">{l.crmQty}</td><td className="num">{baht(l.imgTotal)}</td><td className="num">{baht(l.crmTotal)}</td><td className="num"><Diff n={l.diff} /></td></tr>)}
        <tr className="row-total"><td>รวม</td><td className="num">{c.lines.some(l => l.imgQty === null) ? '—' : c.lines.reduce((s, l) => s + l.imgQty!, 0)}</td><td className="num">{c.crmQty}</td><td className="num">{baht(c.image)}</td><td className="num">{baht(c.crm)}</td><td className="num"><Diff n={c.diff} /></td></tr>
      </tbody>
    </table></div>
    <p className="text-[11px] leading-relaxed text-gray-400">ไม่นับของแถมราคา 0 บาท · รูปสรุปใช้ตรวจอย่างเดียว ไม่นำไปบวกในยอดขาย · ถ้าแก้หรือเพิ่มรายงานรายวัน ผลเทียบจะเปลี่ยนตามทันที</p>
  </section>
}
