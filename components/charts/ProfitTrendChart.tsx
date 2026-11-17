'use client'
import { ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { formatCompact } from '@/lib/utils/formatCurrency'

interface Props {
  data: { date: string; gmv: number; netProfit: number; adSpend: number }[]
}

const tooltipStyle = { backgroundColor: '#1a1a1a', border: '1px solid #333', borderRadius: 8, color: '#fff', fontSize: 12 }

export function ProfitTrendChart({ data }: Props) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart data={data} margin={{ top: 5, right: 10, bottom: 5, left: 0 }}>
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
        <CartesianGrid strokeDasharray="3 3" stroke="#1e1e1e" />
        <XAxis dataKey="date" tick={{ fill: '#555', fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fill: '#555', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => formatCompact(v)} />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={(v: any, name: any) => [`฿${formatCompact(Number(v ?? 0))}`, name] as [string, string]}
        />
        <Legend wrapperStyle={{ fontSize: 12, color: '#666' }} />
        <Area type="monotone" dataKey="gmv" fill="url(#gmvGrad)" stroke="#EE4D2D" strokeWidth={2} dot={false} name="GMV" />
        <Area type="monotone" dataKey="netProfit" fill="url(#profitGrad)" stroke="#22c55e" strokeWidth={2} dot={false} name="กำไรสุทธิ" />
        <Line type="monotone" dataKey="adSpend" stroke="#3b82f6" strokeWidth={1.5} dot={false} strokeDasharray="4 3" name="Ad Spend" />
      </ComposedChart>
    </ResponsiveContainer>
  )
}
