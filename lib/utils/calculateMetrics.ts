import { safeDivide } from './safeDivide'

export interface MetricsInput {
  gmv: number
  netSales: number
  adSpend: number
  orders: number
  paidOrders: number
  cancelledOrders: number
  returnedOrders: number
  unitsSold: number
  impressions: number
  clicks: number
}

export interface MetricsOutput extends MetricsInput {
  roas: number
  ctr: number
  costPerOrder: number
  averageOrderValue: number
  conversionRate: number
  unitsPerOrder: number
  refundRate: number
  cancelRate: number
}

export function calculateMetrics(input: MetricsInput): MetricsOutput {
  const roas = safeDivide(input.gmv, input.adSpend)
  const ctr = safeDivide(input.clicks, input.impressions) * 100
  const costPerOrder = safeDivide(input.adSpend, input.orders)
  const averageOrderValue = safeDivide(input.gmv, input.orders)
  const conversionRate = safeDivide(input.orders, input.clicks) * 100
  const unitsPerOrder = safeDivide(input.unitsSold, input.orders)
  const refundRate = safeDivide(input.returnedOrders, input.orders) * 100
  const cancelRate = safeDivide(input.cancelledOrders, input.orders) * 100

  return {
    ...input,
    roas,
    ctr,
    costPerOrder,
    averageOrderValue,
    conversionRate,
    unitsPerOrder,
    refundRate,
    cancelRate,
  }
}
