import test from 'node:test'
import assert from 'node:assert/strict'
import { check, normalize, productCode, toDay } from '../lib/crm/ingest'
import { mergeRows, baselineRows, PRODUCTS_ROW, CENTER } from '../lib/crm/model'

// รูป 22/9/2569 ตามที่ AI อ่านได้ (ปีพุทธ + ชื่อสินค้าฟอนต์ต่างกัน)
const raw = {
  type: 'daily', date: '2569-09-22',
  agents: [{ name: 'Agent PL 12', calls: 277, answered: 91, notAnswered: 186, talkTime: '0:53:08', orders: 1, total: 1430 },
           { name: 'Agent PL 18', calls: '575', answered: 87, notAnswered: 488, talkTime: '2:13:07', orders: 2, total: '3,480' }],
  center: { orders: 0, total: 0 }, grand: { calls: 852, answered: 178, notAnswered: 674, orders: 3, total: 4910 },
  products: [{ name: 'ฟู่เซี่ยน มิลติออยล์ โฮลิสติก30 เม็ด P4', total: 2860 }, { name: 'ฟูเซียน มิลติออยล์ โฮลิสติก30 เม็ด P6', total: 2050 }, { name: 'ค่าขนส่ง, จัดส่ง (0)', total: 0 }],
  productGrandTotal: 4910,
}

test('ingest: Buddhist year, string numbers and product codes are normalized', () => {
  const r = normalize(raw)
  assert.equal(r.date, '2026-09-22')
  assert.deepEqual(check(r, '2026-11-17'), { blocking: [], warnings: [] })
  const d = toDay(r)
  assert.deepEqual(d.entries.map(e => [e.agent, e.data.sales, e.data.missed, e.data.talkSeconds]), [['PL 12', 1430, 186, 3188], ['PL 18', 3480, 488, 7987]])
  assert.deepEqual(d.products, [{ code: '3305010200127', name: raw.products[0].name, sales: 2860 }, { code: '3305010200134', name: raw.products[1].name, sales: 2050 }])
})

test('ingest: numbers that do not add up are blocked, product mismatch only warns', () => {
  const misread = normalize({ ...raw, agents: [{ ...raw.agents[0], total: 1480 }, raw.agents[1]] })
  assert.match(check(misread, '2026-11-17').blocking.join(), /ยอดพนักงาน \+ ศูนย์/)
  const future = normalize({ ...raw, date: '2026-12-01' })
  assert.match(check(future, '2026-11-17').blocking.join(), /อนาคต/)
  const products = normalize({ ...raw, products: [...raw.products, { name: 'ฟูเซียน มิลติออยล์ โฮลิสติก30 เม็ด P3', total: 2180 }] })
  const c = check(products, '2026-11-17')
  assert.equal(c.blocking.length, 0)
  assert.match(c.warnings.join(), /ไม่ตรงกับยอดทีม/)
  assert.ok(check(normalize({ type: 'summary' }), '2026-11-17').blocking.length)
  assert.deepEqual(check(normalize({ type: 'other' }), '2026-11-17').blocking, ['ไม่ใช่รูปรายงานรายวัน'])
})

test('ingest: center row and unknown products', () => {
  const r = normalize({ ...raw, center: { orders: 1, total: 1090 }, grand: { ...raw.grand, orders: 4, total: 6000 }, products: [{ name: 'สินค้าใหม่ X', total: 6000 }] })
  assert.deepEqual(check(r, '2026-11-17').blocking, [])
  const d = toDay(r)
  assert.deepEqual(d.entries.at(-1), { agent: CENTER, data: { calls: null, answered: null, missed: null, talkSeconds: null, orders: 1, sales: 1090, note: '' } })
  assert.equal(d.products[0].code, null)
  assert.equal(productCode('Fuxian Garlic Plus 10 caps 6 แถม 6', 1490), '3305010200028')
  assert.equal(productCode('ฟูเซียน มิลติออยล์ 4 +โคคิวเท็น 2', 2690), '3305010200219')
})

test('a day reported by the bot replaces the image rows of that whole day', () => {
  const base = baselineRows()
  const saved = [{ date: '2026-10-08', agent: 'PL 31', data: { calls: 1, answered: 1, missed: 0, talkSeconds: 1, orders: 0, sales: 0, note: '' }, revision: 1, updatedAt: 'x', actor: 'น้องฟ้าใส (LINE)' }]
  const merged = mergeRows(base, saved, new Set(['2026-10-08']))
  const day = merged.filter(r => r.date === '2026-10-08')
  assert.deepEqual(day.map(r => [r.agent, r.source]), [['PL 31', 'bot']])
  assert.equal(merged.some(r => r.agent === PRODUCTS_ROW), false)
})
