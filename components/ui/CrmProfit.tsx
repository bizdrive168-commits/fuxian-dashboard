import { CRM_COGS_PCT, crmLeft } from '@/lib/crm/profit'

const baht = (n: number) => '฿' + Math.round(n).toLocaleString('th-TH')

/** เหลือหลังต้นทุนของช่วงที่เลือก: ยอดขาย − ต้นทุน 75% */
export function CrmProfit({ sales, days, periodLabel }: { sales: number; days: number; periodLabel: string }) {
  const p = crmLeft(sales)
  const tiles = [
    { label: 'ยอดขาย CRM', value: p.sales, hint: `รวมยอดจากศูนย์ · มีรายงาน ${days} วัน`, color: 'text-blue-700', box: 'border-gray-200 bg-slate-50' },
    { label: `− ต้นทุน ${CRM_COGS_PCT}%`, value: p.cogs, hint: `${CRM_COGS_PCT}% ของยอดขาย`, color: 'text-red-600', box: 'border-gray-200 bg-slate-50' },
    { label: '= เหลือ', value: p.left, hint: `${100 - CRM_COGS_PCT}% ของยอดขาย`, color: 'text-green-700', box: 'border-green-500 bg-green-50' },
  ]
  return <section className="glass-card p-5 space-y-3">
    <h2 className="font-semibold">เหลือหลังต้นทุน · {periodLabel}</h2>
    <p className="text-xs text-gray-500">ยอดขาย − ต้นทุน {CRM_COGS_PCT}% · ต้นทุนนี้รวมของแถมและค่าใช้จ่ายทั้งหมดแล้ว ไม่มีรายการหักเพิ่ม · เปลี่ยนตามช่วงเวลาที่เลือกด้านบน</p>
    <div className="grid gap-3 sm:grid-cols-3">{tiles.map(t => <div key={t.label} className={`rounded-xl border p-3 ${t.box}`}>
      <div className="text-xs text-gray-600">{t.label}</div>
      <div className={`mt-0.5 text-2xl font-black tabular-nums ${t.color}`}>{baht(t.value)}</div>
      <div className="mt-1 text-xs text-gray-500">{t.hint}</div>
    </div>)}</div>
  </section>
}
