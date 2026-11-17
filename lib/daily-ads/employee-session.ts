import { cookies } from 'next/headers'
import { SignJWT, jwtVerify } from 'jose'
import {createStorageClient, dialect} from '../db/storage'
import {commerceUrl} from '../db/pool'
import { accessSignature, employeeIdentity, type SalesEmployee, type SalesTicket } from './employee-ticket'
import { requireSecret } from '@/lib/security/secrets'

export const EMPLOYEE_COOKIE = 'bizdrive_sales_session'
export const STATE_COOKIE = 'bizdrive_sales_state'
function key() { return new TextEncoder().encode(requireSecret('JWT_SECRET', process.env.JWT_SECRET)) }
export async function signEmployeeSession(user: SalesEmployee) {
  return new SignJWT({ ...user, authSource: 'bizdrive' }).setProtectedHeader({ alg: 'HS256' }).setIssuer('bizdrive-attendance').setAudience('bizdrive-daily-sales').setIssuedAt().setExpirationTime('8h').sign(key())
}
export async function decodeEmployeeSession(token: string): Promise<SalesEmployee | null> {
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'], issuer: 'bizdrive-attendance', audience: 'bizdrive-daily-sales' })
    return employeeIdentity(payload) && payload.authSource === 'bizdrive' ? { userId: payload.userId, email: payload.email, name: payload.name } : null
  } catch { return null }
}
export async function approvedEmployee(user: SalesEmployee): Promise<SalesEmployee | null> {
  const raw = JSON.stringify({ userId: user.userId, email: user.email }), timestamp = String(Date.now())
  const secret = requireSecret('BIZDRIVE_SALES_BRIDGE_SECRET', process.env.BIZDRIVE_SALES_BRIDGE_SECRET)
  const response = await fetch('https://bizdrive-attendance.vercel.app/api/sales-access', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-bizdrive-timestamp': timestamp, 'x-bizdrive-signature': accessSignature(raw, timestamp, secret) }, body: raw, cache: 'no-store', signal: AbortSignal.timeout(15000) })
  if (response.status === 403) return null
  if (!response.ok) throw new Error('ตรวจบัญชีพนักงานไม่สำเร็จ กรุณาลองใหม่')
  const data = await response.json()
  return data.allowed === true ? { ...user, name: typeof data.name === 'string' && data.name !== user.email ? data.name : user.name } : null
}
export async function getSalesEmployee() {
  const token = (await cookies()).get(EMPLOYEE_COOKIE)?.value
  if (!token) return null
  const user = await decodeEmployeeSession(token)
  return user ? approvedEmployee(user) : null
}
export async function consumeSalesTicket(ticket: SalesTicket) {
  const db = createStorageClient()
  try {
    if(!commerceUrl())await db.execute('CREATE TABLE IF NOT EXISTS daily_sales_login_tickets (id TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)')
    await db.execute({ sql: 'DELETE FROM daily_sales_login_tickets WHERE expires_at < ?', args: [Math.floor(Date.now() / 1000) - 86400] })
    const result = await db.execute({ sql: dialect('INSERT OR IGNORE INTO daily_sales_login_tickets VALUES (?,?)','INSERT INTO daily_sales_login_tickets VALUES (?,?) ON CONFLICT(id) DO NOTHING'), args: [ticket.jti, ticket.exp] })
    if (result.rowsAffected !== 1) throw new Error('ลิงก์เข้าสู่ระบบนี้ถูกใช้แล้ว กรุณาเข้าสู่ระบบอีกครั้ง')
  } finally { await db.close() }
}
