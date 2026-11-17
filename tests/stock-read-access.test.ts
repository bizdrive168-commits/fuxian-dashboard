import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHmac} from 'node:crypto'
import {verifyStockRead} from '../lib/stock/employee-bridge'
const key='fixture-only-not-production-key-123456',now=Date.now(),path='/api/stock/export?mode=stock&format=csv'
function request(target=path,method='GET',timestamp=String(now)){
 const signature=createHmac('sha256',key).update(timestamp+'\nGET\n'+path).digest('hex')
 return new Request('https://example.invalid'+target,{method,headers:{'x-bizdrive-timestamp':timestamp,'x-bizdrive-signature':signature}})
}
test('stock read signature authenticates the method, full path, query and freshness',()=>{
 assert(verifyStockRead(request(),key,now))
 assert(!verifyStockRead(new Request('https://example.invalid'+path),key,now))
 assert(!verifyStockRead(request(),key+'wrong',now))
 assert(!verifyStockRead(request('/api/stock'),key,now))
 assert(!verifyStockRead(request(path+'&id=other'),key,now))
 assert(!verifyStockRead(request(path,'POST'),key,now))
 assert(!verifyStockRead(request(),key,now+60001))
 assert(!verifyStockRead(request(),'',now))
})
