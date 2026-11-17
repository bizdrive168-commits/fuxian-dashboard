import { getSalesEmployee } from '@/lib/daily-ads/employee-session'
import { savedAgentDays, saveAgentDay, missingTable } from '@/lib/crm/store'
import { TARGET_ROW, validateTarget, type MonthTarget } from '@/lib/crm/target'
import { PRODUCTS_ROW, baselineRows, mergeRows, reportDays, validateEntry, InputError, ConflictError, type SavedAgentDay } from '@/lib/crm/model'

export const runtime = 'nodejs'
export const maxDuration = 30

export async function GET() {
  let saved: SavedAgentDay[] = [], dbReady = true
  try { saved = await savedAgentDays() } catch (e) {
    if (!missingTable(e)) return Response.json({ error: 'โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่' }, { status: 503 })
    dbReady = false
  }
  const user = await getSalesEmployee().catch(() => null)
  // แถว PRODUCTS_ROW = รายการสินค้าของวันที่น้องฟ้าใสอ่านจากรูป → วันนั้นใช้ข้อมูลจากรูปใหม่ทั้งวัน
  const targets: MonthTarget[] = saved.filter(s => s.agent === TARGET_ROW).map(s => { const d = s.data as unknown as { team?: number | null; agents?: Record<string, number> }; return { month: s.date.slice(0, 7), team: d.team ?? null, agents: d.agents ?? {}, revision: s.revision, updatedAt: s.updatedAt, actor: s.actor } })
  saved = saved.filter(s => s.agent !== TARGET_ROW)
  const productDays = saved.filter(s => s.agent === PRODUCTS_ROW)
  const fullDays = new Set(productDays.map(s => s.date))
  const rows = mergeRows(baselineRows(), saved.filter(s => s.agent !== PRODUCTS_ROW), fullDays)
  const products = productDays.flatMap(s => ((s.data as unknown as { products?: { code: string | null; name: string; sales: number }[] }).products ?? []).map(p => [s.date, p.code ?? `NEW:${p.name}`, p.sales] as [string, string, number]))
  return Response.json({ rows, days: reportDays(rows), products, productDates: [...fullDays], targets, dbReady, user: user ? { name: user.name, email: user.email } : null }, { headers: { 'Cache-Control': 'private, no-store' } })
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
