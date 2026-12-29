import test from 'node:test'
import assert from 'node:assert/strict'
import { ownSummary } from '../lib/own/summary'
import { calcProfit, feeRatesFor } from '../lib/utils/profitCalc'

const line = (date: string, sales: number | null) => ({ date, actual: { line: sales }, orders: { line: 1 }, target: { line: 0 } })

test('รวม Facebook + LINE + CRM ใช้สูตรของแต่ละช่อง และผลรวมรายวันตรงกับยอดรวม', () => {
  const s = ownSummary({
    from: '2026-11-28', to: '2026-11-30', today: '2026-12-29',
    lineRows: [line('2026-11-28', 2000), line('2026-11-29', null)],
    fb: { daily: [{ date: '2026-11-27', sales: 9999, spend: 1 }, { date: '2026-11-28', sales: 10000, spend: 4000 }, { date: '2026-11-30', sales: 0, spend: 500 }], salesDays: ['2026-11-27', '2026-11-28'] },
    crmRows: [{ date: '2026-11-28', sales: 3000 }, { date: '2026-11-28', sales: 1000 }, { date: '2026-12-01', sales: 777 }], marketRows: [],
  })
  assert.equal(s.channels.facebook.left, 3000)       // 10,000 − 2,500 − 500 − 4,000
  assert.equal(s.channels.line.left, 800)            // 2,000 − 500 − 100 − 600
  assert.equal(s.channels.crm.left, 1000)            // 4,000 − 75%
  assert.equal(s.total.sales, 16000); assert.equal(s.total.left, 4800)
  assert.equal(s.total.sales - s.total.cogs - s.total.gift - s.total.ads - s.total.expense, s.total.left)
  // วันที่ยังไม่มียอดจริงของ Facebook ไม่หักค่าแอด
  assert.equal(s.total.ads, 4000); assert.equal(s.channels.facebook.days, 1); assert.equal(s.days.length, 1)
  assert.equal(s.fbMissingBefore, null)
})

test('ไม่มีข้อมูล ≠ 0 และเตือนเมื่อเลือกช่วงก่อนข้อมูลแอดวันแรก', () => {
  const s = ownSummary({ from: '2026-08-01', to: '2026-12-31', today: '2026-12-02', lineRows: [], fb: { daily: [{ date: '2026-10-01', sales: 100, spend: 10 }], salesDays: ['2026-10-01'] }, crmRows: [{ date: '2026-12-03', sales: 500 }], marketRows: [] })
  assert.equal(s.days.length, 1); assert.equal(s.days[0].ch.crm, undefined); assert.equal(s.channels.crm.days, 0)
  assert.equal(s.fbMissingBefore, '2026-10-01')
})

test('มาร์เก็ตเพลสใช้สูตรเดียวกับแท็บของตัวเอง และรวมกับช่องขายเองได้พอดี', () => {
  const s = ownSummary({
    from: '2026-12-01', to: '2026-12-02', today: '2026-12-29', lineRows: [], fb: {}, crmRows: [{ date: '2026-12-01', sales: 4000 }],
    marketRows: [
      { date: '2026-12-01', platform: 'shopee', gmv: 10000, adSpend: 1000, cancelAmount: 500 },
      // ยกเลิกมากกว่ายอดขายของวันนั้น: ยอดรวมต้องยังตรงกับแท็บ Shopee ที่คิดทั้งช่วง
      { date: '2026-12-02', platform: 'shopee', gmv: 100, adSpend: 0, cancelAmount: 300 },
      { date: '2026-12-01', platform: 'tiktok', gmv: 5000, adSpend: 700, cancelAmount: null },
      { date: '2026-12-01', platform: 'facebook', gmv: 99999, adSpend: 0, cancelAmount: null },
      { date: '2026-12-03', platform: 'lazada', gmv: 8000, adSpend: 0, cancelAmount: 0 },
    ],
  })
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`)
  near(s.channels.shopee.left, calcProfit(10100, 1000, feeRatesFor('shopee'), 800).netProfit)
  near(s.channels.tiktok.left, calcProfit(5000, 700, feeRatesFor('tiktok')).netProfit)
  assert.equal(s.channels.lazada.days, 0); assert.equal(s.own.left, 1000)
  near(s.total.left, s.own.left + s.market.left)
  const t = s.total
  near(t.sales - t.refund - t.cogs - t.gift - t.fees - t.ads - t.expense, t.left)
  assert.deepEqual(s.noAds, [{ ch: 'shopee', days: 1 }]); assert.deepEqual(s.estimatedRefund, ['tiktok'])
})
