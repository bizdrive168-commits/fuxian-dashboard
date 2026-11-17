export function safeDivide(numerator: number, denominator: number, decimals = 2): number {
  if (!denominator || denominator === 0) return 0
  return parseFloat((numerator / denominator).toFixed(decimals))
}

export function calcROAS(gmv: number, adSpend: number) {
  return safeDivide(gmv, adSpend, 2)
}

export function calcCTR(clicks: number, impressions: number) {
  return safeDivide(clicks * 100, impressions, 2)
}

export function calcCostPerOrder(adSpend: number, orders: number) {
  return safeDivide(adSpend, orders, 2)
}

export function calcConversionRate(orders: number, clicks: number) {
  return safeDivide(orders * 100, clicks, 2)
}
