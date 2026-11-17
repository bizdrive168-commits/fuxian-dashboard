import { NextRequest } from 'next/server'
import { cookies } from 'next/headers'
import { EMPLOYEE_COOKIE, decodeEmployeeSession } from '@/lib/daily-ads/employee-session'
import { daysBetween, isDate, thaiNow, validateMonthTarget, TargetInputError } from '@/lib/targets/model'
import { loadTargetConfig, loadTargetData, saveMonthTarget, targetHistory, TargetConflictError } from '@/lib/targets/store'

export const runtime = 'nodejs'
const MAX_DAYS = 800
const noStore = { 'Cache-Control': 'private, no-store' }

/** GET /api/targets?from=YYYY-MM-DD&to=YYYY-MM-DD — ยอดจริง + เป้ารายวันของทุกช่อง */
export async function GET(req: NextRequest) {
  const from = req.nextUrl.searchParams.get('from')
  const to = req.nextUrl.searchParams.get('to')
  if (!isDate(from) || !isDate(to) || from > to) return Response.json({ error: 'ช่วงวันที่ไม่ถูกต้อง' }, { status: 400, headers: noStore })
  if (daysBetween(from, to) > MAX_DAYS) return Response.json({ error: `เลือกช่วงได้ไม่เกิน ${MAX_DAYS} วัน` }, { status: 400, headers: noStore })
  try {
    const { revision, config, updatedAt } = await loadTargetConfig()
    const [data, history] = await Promise.all([loadTargetData(from, to, config), targetHistory(30)])
    return Response.json({ from, to, now: thaiNow(), revision, updatedAt, config, history, ...data }, { headers: noStore })
  } catch (e) {
    console.error('targets GET failed', e)
    return Response.json({ error: 'โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่' }, { status: 503, headers: noStore })
  }
}

/** ใครบันทึก — มีบัญชีพนักงาน BizDrive ก็ใช้ชื่อนั้น ไม่มีก็ระบุว่าไม่ได้ล็อกอิน (แดชบอร์ดเปิดสาธารณะตามที่เจ้าของสั่ง) */
async function actorName() {
  try {
    const token = (await cookies()).get(EMPLOYEE_COOKIE)?.value
    const user = token ? await decodeEmployeeSession(token) : null
    if (user) return `${user.name} (${user.email})`
  } catch { /* ไม่มี secret / token เสีย ก็ถือว่าไม่ได้ล็อกอิน */ }
  return 'ผู้ใช้เว็บ (ไม่ได้ล็อกอิน)'
}

/** POST { month, target: { channels, dayWeights?, note? } | null, baseRevision } */
export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin) return Response.json({ error: 'คำขอไม่ถูกต้อง' }, { status: 403, headers: noStore })
  try {
    const body = await req.json()
    if (!Number.isSafeInteger(body?.baseRevision) || body.baseRevision < 0) throw new TargetInputError('กรุณาโหลดข้อมูลล่าสุดก่อนบันทึก')
    const { month, target } = validateMonthTarget(body.month, body.target)
    const saved = await saveMonthTarget(month, target, body.baseRevision, await actorName())
    return Response.json({ success: true, ...saved }, { headers: noStore })
  } catch (e) {
    if (e instanceof SyntaxError) return Response.json({ error: 'รูปแบบข้อมูลไม่ถูกต้อง' }, { status: 422, headers: noStore })
    if (e instanceof TargetInputError) return Response.json({ error: e.message }, { status: 422, headers: noStore })
    if (e instanceof TargetConflictError) return Response.json({ error: e.message }, { status: 409, headers: noStore })
    console.error('targets POST failed', e)
    return Response.json({ error: 'บันทึกไม่สำเร็จ กรุณาลองใหม่' }, { status: 503, headers: noStore })
  }
}
