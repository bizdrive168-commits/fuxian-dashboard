import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { verifyEmployeeSignature } from '../lib/stock/employee-bridge'
const secret='a-test-only-key-at-least-thirty-two-characters'
const now=Date.now(),timestamp=String(now)
const raw=JSON.stringify({report:{quantity:10},employee:{email:'worker@example.invalid',name:'Warehouse staff',userId:'user-123'}})
const sign=(body:string,time=timestamp)=>createHmac('sha256',secret).update(time+'\n'+body).digest('hex')
test('BizDrive signature binds the report, trusted employee identity, and timestamp',()=>{
 assert.equal(verifyEmployeeSignature(raw,timestamp,sign(raw),secret,now),true)
 assert.equal(verifyEmployeeSignature(raw.replace('worker@','admin@'),timestamp,sign(raw),secret,now),false)
 assert.equal(verifyEmployeeSignature(raw.replace('10','999'),timestamp,sign(raw),secret,now),false)
 assert.equal(verifyEmployeeSignature(raw,timestamp,sign(raw),'different-key-long-enough-for-testing-123',now),false)
})
test('unsigned, malformed, expired, future and unconfigured bridge requests fail closed',()=>{
 for(const signature of ['', 'broken', '0'.repeat(62), '0'.repeat(64)])assert.equal(verifyEmployeeSignature(raw,timestamp,signature,secret,now),false)
 assert.equal(verifyEmployeeSignature(raw,timestamp,sign(raw),secret,now+60001),false)
 assert.equal(verifyEmployeeSignature(raw,timestamp,sign(raw),secret,now-60001),false)
 assert.equal(verifyEmployeeSignature(raw,'not-a-time',sign(raw),secret,now),false)
 assert.equal(verifyEmployeeSignature(raw,timestamp,sign(raw),'',now),false)
})
