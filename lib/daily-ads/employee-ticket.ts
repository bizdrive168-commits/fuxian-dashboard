import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
export interface SalesEmployee { userId: string; email: string; name: string }
export interface SalesTicket extends SalesEmployee { purpose: 'bizdrive-sales-login'; state: string; jti: string; iat: number; exp: number }
function hmac(raw: string, secret: string) { if (secret.length < 32) throw new Error('Employee connection is not configured'); return createHmac('sha256', secret).update(raw).digest('hex') }
function equal(a: string, b: string) { return /^[a-f0-9]{64}$/.test(a) && /^[a-f0-9]{64}$/.test(b) && timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex')) }
export function employeeIdentity(value: unknown): value is SalesEmployee {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return typeof v.userId === 'string' && v.userId.length > 0 && v.userId.length <= 254 && typeof v.email === 'string' && v.email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email) && typeof v.name === 'string' && v.name.trim().length > 0 && v.name.length <= 254
}
export function createSalesTicket(user: SalesEmployee, state: string, secret: string, now = Date.now()) {
  if (!employeeIdentity(user) || !/^[a-f0-9]{64}$/.test(state)) throw new Error('Invalid employee login')
  const iat = Math.floor(now / 1000)
  const ticket: SalesTicket = { ...user, purpose: 'bizdrive-sales-login', state, jti: randomUUID(), iat, exp: iat + 60 }
  const encoded = Buffer.from(JSON.stringify(ticket)).toString('base64url')
  return `${encoded}.${hmac('sales-ticket-v1\n' + encoded, secret)}`
}
export function readSalesTicket(value: string, state: string, secret: string, now = Date.now()): SalesTicket | null {
  try {
    if (value.length > 4096 || !/^[a-f0-9]{64}$/.test(state)) return null
    const [encoded, signature, extra] = value.split('.')
    if (extra || !encoded || !signature || !equal(signature, hmac('sales-ticket-v1\n' + encoded, secret))) return null
    const v = JSON.parse(Buffer.from(encoded, 'base64url').toString()) as SalesTicket
    const seconds = Math.floor(now / 1000)
    if (!employeeIdentity(v) || v.purpose !== 'bizdrive-sales-login' || v.state !== state || !/^[a-f0-9-]{36}$/.test(v.jti) || !Number.isSafeInteger(v.iat) || !Number.isSafeInteger(v.exp) || v.iat > seconds + 5 || v.exp <= seconds || v.exp - v.iat !== 60) return null
    return v
  } catch { return null }
}
export function accessSignature(raw: string, timestamp: string, secret: string) { return hmac('sales-access-v1\n' + timestamp + '\n' + raw, secret) }
export function validAccessSignature(raw: string, timestamp: string, signature: string, secret: string, now = Date.now()) {
  try { return /^\d{13}$/.test(timestamp) && Math.abs(now - Number(timestamp)) <= 60000 && equal(signature, accessSignature(raw, timestamp, secret)) } catch { return false }
}
