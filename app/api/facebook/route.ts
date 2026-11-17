import { NextRequest } from 'next/server'
import { readStoredSnapshot } from '@/lib/facebook/snapshot'
import { loadOmsDaily, OMS_SALES_FROM } from '@/lib/targets/store'
import { thaiNow } from '@/lib/targets/model'
import { mergeOmsSales } from '@/lib/facebook/oms-sales'

// แท็บ Facebook ในหน้าแดชบอร์ด: snapshot + ยอดขายจริงจากระบบออเดอร์ (ดู lib/facebook/oms-sales.ts)
export async function GET(_req: NextRequest) {
  try {
    const { snapshot, updatedAt } = await readStoredSnapshot()
    if (!snapshot) return Response.json({ snapshot: null })
    const today = thaiNow().today
    const oms = await loadOmsDaily(OMS_SALES_FROM, today)
    if (!oms.available) return Response.json({ snapshot, updatedAt })
    const sales = new Map<string, number>()
    for (const [key, v] of oms.values) if (key.startsWith('facebook:')) sales.set(key.slice('facebook:'.length), v.sales)
    return Response.json({ snapshot: mergeOmsSales(snapshot, sales, OMS_SALES_FROM, today), updatedAt })
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 })
  }
}
