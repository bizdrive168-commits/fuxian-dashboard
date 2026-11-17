import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { STATE_COOKIE } from '@/lib/daily-ads/employee-session'
import { SITE_HOST, SITE_ORIGIN } from '@/lib/site-url'
export async function GET(req: Request) {
  // คุกกี้ state ต้องอยู่บนชื่อเว็บเดียวกับที่ระบบพนักงานส่งกลับมา → เริ่มจากชื่อเก่าให้ย้ายไปเริ่มที่ชื่อหลักก่อน
  if ((req.headers.get('host') ?? '').toLowerCase() !== SITE_HOST && process.env.VERCEL_ENV === 'production') return NextResponse.redirect(SITE_ORIGIN + '/api/employee-auth/start')
  const state = randomBytes(32).toString('hex')
  const url = new URL('https://bizdrive-attendance.vercel.app/auth/sales')
  url.searchParams.set('state', state)
  const response = NextResponse.redirect(url)
  response.cookies.set(STATE_COOKIE, state, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 600 })
  response.headers.set('Cache-Control', 'private, no-store')
  response.headers.set('Referrer-Policy', 'no-referrer')
  return response
}
