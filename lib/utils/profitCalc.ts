// Shopee fee rates — % ของราคาสินค้า จากรายงานการเงินจริงร้าน fuxianofficial ก.ค. 2026
// (ค่าคอม 58,168 / ค่าบริการ+โครงสร้างพื้นฐาน 39,071 / ธุรกรรม 17,883 / AMS 10,697 จากราคาสินค้า 452,910)
// รวมหักโดย Shopee ~27.78% + เงินคืนผู้ซื้อ 490 (0.11%) — ค่าจัดส่งสุทธิ −10 บาท ตัดทิ้งได้
// ถ้าโครงสร้างค่าธรรมเนียมเปลี่ยน อัปเดตจาก statement เดือนล่าสุด
export interface FeeRates {
  commission: number    // % ค่าคอมมิชชั่น Shopee
  service: number      // % ค่าบริการ (โปรแกรมส่งฟรี ฯลฯ) + ค่าโครงสร้างพื้นฐานแพลตฟอร์ม
  transaction: number  // % ค่าธุรกรรม payment
  affiliate: number    // % ค่าคอมมิชชั่น AMS (Affiliate)
  cogs: number         // % ต้นทุนสินค้า (ประมาณการ ไม่ได้มาจาก statement)
  /** % เงินคืน/ตีกลับ ของยอดขายก่อนหักคืน — จาก statement เดือนล่าสุด
   *  GMV ที่ sync เข้ามาเป็นยอดก่อนหักคืน ถ้าไม่หักตรงนี้กำไรจะสูงเกินจริง
   *  (TikTok คืนถึง 14.79% ในเดือน ก.ค. — ตัวนี้พลิกกำไรทั้งช่องได้เลย) */
  refund: number
  /** % ค่าธรรมเนียมวัดจากฐานไหนใน statement — ใช้เมื่อหักยอดยกเลิก "จริง" (ไม่ใช่ % ประมาณการ)
   *  'net'   = วัดจากราคาสินค้าของออเดอร์ที่ได้เงินจริง (Shopee / Lazada) → ออเดอร์ที่ยกเลิกไม่เสียค่าธรรมเนียม
   *  'gross' = วัดจากยอดรวมก่อนหักเงินคืน (TikTok — ฐานตรงกับ Compass) → ค่าธรรมเนียมยังคิดบน GMV เต็ม */
  feeBase: 'net' | 'gross'
}

export const DEFAULT_FEE_RATES: FeeRates = {
  commission: 12.84,
  service: 8.63,
  transaction: 3.95,
  affiliate: 2.36,
  cogs: 30,
  refund: 0.11,
  feeBase: 'net',
}

// Lazada fee rates — % ของยอดขาย จากรายงานการเงินจริงร้าน Fuxian (TH1JR35XOC) ก.ค. 2026
// (ค่าธรรมเนียมการขาย 5,267.07 / ชำระเงิน 1,224.30 / LazCoins 993.44+1,815.95 /
//  ขนส่งร้านจ่าย 643.00 / Premium Package 2,749.34 จากยอดรวมค่าสินค้า 39,680.89)
// รวมหักโดย Lazada ~31.99% — ไม่รวม "ค่าบริการโปรโมทสินค้า" (Sponsored 1,630.78 = 4.11%)
// เพราะ lazada-dashboard-sync ดึงค่าแอด Sponsored Max เข้า adSpend แยกอยู่แล้ว หักซ้ำไม่ได้
// ค่าเคลม/เงินคืนเดือนนี้ = 0.00 บาททุกวัน
export const LAZADA_FEE_RATES: FeeRates = {
  commission: 13.27,
  service: 8.55,    // Premium Package 6.93 + ค่าขนส่งร้านจ่าย 1.62
  transaction: 3.09,
  affiliate: 7.08,  // โปรแกรม LazCoins 2.50 + ส่วนลด LazCoins (การตลาด) 4.58
  cogs: 30,
  refund: 0,
  feeBase: 'net',
}

// TikTok fee rates — % ของยอดสินค้า จากรายงานธุรกิจจริง TikTok Shop เดือน ก.ค. 2026 (เต็มเดือน)
// (ค่าสั่งซื้อ 11,286.10 / คอมมิชชั่น 31,098.69 / แอฟฟิลิเอต 17,053.95+3,021.96 /
//  สนับสนุนการเติบโต 28,212.27 / คูปองไลฟ์คุ้ม 4,156.61 / คูปอง Xtra 732.36 /
//  โครงสร้างพื้นฐาน 408.74 / ขนส่งร้านจ่าย 76 จากยอดรวมค่าสินค้า 412,306)
// รวมหัก 96,046.68 = 23.29% ตรงกับยอด "ค่าธรรมเนียมทั้งหมด" ในรายงานเป๊ะ
// ฐานคือ GMV ก่อนหักเงินคืน (ตรงกับ Compass ที่ sync เข้า dashboard)
// ⚠️ เงินคืน 60,976.41 = 14.79% ของยอดสินค้า — เยอะที่สุดใน 3 ช่อง ต้องหักด้วยเสมอ
// ค่าแอด TikTok หักผ่าน GMV 85,505.05 อยู่ในรายงานส่วน "การปรับยอด" — ไม่นับซ้ำที่นี่
// เพราะ tiktok-dashboard-sync ดึงค่าแอดเข้า adSpend แยกแล้ว
export const TIKTOK_FEE_RATES: FeeRates = {
  commission: 7.54,
  service: 8.15,    // สนับสนุนการเติบโต 6.84 + คูปองไลฟ์คุ้ม 1.01 + Xtra 0.18 + โครงสร้างพื้นฐาน 0.10 + ขนส่ง 0.02
  transaction: 2.74,
  affiliate: 4.87,  // คอมมิชชั่นแอฟฟิลิเอต 4.14 + แอฟฟิลิเอตโฆษณาร้านค้า 0.73
  cogs: 30,
  refund: 14.79,
  feeBase: 'gross',
}

// ป้ายชื่อรายการหักของแต่ละแพลตฟอร์ม — slot เดียวกันแต่ชื่อค่าธรรมเนียมไม่เหมือนกัน
export interface FeeLabels {
  commission: string
  service: string
  transaction: string
  affiliate: string
}

export const SHOPEE_FEE_LABELS: FeeLabels = {
  commission: 'ค่าคอมมิชชั่น Shopee',
  service: 'ค่าบริการ (ส่งฟรี ฯลฯ)',
  transaction: 'ค่าธุรกรรม Payment',
  affiliate: 'ค่าคอมมิชชั่น AMS (AFF)',
}

export const LAZADA_FEE_LABELS: FeeLabels = {
  commission: 'ค่าธรรมเนียมการขาย Lazada',
  service: 'Premium Package + ค่าขนส่ง',
  transaction: 'ค่าธรรมเนียมชำระเงิน',
  affiliate: 'ส่วนลด/โปรแกรม LazCoins',
}

export const TIKTOK_FEE_LABELS: FeeLabels = {
  commission: 'ค่าคอมมิชชั่น TikTok Shop',
  service: 'ค่าสนับสนุนการเติบโต ฯลฯ',
  transaction: 'ค่าธรรมเนียมค่าสั่งซื้อ',
  affiliate: 'ค่าคอมแอฟฟิลิเอต',
}

/** สัดส่วนที่เหลือจาก GMV ก่อนจ่ายค่าโฆษณา (เป็นทศนิยม) — ใช้หาเพดานค่าแอด/จุดคุ้มทุน
 *  = 1 − เงินคืน − ต้นทุนสินค้า(บนยอดที่ขายได้จริง) − ค่าธรรมเนียม */
export function grossMarginRate(rates: FeeRates): number {
  const r = (rates.refund ?? 0) / 100
  const fees = (rates.commission + rates.service + rates.transaction + rates.affiliate) / 100
  return 1 - r - (1 - r) * (rates.cogs / 100) - fees
}

export function feeRatesFor(platform?: string): FeeRates {
  if (platform === 'lazada') return LAZADA_FEE_RATES
  if (platform === 'tiktok') return TIKTOK_FEE_RATES
  return DEFAULT_FEE_RATES
}

export function feeLabelsFor(platform?: string): FeeLabels {
  if (platform === 'lazada') return LAZADA_FEE_LABELS
  if (platform === 'tiktok') return TIKTOK_FEE_LABELS
  return SHOPEE_FEE_LABELS
}

// ที่มาของ % ในแต่ละช่องทาง — โชว์ใต้ตาราง fee legend
export function feeNoteFor(platform?: string): string {
  if (platform === 'lazada')
    return '% ค่าธรรมเนียม Lazada อิงจากรายงานการเงินจริงเดือน ก.ค. 2026 (รวมหัก ~32.0% ของยอดขาย · เงินคืน 0% เดือนนี้ — ค่าแอด Sponsored แยกอยู่ใน "ค่าโฆษณา" แล้ว)'
  if (platform === 'tiktok')
    return '% ค่าธรรมเนียม TikTok อิงจากรายงานธุรกิจจริงเดือน ก.ค. 2026 เต็มเดือน (รวมหัก ~23.3% ของยอดขาย + เงินคืนอีก 14.8% ซึ่งสูงที่สุดใน 3 ช่อง — ค่าแอดแยกอยู่ใน "ค่าโฆษณา")'
  if (platform === 'all')
    return '% ค่าธรรมเนียมคิดแยกรายช่องจาก statement เดือน ก.ค. 2026 แล้วค่อยบวกกัน (Shopee 27.8% · Lazada 32.0% · TikTok 23.3% + เงินคืน 14.8%)'
  return '% ค่าธรรมเนียม Shopee อิงจากรายงานการเงินจริงเดือน ก.ค. 2026 (รวมหัก ~27.8% ของยอดขาย · เงินคืน 0.11%)'
}

export interface ProfitBreakdown {
  gmv: number
  refundAmount: number   // เงินคืน/ตีกลับ ที่หักออกจาก GMV แล้ว
  netSales: number       // gmv − refundAmount = ยอดที่เก็บเงินได้จริง
  cogsAmount: number
  affiliateAmount: number
  commissionAmount: number
  serviceAmount: number
  transactionAmount: number
  adSpend: number
  totalDeductions: number
  netProfit: number
  netProfitMargin: number  // %
  grossMarginBeforeAds: number  // % (before ad spend)
  roasOnProfit: number  // net profit / ad spend
}

/** actualRefund = ยอดยกเลิก/คืนเงิน "จริง" ของช่วงนั้น (จาก cancel-sync) — ถ้าส่งมาใช้แทน % ประมาณการจาก statement
 *  ไม่ส่ง (undefined) = ยังไม่มีข้อมูลยกเลิกจริง ใช้ % ประมาณการตามเดิม */
export function calcProfit(gmv: number, adSpend: number, rates: FeeRates = DEFAULT_FEE_RATES, actualRefund?: number): ProfitBreakdown {
  // GMV ที่ sync เข้ามาเป็นยอดก่อนหักเงินคืน (Shopee paid_gmv / TikTok Compass / Lazada payAmount)
  // ต้นทุนสินค้าคิดบนของที่ขายจริง เพราะของที่ถูกยกเลิก/ตีกลับได้คืนเข้าสต๊อก
  const useActual = typeof actualRefund === 'number' && Number.isFinite(actualRefund)
  const refundAmount = useActual ? Math.min(Math.max(actualRefund!, 0), Math.max(gmv, 0)) : gmv * ((rates.refund ?? 0) / 100)
  const netSales = gmv - refundAmount
  // ฐานค่าธรรมเนียม: ใช้ยอดจริงและ statement วัดจากออเดอร์ที่ได้เงิน → คิดบนยอดหลังหักยกเลิก · นอกนั้นคิดบน GMV ตามเดิม
  const feeBase = useActual && rates.feeBase === 'net' ? netSales : gmv

  const cogsAmount = netSales * (rates.cogs / 100)
  const affiliateAmount = feeBase * (rates.affiliate / 100)
  const commissionAmount = feeBase * (rates.commission / 100)
  const serviceAmount = feeBase * (rates.service / 100)
  const transactionAmount = feeBase * (rates.transaction / 100)
  const totalDeductions = refundAmount + cogsAmount + affiliateAmount + commissionAmount + serviceAmount + transactionAmount + adSpend
  const netProfit = gmv - totalDeductions
  const netProfitMargin = gmv > 0 ? (netProfit / gmv) * 100 : 0
  const grossBeforeAds = netProfit + adSpend
  const grossMarginBeforeAds = gmv > 0 ? (grossBeforeAds / gmv) * 100 : 0
  const roasOnProfit = adSpend > 0 ? netProfit / adSpend : 0

  return {
    gmv,
    refundAmount,
    netSales,
    cogsAmount,
    affiliateAmount,
    commissionAmount,
    serviceAmount,
    transactionAmount,
    adSpend,
    totalDeductions,
    netProfit,
    netProfitMargin,
    grossMarginBeforeAds,
    roasOnProfit,
  }
}

/** รวมกำไรข้ามช่องทาง — ต้องคิดแยกเรตต่อช่องก่อนค่อยบวก
 *  บวก GMV ทุกช่องแล้วค่อยคูณ % เดียวไม่ได้ เพราะ Shopee หัก 27.25% / Lazada 30.98% / TikTok 24.10% */
export function calcProfitAcrossPlatforms(
  rows: { gmv: number; adSpend: number; platform?: string; refund?: number | null }[]
): ProfitBreakdown {
  // refund = ยอดยกเลิกจริงของแถวนั้น · null/undefined = ช่องนั้นยังไม่มีข้อมูลยกเลิกจริง → ทั้งช่องใช้ % ประมาณการ
  const byPlatform = new Map<string, { gmv: number; adSpend: number; refund: number; hasRefund: boolean }>()
  for (const r of rows) {
    const key = r.platform ?? 'shopee'
    const cur = byPlatform.get(key) ?? { gmv: 0, adSpend: 0, refund: 0, hasRefund: false }
    cur.gmv += r.gmv ?? 0
    cur.adSpend += r.adSpend ?? 0
    if (typeof r.refund === 'number') { cur.refund += r.refund; cur.hasRefund = true }
    byPlatform.set(key, cur)
  }

  const parts = [...byPlatform.entries()].map(([p, v]) => calcProfit(v.gmv, v.adSpend, feeRatesFor(p), v.hasRefund ? v.refund : undefined))
  const sum = (pick: (b: ProfitBreakdown) => number) => parts.reduce((s, b) => s + pick(b), 0)

  const gmv = sum(b => b.gmv)
  const netProfit = sum(b => b.netProfit)
  const adSpend = sum(b => b.adSpend)
  const grossBeforeAds = netProfit + adSpend

  return {
    gmv,
    refundAmount: sum(b => b.refundAmount),
    netSales: sum(b => b.netSales),
    cogsAmount: sum(b => b.cogsAmount),
    affiliateAmount: sum(b => b.affiliateAmount),
    commissionAmount: sum(b => b.commissionAmount),
    serviceAmount: sum(b => b.serviceAmount),
    transactionAmount: sum(b => b.transactionAmount),
    adSpend,
    totalDeductions: sum(b => b.totalDeductions),
    netProfit,
    netProfitMargin: gmv > 0 ? (netProfit / gmv) * 100 : 0,
    grossMarginBeforeAds: gmv > 0 ? (grossBeforeAds / gmv) * 100 : 0,
    roasOnProfit: adSpend > 0 ? netProfit / adSpend : 0,
  }
}

export function calcProfitFromDailyData(
  dailyData: { gmv: number; adSpend: number }[],
  rates: FeeRates = DEFAULT_FEE_RATES
): ProfitBreakdown[] {
  return dailyData.map(d => calcProfit(d.gmv, d.adSpend, rates))
}
