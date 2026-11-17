import { createHmac, timingSafeEqual } from 'node:crypto'
export function verifyEmployeeSignature(raw: string, timestamp: string, signature: string, secret: string, now = Date.now()) {
  if (secret.length < 32 || !/^\d{13}$/.test(timestamp) || Math.abs(now - Number(timestamp)) > 60000 || !/^[a-f0-9]{64}$/.test(signature)) return false
  const expected = createHmac('sha256', secret).update(timestamp + '\n' + raw).digest()
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'))
}

export function verifyStockRead(request:Request,secret:string,now=Date.now()){
 const url=new URL(request.url)
 return request.method==='GET'&&verifyEmployeeSignature('GET\n'+url.pathname+url.search,request.headers.get('x-bizdrive-timestamp')||'',request.headers.get('x-bizdrive-signature')||'',secret,now)
}
