import { format, subDays, startOfMonth, endOfMonth, startOfDay, endOfDay, subMonths } from 'date-fns'

export type DateRangeKey = 'today' | 'yesterday' | 'last_7_days' | 'last_30_days' | 'this_month' | 'last_month' | 'last_3_months' | 'last_6_months' | 'custom'

export function getDateRange(key: DateRangeKey): { from: string; to: string } {
  const now = new Date()
  switch (key) {
    case 'today':
      return { from: format(startOfDay(now), 'yyyy-MM-dd'), to: format(endOfDay(now), 'yyyy-MM-dd') }
    case 'yesterday': {
      const y = subDays(now, 1)
      return { from: format(startOfDay(y), 'yyyy-MM-dd'), to: format(endOfDay(y), 'yyyy-MM-dd') }
    }
    case 'last_7_days':
      return { from: format(subDays(now, 6), 'yyyy-MM-dd'), to: format(now, 'yyyy-MM-dd') }
    case 'last_30_days':
      return { from: format(subDays(now, 29), 'yyyy-MM-dd'), to: format(now, 'yyyy-MM-dd') }
    case 'this_month':
      return { from: format(startOfMonth(now), 'yyyy-MM-dd'), to: format(endOfMonth(now), 'yyyy-MM-dd') }
    case 'last_month': {
      const lm = subMonths(now, 1)
      return { from: format(startOfMonth(lm), 'yyyy-MM-dd'), to: format(endOfMonth(lm), 'yyyy-MM-dd') }
    }
    case 'last_3_months':
      return { from: format(subMonths(now, 3), 'yyyy-MM-dd'), to: format(now, 'yyyy-MM-dd') }
    case 'last_6_months':
      return { from: format(subMonths(now, 6), 'yyyy-MM-dd'), to: format(now, 'yyyy-MM-dd') }
    default:
      return { from: format(subDays(now, 6), 'yyyy-MM-dd'), to: format(now, 'yyyy-MM-dd') }
  }
}

export function formatDisplayDate(dateStr: string): string {
  return format(new Date(dateStr), 'dd MMM yyyy')
}
