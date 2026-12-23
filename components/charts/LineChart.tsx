'use client'
import { LineChart as ReLineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { formatCompact } from '@/lib/utils/formatCurrency'

interface Props {
  data: Record<string, any>[]
  lines: { key: string; label: string; color: string }[]
  yFormatter?: (v: number) => string
}

const tooltipStyle = { backgroundColor: '#ffffff', border: '1px solid #DFE7F3', borderRadius: 8, color: '#111827', fontSize: 12 }

export function MultiLineChart({ data, lines, yFormatter }: Props) {
  return (
    <ResponsiveContainer width="100%" height={230}>
      <ReLineChart data={data} margin={{ top: 5, right: 10, bottom: 5, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E6EDF7" />
        <XAxis dataKey="date" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={yFormatter ?? (v => formatCompact(v))} />
        <Tooltip contentStyle={tooltipStyle} />
        <Legend wrapperStyle={{ fontSize: 12, color: '#526071' }} />
        {lines.map(l => (
          <Line key={l.key} type="monotone" dataKey={l.key} stroke={l.color} strokeWidth={2} dot={false} name={l.label} />
        ))}
      </ReLineChart>
    </ResponsiveContainer>
  )
}
