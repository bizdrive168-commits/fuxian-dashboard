import { CRM_COGS_PCT } from '../utils/ownCogs'

export { CRM_COGS_PCT }
/** เหลือหลังต้นทุน = ยอดขาย CRM − ต้นทุน (75% รวมของแถมและค่าใช้จ่ายทั้งหมดแล้ว ไม่หักอะไรเพิ่ม) */
export function crmLeft(sales: number) {
  const cogs = sales * CRM_COGS_PCT / 100
  return { sales, cogs, left: sales - cogs }
}
