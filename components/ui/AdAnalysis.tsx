'use client'
// ยอดขายทั้งร้าน vs ยอดขายจากแอด รายช่องทาง
// ยอดขายทั้งร้าน = ยอดหน้าร้านทั้งหมด (Shopee/Lazada/TikTok จากหลังร้าน · Facebook จากระบบออเดอร์)
// ยอดขายจากแอด = ยอดที่ระบบโฆษณาของแต่ละแพลตฟอร์มนับว่าเกิดจากแอด (Shopee Ads / Lazada Sponsored / TikTok GMV Max / Meta purchase value)
import { formatCurrency } from '@/lib/utils/formatCurrency'
import { PeriodNote } from './PeriodNote'

const CHANNELS = [{ key: 'shopee', label: 'Shopee' }, { key: 'lazada', label: 'Lazada' }, { key: 'tiktok', label: 'TikTok' }, { key: 'facebook', label: 'Facebook' }]
interface Daily { platform: string; gmv: number; adSpend: number; orders: number; adsGmv?: number | null }
interface Totals { gmv: number; adsGmv: number; adsKnown: number; days: number; adSpend: number; orders: number }

const sum = (rows: Daily[]): Totals => rows.reduce((s, d) => ({
  gmv: s.gmv + d.gmv, adSpend: s.adSpend + d.adSpend, orders: s.orders + d.orders, days: s.days + 1,
  adsGmv: s.adsGmv + (d.adsGmv ?? 0), adsKnown: s.adsKnown + (d.adsGmv == null ? 0 : 1),
}), { gmv: 0, adsGmv: 0, adsKnown: 0, days: 0, adSpend: 0, orders: 0 })

export function AdAnalysis({ daily, period, loading, platform, facebookDaily = [] }: { daily: Daily[]; period: string; loading: boolean; platform: string; facebookDaily?: Daily[] }) {
  const all = [...daily, ...facebookDaily]
  const shown = CHANNELS.filter(c => platform === 'all' ? true : c.key === platform)
  const rows = shown.map(c => ({ ...c, t: sum(all.filter(d => d.platform === c.key)) }))
  const total = rows.reduce((s, r) => ({ gmv: s.gmv + r.t.gmv, adsGmv: s.adsGmv + r.t.adsGmv, adsKnown: s.adsKnown + r.t.adsKnown, days: s.days + r.t.days, adSpend: s.adSpend + r.t.adSpend, orders: s.orders + r.t.orders }), { gmv: 0, adsGmv: 0, adsKnown: 0, days: 0, adSpend: 0, orders: 0 })
  const cells = (t: Totals, bold = false) => {
    const hasAds = t.adsKnown > 0, partial = hasAds && t.adsKnown < t.days
    return <>
      <td className={`px-2 text-right ${bold ? 'font-semibold' : ''}`}>{formatCurrency(t.gmv)}</td>
      <td className={`px-2 text-right ${bold ? 'font-semibold' : ''}`}>{hasAds ? <>{formatCurrency(t.adsGmv)}{partial && <span className="ml-1 text-amber-700" title={`มีข้อมูลยอดจากแอด ${t.adsKnown} จาก ${t.days} วัน`}>*</span>}</> : <span className="text-gray-400">ยังไม่มีข้อมูล</span>}</td>
      <td className="px-2 text-right">{hasAds && t.gmv > 0 ? `${(t.adsGmv / t.gmv * 100).toFixed(0)}%` : '—'}</td>
      <td className="px-2 text-right">{formatCurrency(t.adSpend)}</td>
      <td className="px-2 text-right">{hasAds && t.adSpend > 0 ? `${(t.adsGmv / t.adSpend).toFixed(2)}x` : '—'}</td>
      <td className="px-2 text-right">{t.adSpend > 0 ? `${(t.gmv / t.adSpend).toFixed(2)}x` : '—'}</td>
      <td className="px-2 text-right">{t.orders.toLocaleString('th-TH')}</td>
    </>
  }
  return <div className="glass-card p-5">
    <h3 className="text-sm font-bold text-gray-800">ยอดขายทั้งร้าน vs ยอดขายจากแอด รายช่องทาง</h3>
    <PeriodNote label={period} detail="ROAS แอด = ยอดขายจากแอด ÷ ค่าโฆษณา · MER = ยอดขายทั้งร้าน ÷ ค่าโฆษณา" />
    {loading ? <p className="text-sm text-gray-500">กำลังโหลด...</p> : <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-xs tabular-nums">
      <thead><tr className="text-gray-500 border-b">{['ช่องทาง', 'ยอดขายทั้งร้าน', 'ยอดขายจากแอด', '% จากแอด', 'ค่าโฆษณา', 'ROAS แอด', 'MER', 'ออเดอร์'].map((h, i) => <th key={h} className={`py-2 px-2 font-medium ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
      <tbody>
        {rows.map(r => <tr key={r.key} className="border-b border-gray-100"><td className="py-2.5 px-2 font-medium">{r.label}</td>{r.t.days ? cells(r.t) : <td colSpan={7} className="px-2 text-gray-400">ยังไม่มีข้อมูลในช่วงนี้</td>}</tr>)}
        {rows.length > 1 && <tr className="bg-gray-50"><td className="py-2.5 px-2 font-semibold">รวมทุกช่อง</td>{cells(total, true)}</tr>}
      </tbody>
    </table></div>}
    <p className="text-xs text-gray-500 mt-3">ยอดขายทั้งร้าน = ยอดหน้าร้านทั้งหมด (Facebook = ยอดออเดอร์เพจจริง) · ยอดขายจากแอด = ยอดที่ระบบโฆษณาของแต่ละแพลตฟอร์มนับว่าเกิดจากแอด (อาจนับซ้อนกับยอดออร์แกนิก ดูเป็นแนวโน้ม · Facebook นับจาก Meta มักสูงกว่ายอดจริง) · * = มีข้อมูลยอดจากแอดไม่ครบทุกวัน</p>
  </div>
}
