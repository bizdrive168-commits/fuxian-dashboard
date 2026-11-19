import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { OLD_HOSTS, SITE_ORIGIN } from '@/lib/site-url'
import { DASH_COOKIE, needsDashLogin } from '@/lib/dash-gate'

function privateResponse(response:NextResponse){response.headers.set('Cache-Control','private, no-store');return response}

// ถอดระบบล็อกอิน Admin ออกแล้ว (3 พ.ย. 69) · 17 พ.ย. 69 เจ้าของสั่งใส่ "รหัสเข้า" กลับ: หน้าเว็บต้องมีคุกกี้จาก /login (env DASHBOARD_PASSCODE · ไม่ตั้ง = เปิดได้เลย)
// ส่วนที่ยังตรวจสิทธิ์ในตัวเอง: /daily-sales และ /stock (บัญชีพนักงาน BizDrive), /api/sync/push (x-sync-secret)
export async function proxy(request: NextRequest) {
  // ชื่อเก่า → พาหน้าเว็บไปชื่อใหม่ (ไม่แตะ /api เพราะมีบอท/ชีตยิงอยู่)
  const host=(request.headers.get('host')??'').toLowerCase()
  if(OLD_HOSTS.includes(host)&&['GET','HEAD'].includes(request.method)&&!request.nextUrl.pathname.startsWith('/api/'))return privateResponse(NextResponse.redirect(SITE_ORIGIN+request.nextUrl.pathname+request.nextUrl.search,308))
  if(process.env.COMMERCE_MAINTENANCE==='1'&&(!['GET','HEAD','OPTIONS'].includes(request.method)||request.nextUrl.pathname.endsWith('/callback')))return NextResponse.json({error:'กำลังย้ายข้อมูล กรุณาลองใหม่อีกสักครู่'},{status:503,headers:{'Retry-After':'120'}})
  if(['GET','HEAD'].includes(request.method)&&needsDashLogin(request.nextUrl.pathname,request.cookies.get(DASH_COOKIE)?.value)){
    const login=new URL('/login',request.url);login.searchParams.set('next',request.nextUrl.pathname+request.nextUrl.search)
    return privateResponse(NextResponse.redirect(login,307))
  }
  return privateResponse(NextResponse.next())
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
