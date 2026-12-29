import type { DayRow } from '@/lib/targets/model'
import { OWN_COGS_PCT } from '@/lib/utils/ownCogs'

export const LINE_COGS_PCT = OWN_COGS_PCT

/** สรุปยอด LINE จากแถวรายวันของ /api/targets · null = ไม่มีข้อมูลวันนั้น (ไม่ใช่ขายได้ 0) · วันล่าสุดอยู่บน */
export function lineSummary(rows: DayRow[], today: string) {
  const inRange = rows.filter(r => r.date <= today)
  const days = inRange
    .map(r => ({ date: r.date, sales: r.actual.line ?? null, orders: r.orders.line ?? null }))
    .reverse()
  const known = days.filter(d => d.sales != null)
  const sales = known.reduce((a, d) => a + d.sales!, 0)
  // ชีตบางวันมียอดแต่ไม่มีจำนวนออเดอร์ → เฉลี่ยต่อออเดอร์คิดเฉพาะวันที่มีทั้งสองค่า ไม่งั้นเฉลี่ยจะสูงเกินจริง
  const counted = known.filter(d => d.orders != null)
  const orders = counted.length ? counted.reduce((a, d) => a + d.orders!, 0) : null
  const cogs = sales * LINE_COGS_PCT / 100
  return {
    days, sales, orders, cogs, left: sales - cogs,
    aov: orders ? counted.reduce((a, d) => a + d.sales!, 0) / orders : null,
    knownDays: known.length,
    soldDays: known.filter(d => d.sales! > 0).length,
    target: inRange.reduce((a, r) => a + (r.target.line ?? 0), 0),
  }
}
