import { getSalesEmployee } from '@/lib/daily-ads/employee-session'
import { salesMonth, saveSalesEdit, importSalesBaseline, retrySheetJobs } from '@/lib/daily-ads/store'
import { after } from 'next/server'
import { flushSheetSync } from '@/lib/daily-ads/sheet-sync'
import { validateEdit, validMonth, InputError, ConflictError } from '@/lib/daily-ads/entries'
import { readDailyAds } from '@/lib/daily-ads/source'

export const runtime = 'nodejs'
export const maxDuration = 60
export async function GET(req: Request) {
  try {
    const month = validMonth(new URL(req.url).searchParams.get('month'))
    const [data, user] = await Promise.all([salesMonth(month), getSalesEmployee()])
    return Response.json({ ...data, user: user ? { name: user.name, email: user.email, authSource: 'bizdrive' } : null }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (e) { return Response.json({ error: e instanceof InputError ? e.message : 'โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่' }, { status: e instanceof InputError ? 400 : 503 }) }
}
export async function POST(req: Request) {
  if (req.headers.get('origin') !== new URL(req.url).origin) return Response.json({ error: 'คำขอไม่ถูกต้อง' }, { status: 403 })
  try {
    const user = await getSalesEmployee()
    if (!user) return Response.json({ error: 'กรุณาเข้าสู่ระบบพนักงาน BizDrive ก่อนบันทึก' }, { status: 401 })
    const actor = `${user.name} (${user.email})`
    const body = await req.json()
    if (body.kind === 'sync') {
      const month = validMonth(body.month)
      await retrySheetJobs(month)
      after(async () => { await flushSheetSync(1, { month }) })
      return Response.json({ success: true, sheetSync: 'pending' })
    }
    if (body.kind === 'import') {
      const report = await readDailyAds()
      await importSalesBaseline(report, actor)
      return Response.json({ success: true, month: report.month })
    }
    const edit = validateEdit(body)
    const result = await saveSalesEdit(edit, actor)
    after(async () => { await flushSheetSync(1, { kind: edit.kind, key: edit.key }) })
    return Response.json({ success: true, ...result, sheetSync: 'pending' })
  } catch (e) {
    const status = e instanceof InputError || e instanceof SyntaxError ? 422 : e instanceof ConflictError ? 409 : 503
    return Response.json({ error: status === 503 ? 'บันทึกไม่สำเร็จ กรุณาลองใหม่' : e instanceof Error ? e.message : 'ข้อมูลไม่ถูกต้อง' }, { status })
  }
}
