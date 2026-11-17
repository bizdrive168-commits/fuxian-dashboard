'use client'
import { useState } from 'react'
import { RefreshCw, Download, CalendarDays } from 'lucide-react'
import { DATE_RANGE_LABELS, type DateRangeKey } from '@/lib/utils/dateRange'

interface PageHeaderProps {
  title: string
  subtitle?: string
  dateRange: DateRangeKey
  customFrom?: string
  customTo?: string
  onDateRangeChange: (v: DateRangeKey, from?: string, to?: string) => void
  onRefresh?: () => void
  onExport?: () => void
  loading?: boolean
  badge?: { label: string; color: string }
}

export function PageHeader({
  title, subtitle, dateRange, customFrom, customTo,
  onDateRangeChange, onRefresh, onExport, loading, badge,
}: PageHeaderProps) {
  const [localFrom, setLocalFrom] = useState(customFrom ?? '')
  const [localTo,   setLocalTo]   = useState(customTo   ?? '')
  const [showPicker, setShowPicker] = useState(dateRange === 'custom')

  function applyCustom(from: string, to: string) {
    if (from && to && from <= to) {
      onDateRangeChange('custom', from, to)
    }
  }

  function handleSelectChange(v: string) {
    if (v === 'custom') {
      setShowPicker(true)
      onDateRangeChange('custom', localFrom || undefined, localTo || undefined)
    } else {
      setShowPicker(false)
      onDateRangeChange(v as DateRangeKey)
    }
  }

  return (
    <div className="border-b border-[#DFE7F3] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold text-gray-900">{title}</h1>
            {badge && (
              <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={{ background: `${badge.color}18`, color: badge.color }}>
                {badge.label}
              </span>
            )}
          </div>
          {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <CalendarDays size={13} className="text-gray-400" />
            <select
              value={dateRange}
              onChange={e => handleSelectChange(e.target.value)}
              className="bg-white border border-[#DFE7F3] text-gray-700 text-xs rounded-lg px-3 py-1.5 focus:outline-none focus:border-[#1B3A8C]"
            >
              {(Object.entries(DATE_RANGE_LABELS) as [DateRangeKey, string][]).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>

          {onExport && (
            <button onClick={onExport} className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#DFE7F3] rounded-lg text-gray-500 text-xs hover:text-[#1B3A8C] hover:border-[#1B3A8C] transition-colors">
              <Download size={13} /> Export
            </button>
          )}
          {onRefresh && (
            <button onClick={onRefresh} disabled={loading} className="flex items-center gap-1.5 px-3 py-1.5 bg-[#1B3A8C]/10 border border-[#1B3A8C]/20 rounded-lg text-[#1B3A8C] text-xs hover:bg-[#1B3A8C]/20 transition-colors disabled:opacity-50">
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              {loading ? 'กำลังโหลด...' : 'รีเฟรช'}
            </button>
          )}
        </div>
      </div>

      {/* Custom date picker row */}
      {showPicker && (
        <div className="px-5 pb-3 flex items-center gap-2 flex-wrap">
          <span className="text-xs text-gray-500">เลือกช่วงวันที่</span>
          <input
            type="date"
            value={localFrom}
            max={localTo || undefined}
            onChange={e => {
              setLocalFrom(e.target.value)
              applyCustom(e.target.value, localTo)
            }}
            className="text-xs border border-[#DFE7F3] rounded-lg px-2.5 py-1.5 text-gray-700 focus:outline-none focus:border-[#1B3A8C] bg-white"
          />
          <span className="text-gray-400 text-xs">ถึง</span>
          <input
            type="date"
            value={localTo}
            min={localFrom || undefined}
            onChange={e => {
              setLocalTo(e.target.value)
              applyCustom(localFrom, e.target.value)
            }}
            className="text-xs border border-[#DFE7F3] rounded-lg px-2.5 py-1.5 text-gray-700 focus:outline-none focus:border-[#1B3A8C] bg-white"
          />
          {localFrom && localTo && (
            <span className="text-xs text-[#1B3A8C] font-medium">
              {new Date(localFrom).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })} –{' '}
              {new Date(localTo).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' })}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
