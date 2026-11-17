export function formatCurrency(value: number, currency = 'THB'): string {
  if (value >= 1_000_000) {
    return `฿${(value / 1_000_000).toFixed(2)}M`
  }
  if (value >= 1_000) {
    return `฿${(value / 1_000).toFixed(1)}K`
  }
  return new Intl.NumberFormat('th-TH', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value)
}

export function formatNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`
  return value.toLocaleString()
}

export function formatPercent(value: number): string {
  return `${value.toFixed(2)}%`
}
