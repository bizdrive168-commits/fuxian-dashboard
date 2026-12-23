'use client'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { formatCompact } from '@/lib/utils/formatCurrency'

interface Props {
  data: Record<string, any>[]
  bars: { key: string; label: string; color: string }[]
  layout?: 'vertical' | 'horizontal'
  yFormatter?: (v: number) => string
}

const tooltipStyle = { backgroundColor: '#ffffff', border: '1px solid #DFE7F3', borderRadius: 8, color: '#111827', fontSize: 12 }

export function MultiBarChart({ data, bars, layout = 'horizontal', yFormatter }: Props) {
  if (layout === 'vertical') {
    return (
      <ResponsiveContainer width="100%" height={Math.max(data.length * 30 + 40, 200)}>
        <BarChart data={data} layout="vertical" margin={{ top: 5, right: 20, bottom: 5, left: 80 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E6EDF7" horizontal={false} />
          <XAxis type="number" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={yFormatter ?? (v => formatCompact(v))} />
          <YAxis type="category" dataKey="name" tick={{ fill: '#475569', fontSize: 11 }} axisLine={false} tickLine={false} width={75} />
          <Tooltip contentStyle={tooltipStyle} />
          {bars.map(b => <Bar key={b.key} dataKey={b.key} fill={b.color} radius={[0, 4, 4, 0]} name={b.label} />)}
        </BarChart>
      </ResponsiveContainer>
    )
  }
  return (
    <ResponsiveContainer width="100%" height={250}>
      <BarChart data={data} margin={{ top: 5, right: 10, bottom: 5, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E6EDF7" />
        <XAxis dataKey="name" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={yFormatter ?? (v => formatCompact(v))} />
        <Tooltip contentStyle={tooltipStyle} />
        <Legend wrapperStyle={{ fontSize: 12, color: '#526071' }} />
        {bars.map(b => <Bar key={b.key} dataKey={b.key} fill={b.color} radius={[4, 4, 0, 0]} name={b.label} />)}
      </BarChart>
    </ResponsiveContainer>
  )
}
