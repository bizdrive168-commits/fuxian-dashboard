'use client'
import { useState, useEffect } from 'react'
import { formatCurrency, formatNumber } from '@/lib/utils/formatCurrency'
import { useDateRange } from '@/lib/context/DateRangeContext'
import { selectedDateRange } from '@/lib/utils/dateRange'
import { XCircle, Truck } from 'lucide-react'

const CHANNELS = [
  { key: 'shopee', label: 'Shopee', color: '#EE4D2D' },
  { key: 'lazada', label: 'Lazada', color: '#0F146E' },
  { key: 'tiktok', label: 'TikTok', color: '#111827' },
] as const

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function CancellationPanel({ platform = 'all' }: { platform?: string }) {
  const { range, customFrom, customTo } = useDateRange()
  const [data, setData] = useState<Record<string, any> | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/cancellations')
      .then(r => r.json())
      .then(j => { setData(j); setLoading(false) })
      .catch(() => setLoading(false))
  }, [])

  const { from, to } = selectedDateRange(range, customFrom, customTo)
  const fromStr = from.toISOString().slice(0, 10), toStr = to.toISOString().slice(0, 10)

  return (
    <div className="card p-5">
      <div className="flex items-center gap-2 mb-1">
        <span className="kicker">การยกเลิก / คืนเงิน</span>
        <span className="text-xs text-gray-500">เฉพาะเคสในช่วงวันที่ที่เลือก (ตามวันที่สั่งซื้อ)</span>
      </div>
      <p className="text-xs text-gray-500 mb-4">ออเดอร์ที่ถูกยกเลิก/คืนเงิน/ส่งไม่สำเร็จ ในช่วง {fromStr} → {toStr}</p>

      {loading ? (
        <div className="flex items-center justify-center h-24 text-gray-500 text-sm">กำลังโหลด...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {CHANNELS.filter(ch => platform === 'all' || ch.key === platform).map(ch => {
            const d = data?.[ch.key]
            const daily: any[] = d?.daily ?? []
            const inRange = daily.filter(x => x.date >= fromStr && x.date <= toStr)
            const cases = inRange.reduce((s, x) => s + (x.cases ?? 0), 0)
            const refund = inRange.reduce((s, x) => s + (x.refund ?? 0), 0)
            return (
              <div key={ch.key} className="rounded-xl border border-line bg-soft p-4">
                <div className="flex items-center gap-2 mb-3">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: ch.color }} />
                  <span className="text-sm font-bold text-gray-800">{ch.label}</span>
                </div>

                {!d ? (
                  <div className="text-xs text-gray-400 py-6 text-center">กำลังเก็บข้อมูล — เร็ว ๆ นี้</div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2 mb-3">
                      <div>
                        <div className="text-[10px] text-gray-500 mb-0.5">เคสในช่วงนี้</div>
                        <div className="text-2xl font-black text-gray-900 leading-none">{formatNumber(cases)}</div>
                        <div className="text-[10px] text-gray-500 mt-1">ออเดอร์</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-gray-500 mb-0.5">เงินคืนในช่วงนี้</div>
                        <div className="text-2xl font-black leading-none" style={{ color: refund > 0 ? '#ef4444' : '#111827' }}>
                          {formatCurrency(refund)}
                        </div>
                        <div className="text-[10px] text-gray-500 mt-1">บาท</div>
                      </div>
                    </div>

                    {/* เปิดอยู่ตอนนี้ (ต้องจัดการ) — เฉพาะช่องที่มีข้อมูล pending */}
                    {d.hasPending && (
                      <div className="pt-3 border-t border-line flex items-center gap-4 text-xs">
                        <span className="text-gray-500">เปิดอยู่ตอนนี้:</span>
                        <span className="inline-flex items-center gap-1 text-gray-700">
                          <XCircle size={12} className="text-red-500" /> ยกเลิก {formatNumber(d.pendingCancel ?? 0)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-gray-700">
                          <Truck size={12} className="text-orange-500" /> ส่งไม่สำเร็จ {formatNumber(d.pendingFailedDelivery ?? 0)}
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
