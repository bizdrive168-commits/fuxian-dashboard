import { calcProfit, DEFAULT_FEE_RATES, type FeeRates } from './profitCalc'

export type InsightLevel = 'good' | 'warning' | 'bad' | 'info'

export interface Insight {
  id: string
  title: string
  shopeeShows: string       // สิ่งที่ Shopee แสดง
  weShow: string            // สิ่งที่เราคำนวณเพิ่ม
  value: string             // ค่าตัวเลขหลัก
  level: InsightLevel
  badge: string             // ดี / ระวัง / แย่ / ข้อมูล
  explanation: string       // อธิบายว่าทำไม
  recommendation: string    // คำแนะนำ
  subMetrics?: { label: string; value: string; color?: string }[]
}

export interface InsightReport {
  score: number             // 0-100 overall health
  scoreLabel: string
  scoreColor: string
  breakEvenRoas: number
  insights: Insight[]
  hiddenCosts: { label: string; amount: number; pct: number }[]
  shopeeBlindSpots: string[]
}

// Break-even ROAS = 1 / gross_margin_before_ads
// gross_margin = 1 - cogs% - aff% - commission% - service% - transaction%
export function calcBreakEvenRoas(rates: FeeRates = DEFAULT_FEE_RATES): number {
  const totalPct = (rates.cogs + rates.affiliate + rates.commission + rates.service + rates.transaction) / 100
  const grossMargin = 1 - totalPct
  return grossMargin > 0 ? 1 / grossMargin : Infinity
}

export function generateInsights(
  kpis: any,
  products: any[],
  rates: FeeRates = DEFAULT_FEE_RATES
): InsightReport {
  if (!kpis) return { score: 0, scoreLabel: 'ไม่มีข้อมูล', scoreColor: '#6b7280', breakEvenRoas: 0, insights: [], hiddenCosts: [], shopeeBlindSpots: [] }

  const profit = calcProfit(kpis.gmv, kpis.adSpend, rates)
  const breakEvenRoas = calcBreakEvenRoas(rates)
  const insights: Insight[] = []
  let scorePoints = 0
  let maxPoints = 0

  // ──────────────────────────────────────────────────────
  // 1. Break-even ROAS vs Actual ROAS
  // ──────────────────────────────────────────────────────
  maxPoints += 20
  const roasAboveBreakeven = kpis.roas >= breakEvenRoas
  const roasLevel: InsightLevel = kpis.roas >= breakEvenRoas * 1.5 ? 'good' : kpis.roas >= breakEvenRoas ? 'warning' : 'bad'
  scorePoints += roasLevel === 'good' ? 20 : roasLevel === 'warning' ? 10 : 0
  insights.push({
    id: 'breakeven_roas',
    title: 'Break-even ROAS',
    shopeeShows: 'ROAS = GMV ÷ ค่าโฆษณา (ไม่รู้ว่ากำไรหรือขาดทุน)',
    weShow: `Break-even ROAS = ${breakEvenRoas.toFixed(2)}x — ต่ำกว่านี้คือขาดทุนแน่นอน`,
    value: `${kpis.roas.toFixed(2)}x`,
    level: roasLevel,
    badge: roasLevel === 'good' ? 'ดี' : roasLevel === 'warning' ? 'เส้นขอบ' : 'ขาดทุน',
    explanation: roasAboveBreakeven
      ? `ROAS ${kpis.roas.toFixed(2)}x อยู่เหนือ break-even (${breakEvenRoas.toFixed(2)}x) — โฆษณากำลังสร้างกำไร`
      : `ROAS ${kpis.roas.toFixed(2)}x ต่ำกว่า break-even (${breakEvenRoas.toFixed(2)}x) — ทุกบาทที่ยิงโฆษณากำลังทำให้ขาดทุนสุทธิ แม้ GMV จะดูดี`,
    recommendation: roasAboveBreakeven
      ? roasLevel === 'good'
        ? 'เพิ่ม budget แคมเปญที่ประสิทธิภาพสูง ลด budget แคมเปญที่ต่ำกว่า break-even'
        : 'ยังอยู่ในแดนกำไร แต่ margin บาง — ลองลด CPC หรือ optimize targeting เพื่อเพิ่มระยะห่างจาก break-even'
      : 'หยุดหรือลด budget แคมเปญที่ ROAS ต่ำกว่า ' + breakEvenRoas.toFixed(1) + 'x ทันที หรือขึ้นราคาสินค้าเพื่อเพิ่ม margin',
    subMetrics: [
      { label: 'ROAS ปัจจุบัน', value: `${kpis.roas.toFixed(2)}x`, color: roasLevel === 'good' ? '#22c55e' : roasLevel === 'warning' ? '#eab308' : '#ef4444' },
      { label: 'Break-even ROAS', value: `${breakEvenRoas.toFixed(2)}x`, color: '#6b7280' },
      { label: 'Profit ROAS', value: profit.adSpend > 0 ? `${profit.roasOnProfit.toFixed(2)}x` : '∞', color: profit.netProfit >= 0 ? '#22c55e' : '#ef4444' },
    ],
  })

  // ──────────────────────────────────────────────────────
  // 2. Profit Margin
  // ──────────────────────────────────────────────────────
  maxPoints += 20
  const marginLevel: InsightLevel = profit.netProfitMargin >= 15 ? 'good' : profit.netProfitMargin >= 5 ? 'warning' : 'bad'
  scorePoints += marginLevel === 'good' ? 20 : marginLevel === 'warning' ? 10 : 0
  insights.push({
    id: 'profit_margin',
    title: 'กำไรสุทธิที่แท้จริง',
    shopeeShows: 'แสดง "ยอดขาย" หรือ Net Sales — ไม่หักต้นทุนสินค้าและ AFF',
    weShow: `กำไรสุทธิหลังหัก COGS + Commission + ค่าบริการ + Payment + AFF + Ads ทั้งหมด`,
    value: `${profit.netProfitMargin.toFixed(1)}%`,
    level: marginLevel,
    badge: marginLevel === 'good' ? 'ดี' : marginLevel === 'warning' ? 'บาง' : 'แย่',
    explanation: marginLevel === 'good'
      ? `กำไรสุทธิ ${profit.netProfitMargin.toFixed(1)}% ถือว่าดีสำหรับ e-commerce — ทุก ฿100 ขาย ได้กำไร ฿${profit.netProfitMargin.toFixed(0)}`
      : marginLevel === 'warning'
        ? `กำไรสุทธิ ${profit.netProfitMargin.toFixed(1)}% บาง — เล็กน้อย แต่ยังเป็นบวก ความเสี่ยงสูงถ้า Ads สูงขึ้นหรือ AFF เปลี่ยน`
        : profit.netProfitMargin < 0
          ? `ขาดทุนสุทธิ ${Math.abs(profit.netProfitMargin).toFixed(1)}% — ทุก ฿100 ขายได้กำลังเสีย ฿${Math.abs(profit.netProfitMargin).toFixed(0)} ออกไป`
          : `กำไรต่ำมาก — เสี่ยงขาดทุนถ้าค่าใช้จ่ายใดเพิ่มขึ้น`,
    recommendation: marginLevel === 'bad'
      ? 'ตรวจสอบ 3 จุด: (1) ต้นทุนสินค้าจริงเกิน 30% หรือไม่ (2) ลด AFF rate หรือหยุด AFF ชั่วคราว (3) ขึ้นราคาสินค้า 5-10%'
      : marginLevel === 'warning'
        ? 'เพิ่ม margin โดย: หาซื้อ stock ราคาดีกว่า หรือ upsell สินค้า bundle เพื่อเพิ่ม AOV'
        : 'รักษา margin ไว้ และหาโอกาสเพิ่ม AOV (Average Order Value) ด้วย bundle deals',
    subMetrics: [
      { label: 'Gross Margin (ก่อน Ads)', value: `${profit.grossMarginBeforeAds.toFixed(1)}%`, color: '#eab308' },
      { label: 'Net Profit Margin', value: `${profit.netProfitMargin.toFixed(1)}%`, color: marginLevel === 'good' ? '#22c55e' : marginLevel === 'warning' ? '#eab308' : '#ef4444' },
      { label: 'กำไรสุทธิ (บาท)', value: `฿${Math.round(profit.netProfit).toLocaleString('th-TH')}`, color: profit.netProfit >= 0 ? '#22c55e' : '#ef4444' },
    ],
  })

  // ──────────────────────────────────────────────────────
  // 3. AFF Cost Impact
  // ──────────────────────────────────────────────────────
  maxPoints += 15
  const affPct = kpis.gmv > 0 ? (profit.affiliateAmount / kpis.gmv) * 100 : 0
  const affLevel: InsightLevel = affPct <= 8 ? 'good' : affPct <= 12 ? 'warning' : 'bad'
  scorePoints += affLevel === 'good' ? 15 : affLevel === 'warning' ? 7 : 0
  insights.push({
    id: 'aff_cost',
    title: 'ต้นทุน Affiliate (AFF)',
    shopeeShows: 'แสดงแค่จำนวน orders ที่มาจาก Affiliate — ไม่แสดงค่าใช้จ่ายจริง',
    weShow: `AFF cost ทั้งหมด = ${affPct.toFixed(1)}% ของ GMV`,
    value: `฿${Math.round(profit.affiliateAmount).toLocaleString('th-TH')}`,
    level: affLevel,
    badge: affLevel === 'good' ? 'ควบคุมได้' : affLevel === 'warning' ? 'สังเกต' : 'สูงมาก',
    explanation: `ค่า AFF ${affPct.toFixed(1)}% ของ GMV คิดเป็น ฿${Math.round(profit.affiliateAmount).toLocaleString('th-TH')} — ${affLevel === 'good' ? 'อยู่ในระดับที่บริหารได้' : affLevel === 'warning' ? 'เริ่มกินกำไรมาก ควรตรวจสอบ' : 'สูงเกินไป กำลังทำให้ margin หด'}`,
    recommendation: affLevel === 'bad'
      ? 'ลด AFF rate ลง 1-2% หรือใช้ Targeted AFF แทน Mass AFF — เลือก publisher ที่ conversion rate สูงเท่านั้น'
      : affLevel === 'warning'
        ? 'ติดตาม conversion rate ของ AFF แต่ละ publisher — ตัด publisher ที่ bring แต่ quantity ไม่มี quality'
        : 'AFF กำลังทำงานได้ดี รักษา rate ไว้และเพิ่ม budget ให้ publisher ที่ performance ดี',
    subMetrics: [
      { label: 'AFF Rate ที่ตั้ง', value: `${rates.affiliate}%`, color: '#6b7280' },
      { label: 'ค่า AFF (บาท)', value: `฿${Math.round(profit.affiliateAmount).toLocaleString('th-TH')}`, color: '#f97316' },
      { label: '% ของ GMV จริง', value: `${affPct.toFixed(1)}%`, color: affLevel === 'good' ? '#22c55e' : '#f97316' },
    ],
  })

  // ──────────────────────────────────────────────────────
  // 4. Cancel Rate Impact
  // ──────────────────────────────────────────────────────
  maxPoints += 15
  const cancelRate = kpis.cancelRate ?? (kpis.orders > 0 ? (kpis.cancelledOrders / kpis.orders) * 100 : 0)
  const cancelLevel: InsightLevel = cancelRate <= 3 ? 'good' : cancelRate <= 8 ? 'warning' : 'bad'
  scorePoints += cancelLevel === 'good' ? 15 : cancelLevel === 'warning' ? 7 : 0
  const lostRevenue = kpis.averageOrderValue * kpis.cancelledOrders
  insights.push({
    id: 'cancel_rate',
    title: 'ออเดอร์ที่ยกเลิก (Hidden Cost)',
    shopeeShows: 'แสดงจำนวนออเดอร์ยกเลิก — ไม่บอกว่าเสียค่าใช้จ่ายอะไรบ้าง',
    weShow: `ออเดอร์ยกเลิก ${cancelRate.toFixed(1)}% กิน margin ผ่านค่าแพ็กของ + เวลาจัดการ`,
    value: `${cancelRate.toFixed(1)}%`,
    level: cancelLevel,
    badge: cancelLevel === 'good' ? 'ดี' : cancelLevel === 'warning' ? 'ระวัง' : 'สูงมาก',
    explanation: cancelLevel === 'good'
      ? `Cancel rate ${cancelRate.toFixed(1)}% อยู่ในระดับดี — ลูกค้าตัดสินใจซื้อมั่นใจ`
      : `Cancel rate ${cancelRate.toFixed(1)}% สูง — ออเดอร์ยกเลิก ${kpis.cancelledOrders} รายทำให้เสียรายได้ประมาณ ฿${Math.round(lostRevenue).toLocaleString('th-TH')} และเสียเวลาจัดการ`,
    recommendation: cancelLevel === 'bad'
      ? 'วิเคราะห์เหตุผลยกเลิก: (1) รูปสินค้าไม่ตรงจริง → แก้รูป (2) ราคาถูกกว่าที่อื่น → ปรับราคา (3) ส่งช้า → เพิ่มสต็อก'
      : cancelLevel === 'warning'
        ? 'ดูรีวิวและ Q&A ว่ามีคำถามซ้ำๆ ไหม — ข้อมูลสินค้าไม่ครบอาจทำให้ลูกค้าเปลี่ยนใจ'
        : 'Cancel rate ดีมาก รักษาระดับนี้ด้วยการส่งเร็วและตอบ chat ไว',
    subMetrics: [
      { label: 'ออเดอร์ยกเลิก', value: `${kpis.cancelledOrders?.toLocaleString('th-TH') ?? 0} ราย`, color: '#ef4444' },
      { label: 'รายได้ที่หายไป (est.)', value: `฿${Math.round(lostRevenue).toLocaleString('th-TH')}`, color: '#ef4444' },
      { label: 'Cancel Rate', value: `${cancelRate.toFixed(1)}%`, color: cancelLevel === 'good' ? '#22c55e' : '#ef4444' },
    ],
  })

  // ──────────────────────────────────────────────────────
  // 5. Ads Efficiency (Ad-to-GMV ratio)
  // ──────────────────────────────────────────────────────
  maxPoints += 15
  const adRatio = kpis.gmv > 0 ? (kpis.adSpend / kpis.gmv) * 100 : 0
  const adLevel: InsightLevel = adRatio <= 10 ? 'good' : adRatio <= 20 ? 'warning' : 'bad'
  scorePoints += adLevel === 'good' ? 15 : adLevel === 'warning' ? 7 : 0
  insights.push({
    id: 'ad_efficiency',
    title: 'สัดส่วนค่าโฆษณาต่อ GMV',
    shopeeShows: 'แสดง ROAS = GMV/Spend — ไม่บอกว่าสัดส่วนโฆษณาต่อยอดขายเหมาะสมไหม',
    weShow: `ค่าโฆษณา ${adRatio.toFixed(1)}% ของ GMV — ต้องไม่เกิน ${(profit.grossMarginBeforeAds).toFixed(0)}% (gross margin ก่อน Ads)`,
    value: `${adRatio.toFixed(1)}%`,
    level: adLevel,
    badge: adLevel === 'good' ? 'ประหยัด' : adLevel === 'warning' ? 'ระวัง' : 'แพงเกิน',
    explanation: `Gross margin ก่อน Ads = ${profit.grossMarginBeforeAds.toFixed(1)}% — ถ้าค่าโฆษณา > ${profit.grossMarginBeforeAds.toFixed(1)}% ของ GMV จะขาดทุน. ปัจจุบันอยู่ที่ ${adRatio.toFixed(1)}% ${adLevel === 'good' ? '→ ยังมีกำไรเหลือ' : adLevel === 'warning' ? '→ margin เหลือน้อย' : '→ กำลังขาดทุน'}`,
    recommendation: adLevel === 'bad'
      ? `ลด ad spend ทันที หรือขึ้นราคาสินค้าเพื่อเพิ่ม gross margin ให้สูงกว่า ${adRatio.toFixed(0)}%`
      : adLevel === 'warning'
        ? 'Optimize แคมเปญ: pause keyword ที่ CPC สูงแต่ conversion ต่ำ, focus keyword ที่ ROAS > ' + breakEvenRoas.toFixed(1) + 'x'
        : 'Ads ทำงานมีประสิทธิภาพ — ลองเพิ่ม budget ดูว่า ROAS ยังรักษาระดับได้หรือไม่',
    subMetrics: [
      { label: 'ค่าโฆษณา / GMV', value: `${adRatio.toFixed(1)}%`, color: adLevel === 'good' ? '#22c55e' : '#ef4444' },
      { label: 'Gross Margin (ceiling)', value: `${profit.grossMarginBeforeAds.toFixed(1)}%`, color: '#eab308' },
      { label: 'Room เหลือ', value: `${Math.max(0, profit.grossMarginBeforeAds - adRatio).toFixed(1)}%`, color: '#3b82f6' },
    ],
  })

  // ──────────────────────────────────────────────────────
  // 6. CTR → CVR Funnel Health
  // ──────────────────────────────────────────────────────
  maxPoints += 15
  const ctr = kpis.ctr ?? 0
  const cvr = kpis.conversionRate ?? 0
  const ctrLevel: InsightLevel = ctr >= 2 ? 'good' : ctr >= 1 ? 'warning' : 'bad'
  const cvrLevel: InsightLevel = cvr >= 3 ? 'good' : cvr >= 1 ? 'warning' : 'bad'
  const overallFunnelLevel: InsightLevel = (ctrLevel === 'good' && cvrLevel === 'good') ? 'good' : (ctrLevel === 'bad' || cvrLevel === 'bad') ? 'bad' : 'warning'
  scorePoints += overallFunnelLevel === 'good' ? 15 : overallFunnelLevel === 'warning' ? 7 : 0
  const funnelDiag = ctrLevel === 'bad' && cvrLevel === 'good'
    ? 'โฆษณาดึงดูดไม่พอ แต่ product page ดี — แก้ที่ภาพ/ข้อความโฆษณา'
    : ctrLevel === 'good' && cvrLevel === 'bad'
      ? 'โฆษณาดึงดูดดี แต่หน้าสินค้าทำให้ลูกค้าไม่ซื้อ — แก้รูป, ราคา, รีวิว'
      : ctrLevel === 'bad' && cvrLevel === 'bad'
        ? 'ทั้งโฆษณาและหน้าสินค้ามีปัญหา — ต้องปรับ creative และ listing พร้อมกัน'
        : 'Funnel ทำงานได้ดีทั้งสองขั้น'
  insights.push({
    id: 'funnel_health',
    title: 'ประสิทธิภาพ Funnel (CTR→CVR)',
    shopeeShows: 'แสดง impressions, clicks แยกกัน — ไม่วิเคราะห์ปัญหาจุดใด',
    weShow: `CTR ${ctr.toFixed(2)}% + CVR ${cvr.toFixed(2)}% = วิเคราะห์ได้ว่าปัญหาอยู่ที่ Ad หรือ Product Page`,
    value: `CTR ${ctr.toFixed(1)}% / CVR ${cvr.toFixed(1)}%`,
    level: overallFunnelLevel,
    badge: overallFunnelLevel === 'good' ? 'ดี' : overallFunnelLevel === 'warning' ? 'พัฒนาได้' : 'มีปัญหา',
    explanation: funnelDiag,
    recommendation: ctrLevel === 'bad'
      ? 'เปลี่ยนรูปโฆษณา: ใช้รูปสินค้าที่ขายดีที่สุด, เพิ่มป้าย "ลด X%", ทดสอบ A/B headline ใหม่'
      : cvrLevel === 'bad'
        ? 'ปรับ product listing: เพิ่มรูป 3D/infographic, เพิ่มรีวิว, ใส่ video, ตรวจสอบว่าราคาสูงกว่าคู่แข่งไหม'
        : 'Funnel ดี — focus ที่การเพิ่ม impressions ผ่าน keyword ใหม่และ Shopee Ads targeting',
    subMetrics: [
      { label: 'CTR', value: `${ctr.toFixed(2)}%`, color: ctrLevel === 'good' ? '#22c55e' : ctrLevel === 'warning' ? '#eab308' : '#ef4444' },
      { label: 'CVR', value: `${cvr.toFixed(2)}%`, color: cvrLevel === 'good' ? '#22c55e' : cvrLevel === 'warning' ? '#eab308' : '#ef4444' },
      { label: 'Impressions', value: (kpis.impressions ?? 0).toLocaleString('th-TH'), color: '#6b7280' },
    ],
  })

  // Score
  const rawScore = maxPoints > 0 ? (scorePoints / maxPoints) * 100 : 0
  const score = Math.round(rawScore)
  const scoreLabel = score >= 75 ? 'ธุรกิจสุขภาพดี' : score >= 50 ? 'พัฒนาได้' : score >= 25 ? 'ระวัง' : 'ต้องแก้ไขด่วน'
  const scoreColor = score >= 75 ? '#22c55e' : score >= 50 ? '#eab308' : score >= 25 ? '#f97316' : '#ef4444'

  // Hidden Costs Summary
  const hiddenCosts = [
    { label: 'ต้นทุนสินค้า (COGS)', amount: profit.cogsAmount, pct: rates.cogs },
    { label: 'ค่าคอมมิชชั่น Shopee', amount: profit.commissionAmount, pct: rates.commission },
    { label: 'ค่าบริการ (ส่งฟรี ฯลฯ)', amount: profit.serviceAmount, pct: rates.service },
    { label: 'ค่าธุรกรรม Payment', amount: profit.transactionAmount, pct: rates.transaction },
    { label: 'ค่าคอมมิชชั่น AMS (AFF)', amount: profit.affiliateAmount, pct: rates.affiliate },
  ]

  const shopeeBlindSpots = [
    'กำไรสุทธิหลังหัก COGS + Commission + ค่าบริการ + Payment + AFF + Ads ทั้งหมด',
    'Break-even ROAS — ต่ำกว่า ' + breakEvenRoas.toFixed(2) + 'x คือขาดทุนสุทธิ',
    'Profit ROAS (กำไร÷Ads) ≠ GMV ROAS (ยอดขาย÷Ads)',
    'ต้นทุน AFF ทั้งหมดในหน่วยบาท',
    'รายได้ที่หายจากออเดอร์ยกเลิก',
    'วิเคราะห์ CTR vs CVR แยก — ระบุปัญหา Ad ครีเอทีฟ หรือ Product Page',
    'Gross Margin ceiling (เพดานค่าโฆษณาที่ยังไม่ขาดทุน)',
    'Profit per product — สินค้าไหนทำเงินจริง ไม่ใช่แค่ขายเยอะ',
  ]

  return { score, scoreLabel, scoreColor, breakEvenRoas, insights, hiddenCosts, shopeeBlindSpots }
}
