import type { DayRow } from '@/lib/targets/model'
import { OWN_COGS_PCT, OWN_GIFT_PCT } from '@/lib/utils/ownCogs'

export const LINE_COGS_PCT = OWN_COGS_PCT
export const LINE_GIFT_PCT = OWN_GIFT_PCT
/** ค่าใช้จ่าย LINE ต่อเดือน (บาท) เจ้าของกำหนด 29 ธ.ค. 69 — เฉลี่ยลงรายวันตามจำนวนวันของเดือนนั้น เลือกช่วงไหนก็หักตามสัดส่วน */
export const LINE_MONTHLY_EXPENSE = 18000

export function lineDailyExpense(date: string) {
  const [y, m] = date.split('-').map(Number)
  return LINE_MONTHLY_EXPENSE / new Date(Date.UTC(y, m, 0)).getUTCDate()
}

/** สรุปยอด LINE จากแถวรายวันของ /api/targets · null = ไม่มีข้อมูลวันนั้น (ไม่ใช่ขายได้ 0) · วันล่าสุดอยู่บน */
export function lineSummary(rows: DayRow[], today: string) {
  const inRange = rows.filter(r => r.date <= today)
  const days = inRange
    .map(r => {
      const sales = r.actual.line ?? null
      const cogs = sales != null ? sales * LINE_COGS_PCT / 100 : null
      const gift = sales != null ? sales * LINE_GIFT_PCT / 100 : null
      const expense = sales != null ? lineDailyExpense(r.date) : null
      return { date: r.date, sales, orders: r.orders.line ?? null, cogs, gift, expense, left: sales != null ? sales - cogs! - gift! - expense! : null }
    })
    .reverse()
  const known = days.filter(d => d.sales != null)
  const sales = known.reduce((a, d) => a + d.sales!, 0)
  // ชีตบางวันมียอดแต่ไม่มีจำนวนออเดอร์ → เฉลี่ยต่อออเดอร์คิดเฉพาะวันที่มีทั้งสองค่า ไม่งั้นเฉลี่ยจะสูงเกินจริง
  const counted = known.filter(d => d.orders != null)
  const orders = counted.length ? counted.reduce((a, d) => a + d.orders!, 0) : null
  const cogs = sales * LINE_COGS_PCT / 100
  const gift = sales * LINE_GIFT_PCT / 100
  // หักเฉพาะวันที่มีข้อมูลยอด ให้ผลรวมตรงกับตารางรายวัน
  const expense = known.reduce((a, d) => a + d.expense!, 0)
  return {
    days, sales, orders, cogs, gift, expense, left: sales - cogs - gift - expense,
    aov: orders ? counted.reduce((a, d) => a + d.sales!, 0) / orders : null,
    knownDays: known.length,
    soldDays: known.filter(d => d.sales! > 0).length,
    target: inRange.reduce((a, r) => a + (r.target.line ?? 0), 0),
  }
}
