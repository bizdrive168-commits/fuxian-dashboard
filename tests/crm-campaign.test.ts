import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { betterAttempt, check, normalize } from '../lib/crm/ingest'
import { campaignLabel, campaignReply, campaignSummary, prevMonth } from '../lib/crm/campaign'

// รูป "สรุปยอดขายตามแคมเปญ พ.ย. 69  Fuxian" จากกลุ่ม NCP
const raw = { type: 'campaign', month: '2026-11', campaigns: [{ name: '1.ยอดขายครั้งแรก', total: 41620 }, { name: '2.ซื้อซ้ำในNC', total: '43,080' }, { name: '3.Rescue', total: 178950 }], grandTotal: 263650 }
const TODAY = '2026-11-28'

test('campaign: rows, month and Grand Total are read as printed and add up', () => {
  const r = normalize(raw)
  assert.equal(r.type, 'campaign'); assert.equal(r.month, '2026-11'); assert.equal(r.grandTotal, 263650)
  assert.deepEqual(r.campaigns, [{ name: '1.ยอดขายครั้งแรก', total: 41620 }, { name: '2.ซื้อซ้ำในNC', total: 43080 }, { name: '3.Rescue', total: 178950 }])
  assert.deepEqual(check(r, TODAY), { blocking: [], warnings: [] })
})

test('campaign: Buddhist years are converted, a Grand Total row is not a campaign', () => {
  assert.equal(normalize({ ...raw, month: '2569-11' }).month, '2026-11')
  assert.equal(normalize({ ...raw, month: '69-11' }).month, '2026-11')
  assert.equal(normalize({ ...raw, month: 'พ.ย. 69' }).month, null)
  assert.equal(normalize({ ...raw, campaigns: [...raw.campaigns, { name: 'Grand Total', total: 263650 }] }).campaigns.length, 3)
})

test('campaign: a sum that differs from Grand Total only warns', () => {
  const c = check(normalize({ ...raw, grandTotal: 263560 }), TODAY)
  assert.deepEqual(c.blocking, [])
  assert.match(c.warnings.join(), /263,650 ไม่ตรงกับ Grand Total 263,560/)
  assert.match(check(normalize({ ...raw, grandTotal: null }), TODAY).warnings.join(), /อ่านแถว Grand Total ไม่ได้/)
})

test('campaign: unreadable data is never saved as zero', () => {
  const blocking = (x: object) => check(normalize({ ...raw, ...x }), TODAY).blocking.join()
  assert.match(blocking({ month: null }), /อ่านเดือน/)
  assert.match(blocking({ month: '2026-12' }), /อนาคต/)
  assert.match(blocking({ campaigns: [] }), /ไม่พบแถวแคมเปญ/)
  assert.match(blocking({ campaigns: [{ name: '3.Rescue', total: null }] }), /อ่านยอดของ "3.Rescue" ไม่ได้/)
  assert.match(blocking({ campaigns: [raw.campaigns[0], raw.campaigns[0]] }), /ซ้ำ/)
})

test('campaign: a worse second reading does not replace a usable one', () => {
  const attempt = (x: object) => { const report = normalize({ ...raw, ...x }); return { report, ...check(report, TODAY), model: 'm' } }
  const mismatch = attempt({ grandTotal: 1 }), clean = attempt({}), other = attempt({ type: 'other' }), unreadable = attempt({ month: null })
  assert.equal(betterAttempt(mismatch, clean), clean)
  assert.equal(betterAttempt(mismatch, other), mismatch)
  assert.equal(betterAttempt(mismatch, unreadable), mismatch)
  assert.equal(betterAttempt(unreadable, mismatch), mismatch)
})

test('campaign: LINE reply and labels', () => {
  assert.equal(campaignReply({ month: '2026-11', campaigns: normalize(raw).campaigns, grandTotal: 263650 }), 'บันทึกยอดแคมเปญ พ.ย. 69 แล้ว · ครั้งแรก 41,620 · ซื้อซ้ำใน NCP 43,080 · Rescue 178,950 · รวม 263,650')
  assert.equal(campaignLabel('2.ซื้อซ้ำในNCP'), 'ซื้อซ้ำใน NCP')
  assert.equal(campaignLabel('4.แคมเปญใหม่'), 'แคมเปญใหม่')
})

test('campaign: NCP repeat share and comparison with the previous month', () => {
  const nov = { month: '2026-11', campaigns: normalize(raw).campaigns, grandTotal: 263650 }
  const alone = campaignSummary([nov], '2026-11')!
  assert.equal((alone.repeat!.share! * 100).toFixed(1), '16.3')
  assert.equal(alone.prevTotal, null); assert.equal(alone.repeat!.prev, null)
  const dec = campaignSummary([nov, { month: '2026-12', campaigns: [{ name: '2.ซื้อซ้ำในNCP', total: 50000 }], grandTotal: 50000 }], '2026-12')!
  assert.equal(dec.repeat!.prev, 43080); assert.equal(dec.prevTotal, 263650)
  assert.deepEqual(dec.gone.map(g => g.label), ['ครั้งแรก', 'Rescue'])
  assert.equal(campaignSummary([nov], '2026-12'), null)
  assert.equal(prevMonth('2027-01'), '2026-12')
})

test('campaign: a newer image overwrites the month; the same or an older message does not', async () => {
  const saved = { ...process.env }
  for (const k of Object.keys(process.env)) if (/DATABASE|POSTGRES/.test(k)) delete process.env[k]
  process.env.TIKTOK_TURSO_DATABASE_URL = `file:${join(mkdtempSync(join(tmpdir(), 'crm-campaign-')), 't.db')}`
  try {
    const { saveCampaignMonth, savedCampaigns } = await import('../lib/crm/store')
    const { campaigns } = normalize(raw), base = { month: '2026-11', campaigns, grandTotal: 263650 }
    assert.deepEqual(await saveCampaignMonth({ ...base, messageId: '100' }, 't'), { result: 'saved', replaced: false })
    assert.equal((await saveCampaignMonth({ ...base, campaigns: [{ name: 'x', total: 1 }], messageId: '100' }, 't')).result, 'duplicate')
    assert.equal((await saveCampaignMonth({ ...base, campaigns: [{ name: 'x', total: 1 }], messageId: '99' }, 't')).result, 'older')
    assert.deepEqual((await savedCampaigns())[0].campaigns, campaigns)
    const next = [{ name: '3.Rescue', total: 200000 }, { name: '4.ใหม่', total: 5 }]
    assert.deepEqual(await saveCampaignMonth({ ...base, campaigns: next, grandTotal: 200005, messageId: '101' }, 't'), { result: 'saved', replaced: true })
    const all = await savedCampaigns()
    assert.equal(all.length, 1); assert.deepEqual(all[0].campaigns, next); assert.equal(all[0].grandTotal, 200005)
    // แคมเปญที่เคยหายไปกลับมาในรูปถัดไปได้
    await saveCampaignMonth({ ...base, messageId: '102' }, 't')
    assert.deepEqual((await savedCampaigns())[0].campaigns, campaigns)
  } finally { process.env = saved }
})
