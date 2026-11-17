import type { NextRequest } from 'next/server'

export type DateRangeKey =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'last_3_months'
  | 'last_6_months'
  | 'this_month'
  | 'last_month'
  | 'custom'

export interface DateRange {
  from: Date
  to: Date
}

/** Daily rows are calendar-date keys stored at UTC midnight, not event timestamps. */
export function getDateRange(key: DateRangeKey, custom?: DateRange): DateRange {
  const thai = new Date(Date.now() + 7 * 3600_000)
  const today = new Date(Date.UTC(thai.getUTCFullYear(), thai.getUTCMonth(), thai.getUTCDate()))
  const day = (offset: number) => new Date(today.getTime() + offset * 86_400_000)
  const end = (date: Date) => new Date(date.getTime() + 86_400_000 - 1)
  switch (key) {
    case 'today': return { from: today, to: end(today) }
    case 'yesterday': return { from: day(-1), to: end(day(-1)) }
    case 'last_30_days': return { from: day(-29), to: end(today) }
    case 'last_3_months': return { from: day(-89), to: end(today) }
    case 'last_6_months': return { from: day(-179), to: end(today) }
    case 'this_month': return { from: new Date(Date.UTC(thai.getUTCFullYear(), thai.getUTCMonth(), 1)), to: end(today) }
    case 'last_month': return {
      from: new Date(Date.UTC(thai.getUTCFullYear(), thai.getUTCMonth() - 1, 1)),
      to: new Date(Date.UTC(thai.getUTCFullYear(), thai.getUTCMonth(), 1) - 1),
    }
    case 'custom': if (custom) return custom
    default: return { from: day(-6), to: end(today) }
  }
}

export function selectedDateRange(key: DateRangeKey, from?: string, to?: string): DateRange {
  if (key === 'custom' && from && to) {
    const start = new Date(from + 'T00:00:00.000Z')
    const end = new Date(to + 'T23:59:59.999Z')
    if (!Number.isFinite(+start) || !Number.isFinite(+end) || start > end ||
        start.toISOString().slice(0, 10) !== from || end.toISOString().slice(0, 10) !== to) {
      throw new Error('ช่วงวันที่ไม่ถูกต้อง')
    }
    return { from: start, to: end }
  }
  return getDateRange(key)
}

export function periodLabel(period: { from: string; to: string }): string {
  const format = (date: string) => new Date(date.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('th-TH', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  })
  return `${format(period.from)}${period.from === period.to ? '' : ' – ' + format(period.to)} · เวลาไทย`
}

export function parseDateRangeFromRequest(req: NextRequest): DateRange {
  return selectedDateRange(
    (req.nextUrl.searchParams.get('range') as DateRangeKey) ?? 'last_7_days',
    req.nextUrl.searchParams.get('from') ?? undefined,
    req.nextUrl.searchParams.get('to') ?? undefined,
  )
}

export const DATE_RANGE_LABELS: Record<DateRangeKey, string> = {
  today: 'วันนี้',
  yesterday: 'เมื่อวาน',
  last_7_days: '7 วันล่าสุด',
  last_30_days: '30 วันล่าสุด',
  last_3_months: '3 เดือน',
  last_6_months: '6 เดือน',
  this_month: 'เดือนนี้',
  last_month: 'เดือนที่แล้ว',
  custom: 'กำหนดเอง',
}
