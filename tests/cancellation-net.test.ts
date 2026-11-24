import test from 'node:test'
import assert from 'node:assert/strict'
import { calcProfit, calcProfitAcrossPlatforms, DEFAULT_FEE_RATES, TIKTOK_FEE_RATES } from '../lib/utils/profitCalc'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.01, `${a} ≠ ${b}`)

test('profit without actual cancellations keeps the estimated refund rate', () => {
  const p = calcProfit(1000, 100, DEFAULT_FEE_RATES)
  near(p.refundAmount, 1.1)
  near(p.commissionAmount, 128.4) // fees on full GMV, as before
})

test('actual cancellations replace the estimate; Shopee fees and COGS apply to net sales', () => {
  const p = calcProfit(1000, 100, DEFAULT_FEE_RATES, 200)
  near(p.refundAmount, 200)
  near(p.netSales, 800)
  near(p.cogsAmount, 240)
  near(p.commissionAmount, 800 * 0.1284)
  near(p.netProfit, 1000 - 200 - 240 - 800 * 0.2778 - 100)
})

test('TikTok fees stay on gross GMV when actual cancellations are used', () => {
  const p = calcProfit(1000, 0, TIKTOK_FEE_RATES, 100)
  near(p.commissionAmount, 75.4)
  near(p.cogsAmount, 270)
})

test('zero actual cancellations means zero deducted, not the estimate', () => {
  near(calcProfit(1000, 0, TIKTOK_FEE_RATES, 0).refundAmount, 0)
})

test('actual cancellations are clamped to the GMV range and bad values fall back to the estimate', () => {
  near(calcProfit(1000, 0, DEFAULT_FEE_RATES, 5000).refundAmount, 1000)
  near(calcProfit(1000, 0, DEFAULT_FEE_RATES, -50).refundAmount, 0)
  near(calcProfit(1000, 0, DEFAULT_FEE_RATES, NaN).refundAmount, 1.1)
  near(calcProfit(0, 0, DEFAULT_FEE_RATES, 300).netProfit, 0)
})

test('mixed channels: a channel without cancellation data keeps its estimate', () => {
  const p = calcProfitAcrossPlatforms([
    { platform: 'shopee', gmv: 1000, adSpend: 0, refund: 100 },
    { platform: 'shopee', gmv: 1000, adSpend: 0, refund: 0 },
    { platform: 'tiktok', gmv: 1000, adSpend: 0, refund: null },
  ])
  near(p.refundAmount, 100 + 147.9)
  near(p.gmv, 3000)
})
