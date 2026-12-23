import { getSalesEmployee } from '@/lib/daily-ads/employee-session'
import { savedAgentDays, savedCampaigns, saveAgentDay, missingTable } from '@/lib/crm/store'
import { TARGET_ROW, validateTarget } from '@/lib/crm/target'
import { assemble } from '@/lib/crm/range'
import { validateEntry, InputError, ConflictError, type SavedAgentDay } from '@/lib/crm/model'

export const runtime = 'nodejs'
export const maxDuration = 30

export async function GET() {
  let saved: SavedAgentDay[] = [], dbReady = true
  try { saved = await savedAgentDays() } catch (e) {
    if (!missingTable(e)) return Response.json({ error: 'โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่' }, { status: 503 })
    dbReady = false
  }
  // ยอดแคมเปญเป็นส่วนเสริม: โหลดไม่ได้ก็ยังเปิดหน้า CRM ได้ (null = โหลดไม่สำเร็จ · [] = ยังไม่มีข้อมูล)
  const campaigns = await savedCampaigns().catch(e => { console.error('crm campaigns failed', e); return null })
  const user = await getSalesEmployee().catch(() => null)
  const { rows, days, products, productDates, targets, ranges } = assemble(saved)
  return Response.json({ rows, days, products, productDates, targets, ranges, campaigns, dbReady, user: user ? { name: user.name, email: user.email } : null }, { headers: { 'Cache-Control': 'private, no-store' } })
}

export async function POST(req: Request) {
  if (req.headers.get('origin') !== new URL(req.url).origin) return Response.json({ error: 'คำขอไม่ถูกต้อง' }, { status: 403 })
  try {
    const user = await getSalesEmployee()
    if (!user) return Response.json({ error: 'กรุณาเข้าสู่ระบบพนักงาน BizDrive ก่อนบันทึก' }, { status: 401 })
    const body = await req.json()
    if (body?.kind === 'target') {
      const t = validateTarget(body)
      const result = await saveAgentDay({ date: `${t.month}-01`, agent: TARGET_ROW, expectedRevision: t.expectedRevision, data: { team: t.team, agents: t.agents } as never }, `${user.name} (${user.email})`)
      return Response.json({ success: true, ...result })
    }
    const entry = validateEntry(body)
    const result = await saveAgentDay(entry, `${user.name} (${user.email})`)
    return Response.json({ success: true, ...result })
  } catch (e) {
    if (missingTable(e)) return Response.json({ error: 'ระบบบันทึกยังไม่พร้อม: ผู้ดูแลต้องสร้างตาราง crm_agent_days ในฐานข้อมูลก่อน (ไฟล์ db/crm-telesales.sql)' }, { status: 503 })
    const status = e instanceof InputError || e instanceof SyntaxError ? 422 : e instanceof ConflictError ? 409 : 503
    return Response.json({ error: status === 503 ? 'บันทึกไม่สำเร็จ กรุณาลองใหม่' : e instanceof Error ? e.message : 'ข้อมูลไม่ถูกต้อง' }, { status })
  }
}
