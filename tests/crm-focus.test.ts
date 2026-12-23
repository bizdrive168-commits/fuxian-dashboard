import { test } from 'node:test'
import assert from 'node:assert/strict'
import { focusIdOf, focusSummary, salesTone } from '../lib/crm/focus'
import { productData } from '../lib/crm/compare'

test('focusIdOf matches focus promos by name', () => {
  assert.equal(focusIdOf('Fuxian Garlic Plus 10 caps 10 แถม 10'), 'garlic10')
  assert.equal(focusIdOf('Fuxian Garlic Plus 10 caps 5 แถม 5'), 'garlic5')
  assert.equal(focusIdOf('Fuxian Garlic Plus 10 caps 4 แถม 4'), null)
  assert.equal(focusIdOf('Fuxian B-Balance Complex 10 caps 10 แถม 10'), 'mara10')
  assert.equal(focusIdOf('ฟูเซียน มิลติออยล์ โฮลิสติก30 เม็ด P6'), 'multi6')
  assert.equal(focusIdOf('ฟูเซียน มิลติออยล์ โฮลิสติก30 เม็ด P7'), null)
  assert.equal(focusIdOf('ฟูเซียน มิลติออยล์ โฮลิสติก30 เม็ด P3'), null)
  assert.equal(focusIdOf('ฟูเซียน โคคิวเท็น ซิกเนเจอร์ 10X 30 เม็ด P4'), 'coq4')
  assert.equal(focusIdOf('ฟูเซียน โคคิวเท็น ซิกเนเจอร์ 10X 30 เม็ด P6'), 'coq6')
  assert.equal(focusIdOf('ฟูเซียน โคคิวเท็น ซิกเนเจอร์ 10X 30 เม็ด P2'), null)
  assert.equal(focusIdOf('ฟูเซียน มิลติออยล์ 4 +โคคิวเท็น 2'), 'combo42')
  assert.equal(focusIdOf('มัลติออยล์ 4 + Co q 10 4 + กระเทียม 10'), 'combo4410')
})

test('focusSummary counts units and share', () => {
  const d = productData([['2026-12-01', '3305010200042', 4900], ['2026-12-01', '3305010200110', 1090]], ['2026-12-01'])
  const s = focusSummary('2026-12-01', '2026-12-01', d)
  const g = s.list.find(x => x.id === 'garlic10')!
  assert.equal(g.units, 2); assert.equal(g.sales, 4900); assert.equal(s.sold, 1)
  assert.equal(s.productSales, 5990)
})

test('salesTone thresholds', () => {
  assert.equal(salesTone(10000), 'good'); assert.equal(salesTone(9999), 'mid')
  assert.equal(salesTone(8000), 'mid'); assert.equal(salesTone(7999), 'low')
})

test('promoIdOf covers every promo, not only focus ones', async () => {
  const { promoIdOf, PROMOS } = await import('../lib/crm/focus')
  assert.equal(PROMOS.length, 44)
  assert.equal(promoIdOf('ฟูเซียน มิลติออยล์ โฮลิสติก30 เม็ด P3'), 'multi3')
  assert.equal(promoIdOf('ฟูเซียน มิลติออยล์ โฮลิสติก30 เม็ด'), 'multi1')
  assert.equal(promoIdOf('ฟูเซียน โคคิวเท็น ซิกเนเจอร์ 10X 30 เม็ด P5'), 'coq5')
  assert.equal(promoIdOf('Fuxian Garlic Plus 10 caps 4 แถม 4'), 'garlic4')
  assert.equal(promoIdOf('Fuxian B-Balance Complex 10 caps 2 แถม 2'), 'mara2')
})

test('Multi Oil 7 with food-storage gift is its own focus promo from 1 Dec', async () => {
  const { promoIdOf } = await import('../lib/crm/focus')
  assert.equal(promoIdOf('ฟูเซียน มิลติออยล์ โฮลิสติก30 เม็ด P7', '2026-12-02'), 'multi7')
  assert.equal(promoIdOf('มิลติออยล์ P7 + กล่องถนอมอาหาร', '2026-12-02'), 'multi7gift')
  assert.equal(promoIdOf('มิลติออยล์ P7 + กล่องถนอมอาหาร', '2026-11-20'), 'multi7')
  assert.equal(promoIdOf('โคคิวเท็น P6 แถมกล่องถนอมอาหาร', '2026-12-05'), 'coq6gift')
})

test('countToneDays counts each colour for this month and last month, only days with data', async () => {
  const { countToneDays } = await import('../lib/crm/focus')
  const day = (date: string, sales: number, has = true) => ({ date, sales, agents: has ? [1] : [] })
  const days = [day('2026-11-02', 10000), day('2026-11-03', 9999), day('2026-11-04', 7999), day('2026-11-05', 25000), day('2026-11-06', 0, false),
    day('2026-12-01', 8000), day('2026-12-02', 0), day('2026-12-03', 12000)]
  assert.deepEqual(countToneDays(days, '2026-12'), { month: '2026-12', good: 1, mid: 1, low: 1, total: 3 })
  assert.deepEqual(countToneDays(days, '2026-11'), { month: '2026-11', good: 2, mid: 1, low: 1, total: 4 })
  assert.deepEqual(countToneDays(days, '2026-10'), { month: '2026-10', good: 0, mid: 0, low: 0, total: 0 })
})
