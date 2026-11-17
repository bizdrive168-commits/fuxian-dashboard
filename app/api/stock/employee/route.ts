import { verifyEmployeeSignature } from '@/lib/stock/employee-bridge'
import { saveReport, saveMovement } from '@/lib/stock/store'
export async function POST(request: Request) {
  const secret = process.env.BIZDRIVE_STOCK_BRIDGE_SECRET || ''
  if (secret.length < 32) return Response.json({ error: 'การเชื่อมต่อระบบพนักงานยังไม่พร้อม' }, { status: 503 })
  const raw = await request.text()
  if (raw.length > 3500000) return Response.json({ error: 'ข้อมูลเกินขนาดที่กำหนด' }, { status: 413 })
  if (!verifyEmployeeSignature(raw, request.headers.get('x-bizdrive-timestamp') || '', request.headers.get('x-bizdrive-signature') || '', secret)) return Response.json({ error: 'ไม่อนุญาตให้บันทึกข้อมูล' }, { status: 401 })
  try {
    const body = JSON.parse(raw)
    const employee = body.employee
    if (!employee || typeof employee.name !== 'string' || !employee.name.trim() || employee.name.length > 254 || typeof employee.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(employee.email) || employee.email.length > 254 || typeof employee.userId !== 'string' || !employee.userId || employee.userId.length > 254) return Response.json({ error: 'ข้อมูลพนักงานไม่ถูกต้อง' }, { status: 400 })
    if (body.report?.action != null && !['inbound', 'outbound', 'count'].includes(body.report.action)) return Response.json({ error: 'ประเภทรายการไม่ถูกต้อง' }, { status: 400 })
    const save = ['inbound', 'outbound'].includes(body.report?.action) ? saveMovement : saveReport
    const report = await save(body.report, employee.name, { actorEmail: employee.email, actorUserId: employee.userId, authSource: 'bizdrive' })
    return Response.json({ report }, { status: 201 })
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    const known = /กรุณา|ข้อมูล|วันที่|ยอดนับ|รูปต้อง|มีรายการใหม่|สินค้า|คงเหลือ|จำนวน|รหัส|รายการ|ยอดคงเหลือ|ประเภทรายการ/.test(message)
    return Response.json({ error: known ? message : 'บันทึกไม่สำเร็จ กรุณาลองใหม่' }, { status: known ? 409 : 500 })
  }
}
