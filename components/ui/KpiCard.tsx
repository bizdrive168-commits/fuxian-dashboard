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
  // สีเหลืองอ่านบนพื้นขาวไม่ชัด จึงใช้สีเข้มขึ้นเฉพาะตัวเลข (กรอบไอคอนยังใช้สีเดิม)
  const valueColor = color.toUpperCase() === '#F4C20F' ? '#B45309' : color
  return (
    <div className="card kpi-card p-4 transition-shadow hover:shadow-[0_4px_16px_rgba(27,58,140,0.10)]">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="kpi-head">
          <div className="kpi-icon" style={{ background: `${color}1f` }}>
            <Icon size={18} style={{ color }} />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-gray-600 leading-snug">{title}</div>
            {period && <div className="text-[11px] text-slate-500 leading-snug">{period}</div>}
          </div>
        </div>
        {change !== undefined && (
          <div className={cn('flex items-center gap-0.5 text-sm font-bold px-2 py-0.5 rounded-full shrink-0',
            positive ? 'text-green-700 bg-green-100' : 'text-red-700 bg-red-100')}>
            {positive ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
            {Math.abs(change).toFixed(1)}%
          </div>
        )}
      </div>
      <div className="kpi-value tracking-tight" style={{ color: valueColor }}>{value}</div>
      {subtitle && <div className="text-xs font-medium text-gray-500 mt-2 leading-snug">{subtitle}</div>}
    </div>
  )
}
