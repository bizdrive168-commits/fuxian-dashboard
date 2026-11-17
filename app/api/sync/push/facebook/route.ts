import type { NextRequest } from 'next/server'
import { readStoredSnapshot } from '@/lib/facebook/snapshot'
import { syncReadAccess } from '@/lib/security/sync-read'

// สคริปต์ซิงก์บน Mac อ่าน snapshot เดิมกลับไป merge ค่าแอด — ต้องได้ของดิบที่เก็บไว้
// ห้ามได้ฉบับที่ผสมยอดจากระบบออเดอร์ (GET /api/facebook) ไม่งั้นยอดจะถูกเขียนวนกลับลง snapshot
export async function GET(request: NextRequest) {
  const denied = syncReadAccess(request.headers, process.env.SYNC_SECRET)
  if (denied) {
    return Response.json({ error: denied === 503 ? 'Sync is not configured' : 'Unauthorized' },
      { status: denied, headers: { 'Cache-Control': 'private, no-store' } })
  }
  try {
    return Response.json(await readStoredSnapshot(), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500, headers: { 'Cache-Control': 'private, no-store' } })
  }
}
