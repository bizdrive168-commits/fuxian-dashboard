'use client'
import { createContext, useContext, useState, type ReactNode } from 'react'
import type { DateRangeKey } from '@/lib/utils/dateRange'

interface DateRangeState {
  range: DateRangeKey
  customFrom: string
  customTo: string
  setRange: (v: DateRangeKey, from?: string, to?: string) => void
  /** Build query string for API calls */
  toParams: () => URLSearchParams
}

const DateRangeContext = createContext<DateRangeState | null>(null)

export function DateRangeProvider({ children }: { children: ReactNode }) {
  const [range, setRangeState] = useState<DateRangeKey>('last_7_days')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo,   setCustomTo]   = useState('')

  function setRange(v: DateRangeKey, from?: string, to?: string) {
    setRangeState(v)
    if (from !== undefined) setCustomFrom(from)
    if (to   !== undefined) setCustomTo(to)
  }

  function toParams() {
    const p = new URLSearchParams({ range })
    if (range === 'custom' && customFrom && customTo) {
      p.set('from', customFrom)
      p.set('to',   customTo)
    }
    return p
  }

  return (
    <DateRangeContext.Provider value={{ range, customFrom, customTo, setRange, toParams }}>
      {children}
    </DateRangeContext.Provider>
  )
}

export function useDateRange() {
  const ctx = useContext(DateRangeContext)
  if (!ctx) throw new Error('useDateRange must be used inside DateRangeProvider')
  return ctx
}
