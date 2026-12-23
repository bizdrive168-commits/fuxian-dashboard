import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { check, normalize, toRange } from '../lib/crm/ingest'
import { productData } from '../lib/crm/compare'
import { checkRange, rangeLabel, rangeMatches, rangeReply, rangeSegments, type RangeReport } from '../lib/crm/range'

// รูป "รายงานยอดขาย 1-12/12/69 (Dedicated)" จากกลุ่ม NCP
const item = (name: string, code: string, qty: number, total: number | string) => ({ name, code, qty, total })
const raw = { type: 'summary', from: '2026-12-01', to: '2569-12-12', grandQty: 83, grandTotal: '107,840', items: [
  item('ฟู่เซียน มิลติออยล์ โฮลิสติก30 เม็ด P3', '3305010200110', 43, '46,870'), item('ฟู่เซียน มิลติออยล์ โฮลิสติก30 เม็ด P4', '3305010200127', 11, 15730),
  item('ฟู่เซียน มิลติออยล์ โฮลิสติก30 เม็ด P6', '3305010200134', 7, 14350), item('ฟู่เซียน มิลติออยล์ โฮลิสติก30 เม็ด P7', '3305010200141', 5, 11850),
  item('ฟู่เซียน มิลติออยล์ 4 +โคคิวเท็น 2', '3305010200219', 4, 10760), item('ฟู่เซียนโคคิวเท็น ซิกเนเจอร์ 10X 30 เม็ด', '3305010200165', 4, 2760),
  item('ฟู่เซียนโคคิวเท็น ซิกเนเจอร์ 10X 30 เม็ด P3', '3305010200189', 1, 1990), item('Fuxian B-Balance Complex 10 caps 6 แถม 6', '3305010200073', 1, 1490),
  item('Fuxian Garlic Plus 10 caps 6 แถม 6', '3305010200028', 1, 1490), item('Fuxian B-Balance Complex 10 caps 2 แถม 2', '3305010200059', 1, 550),
  item('แถม เซ็ตกล่องถนอมอาหาร 3 ชิ้น (3 ขนาด)', '3305120700005', 5, 0)] }
const TODAY = '2026-12-16'
const small = (from: string, to: string, items: [string, number, number][]): RangeReport => ({ from, to, items: items.map(([code, qty, total]) => ({ code, name: code, qty, total })), grandQty: items.reduce((s, i) => s + i[1], 0), grandTotal: items.reduce((s, i) => s + i[2], 0) })
const P3 = '3305010200110', SET = '3305010200219'

test('range: the picture is read as printed and adds up', () => {
  const r = normalize(raw)
  assert.equal(r.from, '2026-12-01'); assert.equal(r.to, '2026-12-12'); assert.equal(r.grandTotal, 107840); assert.equal(r.items.length, 11)
  assert.deepEqual(check(r, TODAY), { blocking: [], warnings: [] })
  assert.equal(toRange(r).items[3].code, '3305010200141')
  // รหัสอ่านผิด → จับคู่จากชื่อ
  assert.equal(toRange(normalize({ ...raw, items: [item('ฟู่เซียน มิลติออยล์ โฮลิสติก30 เม็ด P3', '330501020011', 1, 1090)] })).items[0].code, P3)
})

test('range: a misread picture is never compared', () => {
  const blocking = (x: object) => check(normalize({ ...raw, ...x }), TODAY).blocking.join()
  assert.match(blocking({ from: null }), /ช่วงวันที่/)
  assert.match(blocking({ from: '2026-12-13' }), /ช่วงวันที่/)
  assert.match(blocking({ to: '2026-12-31' }), /อนาคต/)
  assert.match(blocking({ items: [] }), /ไม่พบแถวสินค้า/)
  assert.match(blocking({ grandTotal: 107480 }), /107,840 ไม่ตรงกับ Grand Total 107,480/)
  assert.match(blocking({ items: [{ ...raw.items[0], total: null }] }), /อ่านยอด/)
  assert.match(check(normalize({ ...raw, grandQty: 84 }), TODAY).warnings.join(), /จำนวนชุด/)
})

test('range: finds the missing day, missing and extra products', () => {
  const rows = [{ date: '2026-12-01', sales: 2180 }, { date: '2026-12-03', sales: 2690 }, { date: '2026-12-13', sales: 999 }]
  const data = productData([['2026-12-01', P3, 2180], ['2026-12-03', SET, 2690]], ['2026-12-01', '2026-12-03'])
  const c = checkRange(small('2026-12-01', '2026-12-03', [[P3, 4, 4360], ['3305120700005', 2, 0]]), rows, ['2026-12-01', '2026-12-03'], data)
  assert.equal(c.crm, 4870); assert.equal(c.diff, -510); assert.deepEqual(c.missing, ['2026-12-02'])
  assert.deepEqual(c.off.map(l => [l.code, l.diff, l.imgQty! - l.crmQty]), [[SET, -2690, -1], [P3, 2180, 2]])
  assert.deepEqual(c.off[0].days, ['2026-12-03']); assert.equal(c.teamVsProducts, 0)
  const text = rangeReply(c)
  assert.match(text, /เทียบยอด 1–3 ธ.ค. 69/); assert.match(text, /ต่างกัน 510 บาท \(CRM เกิน\)/); assert.match(text, /วันที่ 2 ธ.ค./); assert.match(text, /มิลติออยล์ P3: CRM ขาด 2 ชุด \(2,180 บาท\)/)
})

test('range: a full match, and Sundays are not missing days', () => {
  const data = productData([['2026-12-05', P3, 1090], ['2026-12-07', P3, 1090]], ['2026-12-05', '2026-12-07'])
  const c = checkRange(small('2026-12-05', '2026-12-07', [[P3, 2, 2180]]), [{ date: '2026-12-05', sales: 1090 }, { date: '2026-12-07', sales: 1090 }], ['2026-12-05', '2026-12-07'], data)
  assert.ok(rangeMatches(c)); assert.deepEqual(c.missing, []); assert.match(rangeReply(c), /✅ ตรงกัน 2,180 บาท/)
})

test('range: reports that start on the same day locate where the difference is', () => {
  const a = small('2026-12-01', '2026-12-05', [[P3, 2, 54270]]), b = small('2026-12-01', '2026-12-12', [[P3, 3, 107840]]), other = small('2026-11-02', '2026-11-30', [[P3, 1, 1]])
  const rows = [{ date: '2026-12-01', sales: 45620 }, { date: '2026-12-08', sales: 56260 }]
  assert.deepEqual(rangeSegments(b, [other, b, a], rows).map(s => [s.from, s.to, s.diff]), [['2026-12-01', '2026-12-05', 8650], ['2026-12-06', '2026-12-12', -2690]])
  assert.deepEqual(rangeSegments(a, [b, a], rows), [])
  assert.equal(rangeLabel('2026-11-30', '2026-12-05'), '30 พ.ย. – 5 ธ.ค. 69')
})

test('range: stored apart from daily sales; a daily report for the same date keeps it', async () => {
  const saved = { ...process.env }
  for (const k of Object.keys(process.env)) if (/DATABASE|POSTGRES/.test(k)) delete process.env[k]
  process.env.TIKTOK_TURSO_DATABASE_URL = `file:${join(mkdtempSync(join(tmpdir(), 'crm-range-')), 't.db')}`
  try {
    const { savedAgentDays, saveRangeReport, saveReportDay } = await import('../lib/crm/store')
    const { assemble } = await import('../lib/crm/range')
    const { loadCrmDaily } = await import('../lib/targets/store')
    const range = toRange(normalize(raw))
    assert.equal(await saveRangeReport(range, '100', 't'), 'saved')
    assert.equal(await saveRangeReport(range, '100', 't'), 'duplicate')
    assert.equal(await saveRangeReport(range, '99', 't'), 'older')
    await saveReportDay({ date: '2026-12-12', entries: [{ agent: 'PL 18', data: { calls: 1, answered: 1, missed: 0, talkSeconds: 0, orders: 1, sales: 1090, note: '' } }], products: [{ code: P3, name: 'x', sales: 1090 }] }, 't')
    const a = assemble(await savedAgentDays())
    assert.equal(a.ranges.length, 1); assert.equal(a.ranges[0].grandTotal, 107840)
    assert.ok(!a.rows.some(r => r.agent.startsWith('#')))
    assert.deepEqual((await loadCrmDaily('2026-12-12', '2026-12-12')).get('2026-12-12'), { sales: 1090, orders: 1 })
  } finally { process.env = saved }
})
