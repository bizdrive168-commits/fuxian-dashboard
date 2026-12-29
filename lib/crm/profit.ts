import { CRM_COGS_PCT } from '../utils/ownCogs'

export { CRM_COGS_PCT }
/** เหลือหลังต้นทุน = ยอดขาย CRM − ต้นทุน (ไม่มีของแถม/ค่าแอด/เงินเดือนทีมในสูตรนี้) */
export function crmLeft(sales: number) {
  const cogs = sales * CRM_COGS_PCT / 100
  return { sales, cogs, left: sales - cogs }
}
