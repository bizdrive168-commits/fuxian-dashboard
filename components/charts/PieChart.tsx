'use client'
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from 'recharts'

interface Props {
  data: { name: string; value: number }[]
  colors?: string[]
}

const DEFAULT_COLORS = ['#EE4D2D', '#FF7337', '#3b82f6', '#22c55e', '#a78bfa', '#eab308', '#f97316', '#06b6d4']
const tooltipStyle = { backgroundColor: '#1a1a1a', border: '1px solid #333', borderRadius: 8, color: '#fff', fontSize: 12 }

export function DonutChart({ data, colors = DEFAULT_COLORS }: Props) {
  return (
    <ResponsiveContainer width="100%" height={230}>
      <PieChart>
        <Pie data={data} cx="50%" cy="50%" innerRadius={55} outerRadius={85} paddingAngle={3} dataKey="value">
          {data.map((_, i) => <Cell key={i} fill={colors[i % colors.length]} />)}
        </Pie>
        <Tooltip contentStyle={tooltipStyle} />
        <Legend wrapperStyle={{ fontSize: 12, color: '#666' }} />
      </PieChart>
    </ResponsiveContainer>
  )
}
