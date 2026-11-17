import { Lightbulb } from 'lucide-react'

interface Insight {
  type: 'good' | 'warning' | 'info'
  text: string
}

export function InsightBox({ insights }: { insights: Insight[] }) {
  const colors = { good: '#22c55e', warning: '#eab308', info: '#3b82f6' }
  return (
    <div className="glass-card p-4">
      <div className="flex items-center gap-2 mb-3">
        <Lightbulb size={16} className="text-[#EE4D2D]" />
        <span className="text-sm font-semibold text-white">Insights</span>
      </div>
      <div className="space-y-2">
        {insights.map((ins, i) => (
          <div key={i} className="flex items-start gap-2 text-xs text-gray-400">
            <span className="mt-1 w-1.5 h-1.5 rounded-full shrink-0" style={{ background: colors[ins.type] }} />
            <span>{ins.text}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
