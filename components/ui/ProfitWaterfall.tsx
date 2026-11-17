'use client'
import { formatCurrency, formatPercent } from '@/lib/utils/formatCurrency'
import type { ProfitBreakdown, FeeLabels } from '@/lib/utils/profitCalc'
import { SHOPEE_FEE_LABELS } from '@/lib/utils/profitCalc'

interface Props {
  profit: ProfitBreakdown
  labels?: FeeLabels
}

export function ProfitWaterfall({ profit, labels = SHOPEE_FEE_LABELS }: Props) {
  const { gmv } = profit
  if (!gmv) return <div className="text-gray-600 text-sm text-center py-8">ยังไม่มีข้อมูล</div>

  const rows = [
    { label: 'GMV (ยอดขายรวม)', amount: gmv, pct: 100, color: '#EE4D2D', positive: true },
    // เงินคืน/ตีกลับ — TikTok คืนถึง 14.79% ของยอด ไม่โชว์แถวนี้กำไรจะดูสูงเกินจริง
    ...(profit.refundAmount > 0
      ? [{ label: 'เงินคืน / ตีกลับ', amount: -profit.refundAmount, pct: -(profit.refundAmount / gmv * 100), color: '#dc2626', positive: false }]
      : []),
    { label: 'ต้นทุนสินค้า (COGS)', amount: -profit.cogsAmount, pct: -(profit.cogsAmount / gmv * 100), color: '#ef4444', positive: false },
    { label: labels.commission, amount: -profit.commissionAmount, pct: -(profit.commissionAmount / gmv * 100), color: '#eab308', positive: false },
    { label: labels.service, amount: -profit.serviceAmount, pct: -(profit.serviceAmount / gmv * 100), color: '#14b8a6', positive: false },
    { label: labels.transaction, amount: -profit.transactionAmount, pct: -(profit.transactionAmount / gmv * 100), color: '#a78bfa', positive: false },
    { label: labels.affiliate, amount: -profit.affiliateAmount, pct: -(profit.affiliateAmount / gmv * 100), color: '#f97316', positive: false },
    { label: 'ค่าโฆษณา Ads', amount: -profit.adSpend, pct: -(profit.adSpend / gmv * 100), color: '#3b82f6', positive: false },
  ]

  const isProfit = profit.netProfit >= 0

  return (
    <div className="space-y-1.5">
      {rows.map((row, i) => {
        const barW = Math.abs(row.pct)
        return (
          <div key={i} className="group">
            <div className="flex items-center gap-3">
              <div className="w-44 text-xs text-gray-500 text-right shrink-0 group-hover:text-gray-800 transition-colors">{row.label}</div>
              <div className="flex-1 relative h-7 flex items-center">
                <div
                  className="h-5 rounded-sm transition-all duration-500"
                  style={{ width: `${barW}%`, background: row.color, opacity: row.positive ? 1 : 0.75 }}
                />
              </div>
              <div className={`text-xs font-medium w-28 text-right shrink-0 ${row.positive ? 'text-gray-900' : 'text-gray-700'}`}>
                {row.positive ? '' : '−'}{formatCurrency(Math.abs(row.amount))}
                <span className="text-gray-600 ml-1">({Math.abs(row.pct).toFixed(1)}%)</span>
              </div>
            </div>
          </div>
        )
      })}

      {/* Divider */}
      <div className="flex items-center gap-3 pt-1">
        <div className="w-44 shrink-0" />
        <div className="flex-1 border-t border-dashed border-[#DFE7F3]" />
        <div className="w-28 shrink-0" />
      </div>

      {/* Net Profit */}
      <div className="flex items-center gap-3">
        <div className="w-44 text-xs font-bold text-right shrink-0" style={{ color: isProfit ? '#22c55e' : '#ef4444' }}>
          กำไรสุทธิ
        </div>
        <div className="flex-1 relative h-8 flex items-center">
          <div
            className="h-6 rounded-sm"
            style={{
              width: `${Math.min(Math.abs(profit.netProfitMargin), 100)}%`,
              background: isProfit ? '#22c55e' : '#ef4444',
            }}
          />
        </div>
        <div className="text-sm font-bold w-28 text-right shrink-0" style={{ color: isProfit ? '#22c55e' : '#ef4444' }}>
          {formatCurrency(profit.netProfit)}
          <span className="text-xs ml-1">({profit.netProfitMargin.toFixed(1)}%)</span>
        </div>
      </div>
    </div>
  )
}
