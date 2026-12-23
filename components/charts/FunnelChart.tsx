'use client'
import { formatNumber } from '@/lib/utils/formatCurrency'

interface FunnelStep {
  label: string
  value: number
  color: string
}

export function ConversionFunnel({ steps }: { steps: FunnelStep[] }) {
  const max = steps[0]?.value || 1
  return (
    <div className="space-y-2 py-2">
      {steps.map((step, i) => {
        const pct = (step.value / max) * 100
        const convRate = i > 0 ? ((step.value / steps[i - 1].value) * 100).toFixed(1) : null
        return (
          <div key={i}>
            <div className="flex items-center justify-between mb-1 text-xs">
              <span className="text-gray-400">{step.label}</span>
              <div className="flex items-center gap-2">
                {convRate && <span className="text-gray-600">→ {convRate}%</span>}
                <span className="text-gray-900 font-medium">{formatNumber(step.value)}</span>
              </div>
            </div>
            <div className="h-6 bg-[#EEF2F8] rounded-md overflow-hidden">
              <div
                className="h-full rounded-md flex items-center px-2 transition-all duration-500"
                style={{ width: `${pct}%`, background: step.color, minWidth: '40px' }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}
