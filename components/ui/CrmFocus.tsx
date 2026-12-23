'use client'
// รายงานโปรเน้น CRM แบบอ่านง่าย: ตัวเลขสรุป 3 ช่อง → ขายได้แล้ว / ยังไม่ได้ขาย → โปรทั้งหมด (ซ่อนไว้ แถวแดง = โปรเน้น)
import { Target } from 'lucide-react'
import { GIFT_START, PROMO_GROUPS, promoSummary, type PromoStat } from '@/lib/crm/focus'
import type { Period, ProductData } from '@/lib/crm/compare'

const baht = (n: number) => Math.round(n).toLocaleString('th-TH')

export function FocusPanel({ cur, prev, curName, prevName, pdata }: { cur: Period; prev: Period; curName: string; prevName: string; pdata: ProductData }) {
  const a = promoSummary(cur.from, cur.to, pdata), b = promoSummary(prev.from, prev.to, pdata)
  // โปรของแถมยังไม่เริ่มขายในช่วงที่ดู → แยกไว้ ไม่นับเป็น "ยังไม่ได้ขาย"
  const started = (x: PromoStat) => x.group !== 'gift' || cur.to >= GIFT_START
  const live = a.focus.filter(started), upcoming = a.focus.filter(x => !started(x))
  const sold = live.filter(x => x.units > 0).sort((x, y) => y.sales - x.sales), notSold = live.filter(x => x.units === 0)
  const sharePct = a.share === null ? '—' : Math.round(a.share * 100) + '%'
  const prevSharePct = b.coveredDays > 0 && b.share !== null ? Math.round(b.share * 100) + '%' : null

  return <section className="glass-card p-5 space-y-4">
    <h2 className="font-semibold flex items-center gap-2"><Target size={18} className="text-red-600" aria-hidden />รายงานโปรเน้น CRM · {curName}</h2>

    {a.coveredDays === 0 ? <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-500">ช่วงนี้ยังไม่มีข้อมูลรายสินค้า</p> : <>
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Stat label="ขายโปรเน้นได้" value={`${sold.length}/${live.length}`} unit="โปร" />
        <Stat label="ยอดโปรเน้น" value={baht(a.focusSales)} unit="บาท" />
        <Stat label="สัดส่วนของยอดขาย" value={sharePct} unit={prevSharePct ? `${prevName} ${prevSharePct}` : ''} />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-green-200 bg-green-50 p-4">
          <h3 className="text-sm font-semibold text-green-800">✅ ขายได้แล้ว ({sold.length})</h3>
          {sold.length ? <ol className="mt-2 space-y-1.5 text-sm">{sold.map((x, i) => <li key={x.id} className="flex justify-between gap-3">
            <span>{i + 1}. {x.label}</span><span className="shrink-0 tabular-nums"><b>{x.units}</b> ชุด · {baht(x.sales)} ฿</span>
          </li>)}</ol> : <p className="mt-2 text-sm text-gray-500">ยังไม่มี</p>}
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50 p-4">
          <h3 className="text-sm font-semibold text-red-800">❌ ยังไม่ได้ขาย ({notSold.length})</h3>
          {notSold.length ? <ul className="mt-2 space-y-1.5 text-sm">{notSold.map(x => <li key={x.id} className="flex justify-between gap-3"><span>{x.label}</span><span className="shrink-0 tabular-nums text-gray-500">{baht(x.price)} ฿</span></li>)}</ul> : <p className="mt-2 text-sm text-green-800">ขายได้ครบทุกโปร 🎉</p>}
          {upcoming.length > 0 && <p className="mt-3 border-t border-red-200 pt-2 text-xs text-gray-600">⏳ เริ่มขาย 1 ธ.ค.: {upcoming.map(x => x.label).join(' · ')} (🎁 แถมเซ็ตกล่องถนอมอาหาร)</p>}
        </div>
      </div>

      <details className="rounded-xl border border-gray-200 p-3">
        <summary className="cursor-pointer text-sm font-semibold">ดูโปรทั้งหมด {a.list.length} รายการ <span className="font-normal text-gray-500">· <i className="mr-1 inline-block h-2 w-2 rounded-full bg-red-600 align-middle" aria-hidden />จุดแดง = โปรเน้น</span></summary>
        <div className="mt-2 overflow-x-auto"><table className="tbl w-full text-sm whitespace-nowrap tabular-nums">
          <thead><tr className="text-xs text-gray-500 border-b">{['โปร', 'ราคา', 'ขายได้ (ชุด)', 'ยอดขาย (บาท)'].map((h, i) => <th key={h} className={`py-2 px-2 font-medium ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
          <tbody>{PROMO_GROUPS.map(g => [
            <tr key={g.id}><td colSpan={4} className="pt-3 pb-1 px-2 text-xs font-semibold text-gray-700">{g.label}</td></tr>,
            ...a.list.filter(x => x.group === g.id).map(x => <tr key={x.id} className={`border-b border-gray-100 ${x.focus || x.units ? '' : 'text-gray-400'}`}>
              <td className="py-1.5 px-2">{x.focus && <i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-red-600 align-middle" title="โปรเน้น" aria-label="โปรเน้น" />}{x.label}</td>
              <td className="px-2 text-right">{baht(x.price)}</td>
              <td className="px-2 text-right">{x.units || '–'}</td>
              <td className="px-2 text-right">{x.sales ? baht(x.sales) : '–'}</td>
            </tr>),
          ])}</tbody>
        </table></div>
      </details>

      <p className="text-[11px] leading-relaxed text-gray-400">นับจากตารางสินค้าในรูปรายงานรายวัน (มีข้อมูล {a.coveredDays} จาก {cur.days.length} วัน) · ชุด = ยอดเงิน ÷ ราคาโปร · ยอดรวมทั้งทีม ยังไม่แยกรายพนักงาน</p>
    </>}
  </section>
}

function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return <div className="rounded-xl border border-gray-200 bg-white p-3">
    <div className="text-xs text-gray-500">{label}</div>
    <div className="mt-1 text-xl font-bold tabular-nums sm:text-2xl">{value}</div>
    {unit && <div className="text-xs text-gray-500">{unit}</div>}
  </div>
}
