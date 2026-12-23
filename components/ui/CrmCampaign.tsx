'use client'
// ยอดขายตามแคมเปญ: อ่านจากรูป "สรุปยอดขายตามแคมเปญ" ที่ทีมส่งในกลุ่ม LINE NCP · เน้นแคมเปญ "ซื้อซ้ำใน NCP"
import { Megaphone } from 'lucide-react'
import { campaignSummary, type CampaignMonth } from '@/lib/crm/campaign'

const MONTHS_FULL = ['', 'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม']
const monthName = (m: string) => { const [y, mm] = m.split('-').map(Number); return `${MONTHS_FULL[mm]} ${y + 543}` }
const baht = (n: number) => Math.round(n).toLocaleString('th-TH')
const pct = (n: number | null) => n === null ? '—' : (n * 100).toFixed(1) + '%'
const stamp = (t: string) => new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(t))

function Diff({ cur, prev }: { cur: number; prev: number | null }) {
  if (prev === null) return <span className="text-gray-400">—</span>
  const d = cur - prev
  if (!d) return <span className="text-gray-500">เท่าเดิม</span>
  return <span className={d > 0 ? 'text-green-700' : 'text-red-600'}>{d > 0 ? '▲ +' : '▼ −'}{baht(Math.abs(d))}{prev > 0 && <span className="ml-1 text-[11px]">({d > 0 ? '+' : '−'}{Math.abs(d / prev * 100).toFixed(0)}%)</span>}</span>
}

export function CampaignPanel({ campaigns, month, currentMonth }: { campaigns: CampaignMonth[] | null | undefined; month: string; currentMonth: string }) {
  // เดือนที่ดูยังไม่มีรูป → แสดงเดือนล่าสุดก่อนหน้าที่มีข้อมูล และบอกให้ชัด
  const shown = campaigns?.some(m => m.month === month) ? month : campaigns?.filter(m => m.month <= month).at(-1)?.month ?? ''
  const s = campaigns && shown ? campaignSummary(campaigns, shown) : null
  return <section className="glass-card p-5 space-y-4">
    <h2 className="font-semibold flex flex-wrap items-center gap-2"><Megaphone size={18} className="text-blue-700" aria-hidden />ยอดขายตามแคมเปญ {shown && shown !== currentMonth ? `· ${monthName(shown)}` : <>(เดือนนี้){s && <span className="font-normal text-gray-500">· {monthName(shown)}</span>}</>}</h2>
    {!campaigns ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">โหลดยอดแคมเปญไม่สำเร็จ ลองรีเฟรชหน้า</p>
      : !s ? <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-600">ยังไม่มีข้อมูล · ส่งรูป “สรุปยอดขายตามแคมเปญ” ในกลุ่ม LINE NCP แล้วน้องฟ้าใสจะลงให้อัตโนมัติ</p> : <>
      {shown !== month && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">ยังไม่มีรูปยอดแคมเปญของ {monthName(month)} จึงแสดงของ {monthName(shown)} ซึ่งเป็นเดือนล่าสุดที่มี</p>}
      {s.repeat && <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 rounded-xl border-2 border-blue-300 bg-blue-50 p-4">
        <div><div className="text-sm font-semibold text-blue-900">🔁 ซื้อซ้ำใน NCP</div><div className="mt-1 text-2xl font-bold tabular-nums text-blue-900 sm:text-3xl">{baht(s.repeat.total)} <span className="text-sm font-medium">บาท</span></div></div>
        <div className="text-sm text-blue-900"><b className="text-xl tabular-nums">{pct(s.repeat.share)}</b> ของยอดรวม{s.repeat.prev !== null && <div className="text-xs">เทียบ{monthName(s.prevMonth!)}: <Diff cur={s.repeat.total} prev={s.repeat.prev} /></div>}</div>
      </div>}
      <div className="overflow-x-auto"><table className="tbl w-full text-sm whitespace-nowrap tabular-nums">
        <thead><tr>{['แคมเปญ', 'ยอดขาย (บาท)', 'สัดส่วน', ...(s.prevMonth ? [monthName(s.prevMonth), 'เทียบเดือนก่อน'] : [])].map((h, i) => <th key={h} className={i ? 'num' : ''}>{h}</th>)}</tr></thead>
        <tbody>
          {s.rows.map(r => <tr key={r.name}><td className={r.repeat ? 'font-semibold text-blue-900' : ''} title={`ในรูป: ${r.name}`}>{r.label}</td><td className={`num ${r.repeat ? 'font-semibold text-blue-900' : ''}`}>{baht(r.total)}</td><td className="num">{pct(r.share)}</td>{s.prevMonth && <><td className="num text-gray-500">{r.prev ? baht(r.prev) : '–'}</td><td className="num"><Diff cur={r.total} prev={r.prev} /></td></>}</tr>)}
          {s.gone.map(g => <tr key={g.label} className="text-gray-500"><td>{g.label}</td><td className="num">ไม่มีในรูป</td><td className="num">–</td><td className="num">{baht(g.prev)}</td><td className="num">—</td></tr>)}
          <tr className="row-total"><td>รวม (Grand Total)</td><td className="num">{baht(s.total)}</td><td className="num">{s.rowSum === s.total ? '100%' : pct(s.total ? s.rowSum / s.total : null)}</td>{s.prevMonth && <><td className="num">{baht(s.prevTotal!)}</td><td className="num"><Diff cur={s.total} prev={s.prevTotal} /></td></>}</tr>
        </tbody>
      </table></div>
      {s.rowSum !== s.total && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">⚠️ ผลรวมทุกแคมเปญ {baht(s.rowSum)} ไม่ตรงกับ Grand Total ในรูป {baht(s.total)} ควรเช็กรูปต้นทาง</p>}
      <p className="text-[11px] leading-relaxed text-gray-400">ยอดสะสมตั้งแต่ต้นเดือนตามรูปล่าสุดที่ส่งในกลุ่ม NCP{s.updatedAt ? ` · บันทึกเมื่อ ${stamp(s.updatedAt)}` : ''}{s.prevMonth && shown === currentMonth ? ' · เดือนนี้ยังไม่จบ ส่วนเดือนก่อนเป็นยอดตามรูปสุดท้ายของเดือนนั้น' : ''}</p>
    </>}
  </section>
}
