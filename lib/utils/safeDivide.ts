export function safeDivide(numerator: number, denominator: number, fallback = 0): number {
  if (!denominator || denominator === 0 || isNaN(denominator)) return fallback
  return numerator / denominator
}

export function calcROAS(gmv: number, adSpend: number): number {
  return parseFloat(safeDivide(gmv, adSpend).toFixed(2))
}

export function calcCTR(clicks: number, impressions: number): number {
  return parseFloat(safeDivide(clicks * 100, impressions).toFixed(2))
}

export function calcCostPerOrder(adSpend: number, orders: number): number {
  return parseFloat(safeDivide(adSpend, orders).toFixed(2))
}

export function calcConversionRate(orders: number, clicks: number): number {
  return parseFloat(safeDivide(orders * 100, clicks).toFixed(2))
}
