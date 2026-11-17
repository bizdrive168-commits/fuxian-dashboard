import { cn } from '@/lib/utils/cn'
import { TrendingUp, TrendingDown } from 'lucide-react'
import { type LucideIcon } from 'lucide-react'

interface KpiCardProps {
  title: string
  value: string
  change?: number
  icon: LucideIcon
  color?: string
  period?: string
  subtitle?: string
}

export function KpiCard({ title, value, change, icon: Icon, color = '#1B3A8C', subtitle, period }: KpiCardProps) {
  const positive = change !== undefined && change >= 0
  return (
    <div className="card p-4 hover:shadow-[0_4px_16px_rgba(27,58,140,0.12)] transition-shadow">
      <div className="flex items-start justify-between mb-3">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: `${color}22` }}>
          <Icon size={20} style={{ color }} />
        </div>
        {change !== undefined && (
          <div className={cn('flex items-center gap-0.5 text-sm font-bold px-2 py-0.5 rounded-full',
            positive ? 'text-green-700 bg-green-100' : 'text-red-700 bg-red-100')}>
            {positive ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
            {Math.abs(change).toFixed(1)}%
          </div>
        )}
      </div>
      <div className="text-3xl font-black text-gray-900 mb-1 tracking-tight leading-none">{value}</div>
      <div className="text-sm font-semibold text-gray-600">{title}</div>
      {period && <div className="text-[11px] text-slate-500 mt-2">{period}</div>}
      {subtitle && <div className="text-xs font-medium text-gray-500 mt-0.5">{subtitle}</div>}
    </div>
  )
}
