import { NextRequest, NextResponse } from 'next/server'
import { readExcel, sheetRows } from '@/lib/security/excel'
import { prisma } from '@/lib/db/prisma'

export const maxDuration = 60

function num(v: unknown): number {
  if (v == null || v === '') return 0
  return parseFloat(String(v).replace(/,/g, '').replace('%', '')) || 0
}

function ci(H: unknown[], kw: string): number {
  return H.findIndex(h => h && String(h).includes(kw))
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    if (!file) return NextResponse.json({ error: 'ไม่พบไฟล์' }, { status: 400 })

    const wb = await readExcel(file)
    const ws = wb.getWorksheet('orders')
    if (!ws) return NextResponse.json({ error: 'ไม่พบ sheet "orders"' }, { status: 400 })

    const rows = sheetRows(ws)
    if (rows.length < 2) return NextResponse.json({ error: 'ไม่พบข้อมูลในไฟล์' }, { status: 400 })

    const H = rows[0] as unknown[]
    const iOrderId      = ci(H, 'หมายเลขคำสั่งซื้อ')
    const iStatus       = ci(H, 'สถานะการสั่งซื้อ')
    const iCancelReason = ci(H, 'เหตุผลในการยกเลิก')
    const iRefundStatus = ci(H, 'สถานะการคืนเงิน')
    const iBuyer        = ci(H, 'ชื่อผู้ใช้')
    const iCreateTime   = ci(H, 'วันที่ทำการสั่งซื้อ')
    const iPayMethod    = 0 + H.findIndex((h, i) => h && String(h) === 'ช่องทางการชำระเงิน' && i >= 8)
    const iProductName  = ci(H, 'ชื่อสินค้า')
    const iSku          = H.findIndex((h, idx) => h && String(h).includes('เลขอ้างอิง SKU') && !String(h).includes('Parent') && idx > 17)
    const iQty          = H.findIndex((h, idx) => h && String(h) === 'จำนวน' && idx > 20)
    const iUnitPrice    = ci(H, 'ราคาขาย')
    const iTotalAmount  = ci(H, 'จำนวนเงินทั้งหมด')
    const iProvince     = H.findIndex((h, idx) => h && String(h) === 'จังหวัด' && idx > 50)

    type OrderRow = {
      orderId: string; status: string; cancelReason: string; refundStatus: string
      buyerUsername: string; createTime: Date; payMethod: string
      productName: string; sku: string; qty: number; unitPrice: number; total: number; province: string
    }

    const orders: OrderRow[] = []
    for (const row of rows.slice(1) as unknown[][]) {
      if (!row || !row[iOrderId]) continue
      const orderId = String(row[iOrderId]).trim()
      if (!orderId) continue

      const dtStr = String(row[iCreateTime] ?? '').trim()
      const createTime = dtStr ? (new Date(dtStr.replace(' ', 'T') + ':00+07:00')) : new Date()

      const province = String(row[iProvince] ?? '').trim().replace(/^จังหวัด/, '')

      orders.push({
        orderId,
        status:       String(row[iStatus]       ?? '').trim(),
        cancelReason: String(row[iCancelReason] ?? '').trim(),
        refundStatus: String(row[iRefundStatus] ?? '').trim(),
        buyerUsername:String(row[iBuyer]        ?? '').trim(),
        createTime,
        payMethod:    String(row[iPayMethod]    ?? '').trim(),
        productName:  String(row[iProductName]  ?? '').trim(),
        sku:          String(row[iSku]          ?? '').trim(),
        qty:          Math.round(num(row[iQty])),
        unitPrice:    num(row[iUnitPrice]),
        total:        num(row[iTotalAmount]),
        province,
      })
    }

    if (orders.length === 0) return NextResponse.json({ error: 'ไม่พบข้อมูลในไฟล์' }, { status: 400 })

    const orderIds = orders.map(o => o.orderId)
    await prisma.order.deleteMany({ where: { orderId: { in: orderIds } } })

    const now = new Date().toISOString()
    await prisma.order.createMany({
      data: orders.map(o => ({
        platform:      'shopee',
        shopId:        'fuxianofficial',
        orderId:       o.orderId,
        orderStatus:   o.status,
        createTime:    o.createTime,
        buyerUsername: o.buyerUsername || null,
        buyerRegion:   o.province || null,
        totalAmount:   o.total,
        netAmount:     o.total,
        paymentMethod: o.payMethod || null,
        cancelReason:  o.cancelReason || null,
        refundStatus:  o.refundStatus || null,
        rawDataJson:   JSON.stringify({ productName: o.productName, sku: o.sku, qty: o.qty, unitPrice: o.unitPrice }),
        createdAt: now, updatedAt: now,
      })),
    })

    const totalGMV  = orders.filter(o => !o.status.includes('ยกเลิก')).reduce((s, o) => s + o.total, 0)
    const cancelled = orders.filter(o => o.status.includes('ยกเลิก')).length
    const returned  = orders.filter(o => o.refundStatus && o.refundStatus !== '').length

    return NextResponse.json({
      success: true,
      summary: { orders: orders.length, totalGMV, cancelled, returned },
    })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 })
  }
}
