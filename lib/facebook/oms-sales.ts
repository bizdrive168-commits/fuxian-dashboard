// ยอดขาย Facebook จริงสำหรับแท็บ Facebook ในหน้าแดชบอร์ดหลัก
// เดิมมาจากบอทอ่านข้อความสรุปยอดในกลุ่ม Telegram — ไม่มีใครโพสต์สรุปตั้งแต่ 22 ก.ค. 69 แท็บจึงไม่มียอดขายจริงเลย
// ตั้งแต่ OMS_SALES_FROM ใช้ยอดออเดอร์เพจ FB จากระบบออเดอร์ (fuxian-orders) แทน — ชุดเดียวกับหน้าเป้ายอดขาย
// รวมตอนอ่านเท่านั้น ไม่เขียนทับ snapshot ที่เก็บไว้ (สคริปต์ซิงก์บน Mac อ่าน snapshot ดิบกลับไป merge ต่อ)
import { dateRange } from '@/lib/targets/model'

const EMPTY_AD_DAY = { spend: 0, purchases: 0, adRevenue: 0, messaging: 0, impressions: 0, clicks: 0, reach: 0, linkClicks: 0, videoViews: 0, engagement: 0, landingViews: 0, addToCart: 0, checkout: 0 }

export interface OmsSalesSource { kind: 'oms'; from: string; through: string }

/** ใส่ยอดจากระบบออเดอร์ลงทุกวันตั้งแต่ from ถึง today (วันที่ไม่มีออเดอร์ = ขายได้ 0 จริง) */
export function mergeOmsSales(snapshot: any, sales: Map<string, number>, from: string, today: string) {
  if (!snapshot || typeof snapshot !== 'object' || from > today) return snapshot
  const daily: any[] = Array.isArray(snapshot.daily) ? snapshot.daily.map((d: any) => ({ ...d })) : []
  const byDate = new Map(daily.map(d => [d.date, d]))
  const salesDays = new Set<string>(Array.isArray(snapshot.salesDays) ? snapshot.salesDays : [])
  for (const date of dateRange(from, today)) {
    let row = byDate.get(date)
    if (!row) { row = { date, ...EMPTY_AD_DAY, sales: 0 }; daily.push(row); byDate.set(date, row) }
    row.sales = sales.get(date) ?? 0
    salesDays.add(date)
  }
  daily.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const days = [...salesDays].sort()
  const fbTotalAllTime = Math.round(daily.filter(d => salesDays.has(d.date)).reduce((s, d) => s + (Number(d.sales) || 0), 0) * 100) / 100
  const salesSource: OmsSalesSource = { kind: 'oms', from, through: today }
  return { ...snapshot, daily, salesDays: days, fbTotalAllTime, salesSource }
}
