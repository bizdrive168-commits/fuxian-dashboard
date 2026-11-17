import { NextRequest, NextResponse } from 'next/server'
import { readExcel, sheetRows } from '@/lib/security/excel'

export const maxDuration = 30

function num(v: unknown): number {
  if (v == null || v === '' || v === '-') return 0
  const n = parseFloat(String(v).replace(/,/g, ''))
  return isNaN(n) ? 0 : n
}

// Parses TikTok income statement Excel (income_*.xlsx)
// Returns financial summary — no DB storage, display-only
export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    if (!file) return NextResponse.json({ error: 'ไม่พบไฟล์' }, { status: 400 })

    const wb = await readExcel(file)

    // Sheet 1: รายละเอียดคำสั่งซื้อ
    const ws = wb.worksheets[0]
    if (!ws) return NextResponse.json({ error: 'ไม่พบ sheet ในไฟล์' }, { status: 400 })
    const rows = sheetRows(ws)
    const dataRows = rows.slice(1).filter(r => r[0] != null)

    // Sheet 2: รายงาน (period info)
    let period = ''
    if (wb.worksheets.length > 1) {
      const r2 = sheetRows(wb.worksheets[1])
      // find period row
      for (const row of r2) {
        if (row && String(row[1] ?? '').includes('ช่วงเวลา')) {
          period = String(row[5] ?? '')
          break
        }
      }
    }

    let totalRevenue = 0
    let totalNetPayment = 0
    let totalFees = 0
    let totalCommission = 0
    let totalAffiliate = 0
    let totalShipping = 0
    let totalAdCostGMVMax = 0
    let orderCount = 0
    let adPaymentCount = 0

    for (const row of dataRows) {
      const txType = String(row[1] ?? '')
      const netPayment = num(row[5])
      const revenue = num(row[6])
      const fees = num(row[13])
      const commission = num(row[15])
      const shippingPaid = num(row[17])
      const affiliate = num(row[26])

      if (txType.includes('โฆษณา') || txType.includes('GMV Max')) {
        totalAdCostGMVMax += Math.abs(netPayment)
        adPaymentCount++
      } else if (txType.includes('คำสั่งซื้อ')) {
        orderCount++
        totalRevenue += revenue
        totalFees += Math.abs(fees)
        totalCommission += Math.abs(commission)
        totalShipping += Math.abs(shippingPaid)
        totalAffiliate += Math.abs(affiliate)
        totalNetPayment += netPayment
      }
    }

    const commissionRate = totalRevenue > 0 ? (totalCommission / totalRevenue) * 100 : 0
    const affiliateRate  = totalRevenue > 0 ? (totalAffiliate  / totalRevenue) * 100 : 0
    const feeRate        = totalRevenue > 0 ? (totalFees       / totalRevenue) * 100 : 0

    return NextResponse.json({
      success: true,
      period: period || 'ไม่ระบุ',
      summary: {
        orderCount,
        totalRevenue: parseFloat(totalRevenue.toFixed(2)),
        totalNetPayment: parseFloat(totalNetPayment.toFixed(2)),
        totalFees: parseFloat(totalFees.toFixed(2)),
        totalCommission: parseFloat(totalCommission.toFixed(2)),
        totalAffiliate: parseFloat(totalAffiliate.toFixed(2)),
        totalShipping: parseFloat(totalShipping.toFixed(2)),
        totalAdCostGMVMax: parseFloat(totalAdCostGMVMax.toFixed(2)),
        commissionRate: parseFloat(commissionRate.toFixed(2)),
        affiliateRate:  parseFloat(affiliateRate.toFixed(2)),
        feeRate:        parseFloat(feeRate.toFixed(2)),
      },
    })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
