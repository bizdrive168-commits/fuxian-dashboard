import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { readSalesTicket } from '@/lib/daily-ads/employee-ticket'
import { EMPLOYEE_COOKIE, STATE_COOKIE, approvedEmployee, consumeSalesTicket, signEmployeeSession } from '@/lib/daily-ads/employee-session'
import { SITE_ORIGIN } from '@/lib/site-url'
const destination = SITE_ORIGIN + '/daily-sales'
export async function GET(req: Request) {
  const state = (await cookies()).get(STATE_COOKIE)?.value ?? ''
  const value = new URL(req.url).searchParams.get('ticket') ?? ''
  const ticket = readSalesTicket(value, state, process.env.BIZDRIVE_SALES_BRIDGE_SECRET ?? '')
  try {
    if (!ticket) throw new Error('Invalid login')
    const user = await approvedEmployee(ticket)
    if (!user) throw new Error('Employee access denied')
    await consumeSalesTicket(ticket)
    const response = NextResponse.redirect(destination)
    response.cookies.set(EMPLOYEE_COOKIE, await signEmployeeSession(user), { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 8 * 3600 })
    response.cookies.delete(STATE_COOKIE)
    response.headers.set('Cache-Control', 'private, no-store')
    response.headers.set('Referrer-Policy', 'no-referrer')
    return response
  } catch {
    const response = NextResponse.redirect(destination + '?employee_login=failed')
    response.cookies.delete(STATE_COOKIE)
    response.headers.set('Cache-Control', 'private, no-store')
    response.headers.set('Referrer-Policy', 'no-referrer')
    return response
  }
}
