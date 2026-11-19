// รหัสเข้าแดชบอร์ด (17 พ.ย. 69 เจ้าของสั่งใส่รหัสกลับ หลังถอดล็อกอิน Admin เมื่อ 3 พ.ย.)
// env DASHBOARD_PASSCODE = รหัสเดียวทั้งทีม · ไม่ตั้ง = ไม่ล็อก (หน้าเปิดได้เหมือนเดิม)
// คุกกี้ dash_session = HMAC(รหัส) → เปลี่ยนรหัสเมื่อไหร่ ทุกเครื่องต้องใส่รหัสใหม่เอง
// ล็อกเฉพาะ "หน้าเว็บ": /api ไม่แตะ (บอท/ชีต/รายงาน Telegram ยิงอยู่) · /daily-sales และ /stock ใช้บัญชีพนักงานของตัวเอง
import { createHmac, timingSafeEqual } from 'node:crypto'

export const DASH_COOKIE = 'dash_session'
export const DASH_MAX_AGE = 60 * 60 * 24 * 30
const OPEN_ROOTS = ['/api', '/login', '/daily-sales', '/stock']

export function dashPasscode(): string { return process.env.DASHBOARD_PASSCODE ?? '' }

export function dashToken(passcode: string): string {
  return createHmac('sha256', passcode).update('fuxian-dashboard-session-v1').digest('hex')
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export function passcodeOk(input: string): boolean {
  const want = dashPasscode()
  return want.length > 0 && same(input, want)
}

export function needsDashLogin(pathname: string, cookie: string | undefined): boolean {
  const want = dashPasscode()
  if (!want) return false
  if (OPEN_ROOTS.some(root => pathname === root || pathname.startsWith(root + '/'))) return false
  return !cookie || !same(cookie, dashToken(want))
}

// ปลายทางหลังล็อกอิน: รับเฉพาะ path ในเว็บนี้ (กันพาออกไปเว็บอื่น)
export function safeNext(next: string | null | undefined): string {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/login') ? next : '/dashboard'
}
