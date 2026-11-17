import { getSession } from '@/lib/tiktok/auth'
import { getReports } from '@/lib/stock/store'
import {canReadStock} from '@/lib/stock/read-access'
export const dynamic = 'force-dynamic'
export async function GET(request:Request) {
  if(!await canReadStock(request))return Response.json({error:'กรุณาเข้าสู่ระบบเพื่อดูข้อมูลสต็อก'},{status:401,headers:{'Cache-Control':'private, no-store'}})
  try {
    const [reports, session] = await Promise.all([getReports(), getSession()])
    return Response.json({ reports, user: session ? { name: session.name, email: session.email } : null }, { headers: { 'Cache-Control': 'no-store' } })
  } catch { return Response.json({ error: 'โหลดข้อมูลไม่สำเร็จ กรุณาลองอีกครั้ง' }, { status: 503 }) }
}
export async function POST() {
  return Response.json({ error: 'กรุณาบันทึกผ่านระบบพนักงาน BizDrive', url: 'https://bizdrive-attendance.vercel.app/stock' }, { status: 409 })
}
