import { NextResponse } from 'next/server'
import { EMPLOYEE_COOKIE } from '@/lib/daily-ads/employee-session'
export async function POST(req: Request) {
  if (req.headers.get('origin') !== new URL(req.url).origin) return Response.json({ error: 'คำขอไม่ถูกต้อง' }, { status: 403 })
  const response = NextResponse.redirect(new URL('/daily-sales', req.url), 303)
  response.cookies.delete(EMPLOYEE_COOKIE)
  return response
}
