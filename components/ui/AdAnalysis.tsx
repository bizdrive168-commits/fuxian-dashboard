'use client'
import { formatCurrency } from '@/lib/utils/formatCurrency'
import { PeriodNote } from './PeriodNote'

const CHANNELS = [{ key: 'shopee', label: 'Shopee' }, { key: 'lazada', label: 'Lazada' }, { key: 'tiktok', label: 'TikTok' }]
interface Daily { platform: string; gmv: number; adSpend: number; orders: number }
export function AdAnalysis({ daily, period, loading, platform }: { daily: Daily[]; period: string; loading: boolean; platform: string }) {
  return <div className="glass-card p-5">
    <h3 className="text-sm font-bold text-gray-800">ยอดขายและค่าโฆษณารายช่องทาง</h3>
    <PeriodNote label={period} detail="MER = ยอดขายทั้งร้าน ÷ ค่าโฆษณา" />
    {loading ? <p className="text-sm text-gray-500">กำลังโหลด...</p> : <div className="overflow-x-auto"><table className="w-full text-xs">
      <thead><tr className="text-left border-b"><th className="py-2">ช่องทาง</th><th>ยอดขาย</th><th>ค่าโฆษณา</th><th>MER</th><th>ออเดอร์</th></tr></thead>
      <tbody>{CHANNELS.filter(c => platform === 'all' || c.key === platform).map(c => {
        const rows = daily.filter(d => d.platform === c.key)
        const totals = rows.reduce((s, d) => ({ gmv: s.gmv + d.gmv, adSpend: s.adSpend + d.adSpend, orders: s.orders + d.orders }), { gmv: 0, adSpend: 0, orders: 0 })
        return <tr key={c.key} className="border-b"><td className="py-3">{c.label}</td>{rows.length ? <><td>{formatCurrency(totals.gmv)}</td><td>{formatCurrency(totals.adSpend)}</td><td>{totals.adSpend > 0 ? `${(totals.gmv / totals.adSpend).toFixed(2)}x` : '—'}</td><td>{totals.orders}</td></> : <td colSpan={4}>ยังไม่มีข้อมูลในช่วงนี้</td>}</tr>
      })}</tbody>
    </table></div>}
    <p className="text-xs text-gray-500 mt-3">ยอดขายเป็นยอดทั้งร้าน ไม่ใช่ยอดที่เกิดจากโฆษณาโดยตรง · กรอบนี้ใช้ข้อมูลรายวันชุดเดียวกับยอดรวมด้านบน</p>
  </div>
}
