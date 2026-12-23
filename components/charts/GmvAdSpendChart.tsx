'use client'
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { formatCompact } from '@/lib/utils/formatCurrency'

interface Props {
  data: { date: string; gmv: number; adSpend: number }[]
}

const tooltipStyle = {
  backgroundColor: '#ffffff',
  border: '1px solid #DFE7F3',
  borderRadius: 8,
  color: '#111827',
  fontSize: 12,
}

export function GmvAdSpendChart({ data }: Props) {
  return (
    <ResponsiveContainer width="100%" height={250}>
      <ComposedChart data={data} margin={{ top: 5, right: 10, bottom: 5, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E6EDF7" />
        <XAxis dataKey="date" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => formatCompact(v)} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v: any, name: any) => [`฿${formatCompact(Number(v ?? 0))}`, name === 'gmv' ? 'GMV' : 'Ad Spend'] as [string, string]} />
        <Legend wrapperStyle={{ fontSize: 12, color: '#526071' }} />
        <Bar dataKey="gmv" fill="#EE4D2D" opacity={0.8} radius={[3, 3, 0, 0]} name="GMV" />
        <Line type="monotone" dataKey="adSpend" stroke="#FF7337" strokeWidth={2} dot={false} name="Ad Spend" />
      </ComposedChart>
    </ResponsiveContainer>
  )
}
