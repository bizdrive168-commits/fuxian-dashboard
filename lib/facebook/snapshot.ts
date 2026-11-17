import { prisma } from '@/lib/db/prisma'

/** snapshot วิเคราะห์แอด Facebook ล่าสุดตามที่เก็บไว้ (ดู sync/push type='fb_ads') — ไม่ผสมอะไรเพิ่ม */
export async function readStoredSnapshot(): Promise<{ snapshot: any; updatedAt?: unknown }> {
  const row = await prisma.syncLog.findFirst({
    where: { platform: 'facebook', dataType: 'fb_ads_snapshot' },
    orderBy: { createdAt: 'desc' },
  })
  if (!row?.syncStatus) return { snapshot: null }
  try { return { snapshot: JSON.parse(row.syncStatus), updatedAt: row.createdAt } } catch { return { snapshot: null } }
}
