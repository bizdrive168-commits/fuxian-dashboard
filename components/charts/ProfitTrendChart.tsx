'use client'
import { ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { formatCompact } from '@/lib/utils/formatCurrency'

interface Props {
  data: { date: string; gmv: number; netProfit: number; adSpend: number }[]
}

const tooltipStyle = { backgroundColor: '#ffffff', border: '1px solid #DFE7F3', borderRadius: 8, color: '#111827', fontSize: 12 }

export function ProfitTrendChart({ data }: Props) {
  // % ของ GMV รายวัน — วันที่ไม่มียอดขายหารไม่ได้ ปล่อยว่าง (เส้นขาดช่วง) ดีกว่าโชว์ 0% หลอกตา
  const rows = data.map(d => ({
    ...d,
    profitPct: d.gmv > 0 ? Math.round(d.netProfit / d.gmv * 1000) / 10 : null,
    adPct: d.gmv > 0 ? Math.round(d.adSpend / d.gmv * 1000) / 10 : null,
  }))
  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart data={rows} margin={{ top: 5, right: 0, bottom: 5, left: 0 }}>
        <defs>
          <linearGradient id="gmvGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#EE4D2D" stopOpacity={0.3} />
            <stop offset="95%" stopColor="#EE4D2D" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="profitGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#22c55e" stopOpacity={0.3} />
            <stop offset="95%" stopColor="#22c55e" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#E6EDF7" />
        <XAxis dataKey="date" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis yAxisId="baht" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => formatCompact(v)} />
        <YAxis yAxisId="pct" orientation="right" width={44} tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `${v}%`} />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={(v: any, name: any) => [String(name).includes('%') ? `${Number(v ?? 0).toFixed(1)}%` : `฿${formatCompact(Number(v ?? 0))}`, name] as [string, string]}
        />
        <Legend wrapperStyle={{ fontSize: 12, color: '#526071' }} />
        <Area yAxisId="baht" type="monotone" dataKey="gmv" fill="url(#gmvGrad)" stroke="#EE4D2D" strokeWidth={2} dot={false} name="GMV" />
        <Area yAxisId="baht" type="monotone" dataKey="netProfit" fill="url(#profitGrad)" stroke="#22c55e" strokeWidth={2} dot={false} name="กำไรสุทธิ" />
        <Line yAxisId="baht" type="monotone" dataKey="adSpend" stroke="#3b82f6" strokeWidth={1.5} dot={false} strokeDasharray="4 3" name="Ad Spend" />
        <Line yAxisId="pct" type="monotone" dataKey="profitPct" stroke="#15803d" strokeWidth={1.5} dot={{ r: 2 }} strokeDasharray="2 2" name="กำไร % ของ GMV" />
        <Line yAxisId="pct" type="monotone" dataKey="adPct" stroke="#7c3aed" strokeWidth={1.5} dot={{ r: 2 }} strokeDasharray="2 2" name="ค่าแอด % ของ GMV" />
      </ComposedChart>
    </ResponsiveContainer>
  )
}
