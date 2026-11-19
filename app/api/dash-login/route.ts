import { NextResponse } from 'next/server'
import { DASH_COOKIE, DASH_MAX_AGE, dashPasscode, dashToken, passcodeOk, safeNext } from '@/lib/dash-gate'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null)
  const next = safeNext(String(form?.get('next') ?? ''))
  const origin = new URL(request.url).origin
  if (!passcodeOk(String(form?.get('passcode') ?? ''))) {
    await new Promise(resolve => setTimeout(resolve, 800))   // หน่วงตอนรหัสผิด กันไล่เดารัว ๆ
    return NextResponse.redirect(`${origin}/login?e=1&next=${encodeURIComponent(next)}`, 303)
  }
  const response = NextResponse.redirect(origin + next, 303)
  response.cookies.set(DASH_COOKIE, dashToken(dashPasscode()), { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: DASH_MAX_AGE })
  return response
}
