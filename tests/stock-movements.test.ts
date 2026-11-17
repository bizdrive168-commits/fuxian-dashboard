import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {validateMovement,type MovementInput} from '../lib/stock/model'
import {stockCsv} from '../lib/stock/export'
const dir=mkdtempSync(join(tmpdir(),'fuxian-movements-'))
process.env.TIKTOK_TURSO_DATABASE_URL='file:'+join(dir,'stock.db')
process.env.TIKTOK_TURSO_AUTH_TOKEN=''
after(()=>rmSync(dir,{recursive:true,force:true}))
const identity={actorUserId:'employee-1',actorEmail:'worker@example.invalid',authSource:'bizdrive' as const}
const input=(baseId='opening-2026-10-14',action:'inbound'|'outbound'='inbound'):MovementInput=>({action,baseId,date:'2026-10-14',requestId:randomUUID(),reference:randomUUID(),supplier:action==='inbound'?'โรงงาน':'',channel:action==='outbound'?'shopee':'',channelDetail:'',note:'ทดสอบ',lines:[{productId:'multioil',quantity:10}]})
test('movement validation rejects bad channels, nonpositive and duplicate lines, bad dates and missing references',()=>{
 for(const bad of [0,-1,1.5,NaN,100000001]){const body=input();body.lines[0].quantity=bad;assert.throws(()=>validateMovement(body))}
 assert.throws(()=>validateMovement({...input(),lines:[]}))
 const duplicate=input();duplicate.lines.push({...duplicate.lines[0]});assert.throws(()=>validateMovement(duplicate))
 for(const patch of [{channel:'unknown'},{channel:''},{reference:''},{date:'2026-02-31'},{date:'2099-01-01'},{requestId:'invalid'},{channel:'other',channelDetail:''}])assert.throws(()=>validateMovement({...input(undefined,'outbound'),...patch}))
 assert.throws(()=>validateMovement({...input(),supplier:''}))
 assert.equal(validateMovement({...input(undefined,'outbound'),channel:'other',channelDetail:'ตัวแทน'}).channelDetail,'ตัวแทน')
})
test('receipts, channel deductions, retries, concurrent updates and CSV share a single immutable balance',async()=>{
 const {getReports,saveMovement}=await import('../lib/stock/store')
 const [opening]=await getReports()
 const incoming=input(opening.id);incoming.reference='IN-001';incoming.lines=[{productId:'multioil',quantity:20},{productId:'garlic',quantity:9}]
 const receipt=await saveMovement(incoming,'พนักงานคลัง',identity)
 assert.equal(receipt.items.find(i=>i.id==='multioil')?.quantity,575)
 assert.equal(receipt.items.find(i=>i.id==='garlic')?.quantity,3800)
 assert.equal(receipt.items.find(i=>i.id==='umbrella')?.quantity,3)
 assert.equal(receipt.movement?.lines.find(l=>l.productId==='multioil')?.before,555)
 const outgoing=input(receipt.id,'outbound');outgoing.reference='SHOPEE-001';outgoing.lines=[{productId:'multioil',quantity:5},{productId:'garlic',quantity:10}]
 const sale=await saveMovement(outgoing,'พนักงานคลัง',identity)
 assert.equal(sale.items.find(i=>i.id==='multioil')?.quantity,570)
 assert.equal(sale.movement?.channel,'shopee')
 assert.equal(sale.actorUserId,identity.actorUserId)
 assert.equal((await getReports()).find(r=>r.id===opening.id)?.items[0].quantity,555)
 assert.equal((await saveMovement(incoming,'พนักงานคลัง',identity)).id,receipt.id)
 assert.equal((await getReports()).length,3)
 await assert.rejects(()=>saveMovement({...outgoing,requestId:randomUUID(),baseId:sale.id},'พนักงานคลัง',identity),/เลขอ้างอิง/)
 await assert.rejects(()=>saveMovement({...outgoing,lines:[{productId:'multioil',quantity:6}]},'พนักงานคลัง',identity),/ข้อมูลอื่น/)
 await assert.rejects(()=>saveMovement(outgoing,'คนอื่น',{...identity,actorUserId:'employee-2'}),/ข้อมูลอื่น/)
 const insufficient=input(sale.id,'outbound');insufficient.lines=[{productId:'garlic',quantity:1},{productId:'umbrella',quantity:4}]
 await assert.rejects(()=>saveMovement(insufficient,'พนักงานคลัง',identity),/คงเหลือไม่พอ/)
 assert.equal((await getReports())[0].items.find(i=>i.id==='garlic')?.quantity,3790)
 const a=input(sale.id,'outbound'),b=input(sale.id,'outbound');a.lines=b.lines=[{productId:'umbrella',quantity:3}];b.channel='lazada'
 const outcomes=await Promise.allSettled([saveMovement(a,'พนักงานคลัง',identity),saveMovement(b,'พนักงานคลัง',identity)])
 assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1)
 assert.equal((await getReports())[0].items.find(i=>i.id==='umbrella')?.quantity,0)
 const latest=(await getReports())[0],retry=input(latest.id);retry.lines=[{productId:'fan',quantity:2}]
 const results=await Promise.all([saveMovement(retry,'พนักงานคลัง',identity),saveMovement(retry,'พนักงานคลัง',identity)])
 assert.equal(results[0].id,results[1].id)
 assert.equal((await getReports()).filter(r=>r.id===retry.requestId).length,1)
 const all=await getReports(),csv=stockCsv(all,new URLSearchParams('kind=outbound&channel=shopee&mode=movements&from=2026-10-14&to=2026-10-14'))
 assert.ok(csv.startsWith('\uFEFF'));assert.ok(csv.includes('SHOPEE-001'));assert.ok(!csv.includes('IN-001'));assert.ok(csv.includes('รับเข้า'));assert.ok(csv.includes('ตัดออก'))
 const saleRows=stockCsv(all,new URLSearchParams('id='+sale.id+'&mode=movements')).trim().split('\r\n')
 assert.equal(saleRows.length,3)
 assert.equal(stockCsv(all,new URLSearchParams('kind=inbound&channel=shopee')).trim().split('\r\n').length,1)
})
