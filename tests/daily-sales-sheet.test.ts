import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { sheetPlan, type SheetJob } from '../lib/daily-ads/sheet-plan'
import { verifySheetRetry } from '../lib/daily-ads/sheet-sync'
const job = (channel: string, data: Record<string, unknown> = {}): SheetJob => ({kind:'entry',key:`2026-10-15:${channel}`,month:'2026-10',revision:1,actor:'Employee',data:{date:'2026-10-15',channel,...data}})
test('writes raw inputs to the dated channel row and preserves calculated sales columns',()=>{
 const cells=sheetPlan(job('Facebook',{ads:0,transfer:100,cod:200,newMessages:4,oldMessages:6,visitors:99,note:'=literal'}))
 assert.ok(cells.every(c=>c.row===16&&c.sheet==='Facebook'))
 assert.equal(cells.find(c=>c.column===2)?.value,0)
 assert.equal(cells.find(c=>c.column===13)?.value,10)
 assert.equal(cells.find(c=>c.column===17)?.value,'=literal')
 assert.ok(!cells.some(c=>[9,10,14,15,16].includes(c.column)))
 assert.equal(cells.find(c=>c.column===8)?.value,null)
})
test('converts CRM duration and links its summary; TikTok uses matching row visitors',()=>{
 const crm=sheetPlan(job('CRM',{talkSeconds:3600,sales:123}))
 assert.equal(crm.find(c=>c.sheet==='CRM'&&c.column===7)?.value,1/24)
 assert.deepEqual(crm.find(c=>c.sheet==='รวม'),{sheet:'รวม',row:19,column:7,value:'=CRM!L16',formula:true})
 assert.equal(sheetPlan(job('Tiktok')).find(c=>c.column===10)?.value,'=IFERROR(I16/H16,"")')
 assert.throws(()=>sheetPlan({...job('CRM'),month:'2026-11'}),/เดือนนี้/)
})
test('retry authentication binds signature to exact body and rejects expiry and tampering',()=>{
 const now=Date.now(),timestamp=String(now),secret='s'.repeat(64),raw='retry'
 const signature=createHmac('sha256',secret).update(`bizdrive-sheet-cron-v1\n${timestamp}\n${raw}`).digest('hex')
 assert.ok(verifySheetRetry(raw,timestamp,signature,secret,now))
 assert.ok(!verifySheetRetry('tamper',timestamp,signature,secret,now))
 assert.ok(!verifySheetRetry(raw,timestamp,signature,secret,now+60001))
 assert.ok(!verifySheetRetry(raw,timestamp,'bad',secret,now))
})

test('preserves totals without inventing transfer or COD breakdown',()=>{const cells=sheetPlan(job('Facebook',{sales:27460}));assert.equal(cells.find(c=>c.column===7)?.value,27460);assert.equal(cells.find(c=>c.column===5)?.value,null)})
