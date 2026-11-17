import { NextRequest, NextResponse } from 'next/server'

export const maxDuration = 30

// Parses TikTok Shop orders CSV — returns summary (display-only, no DB storage)
export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    if (!file) return NextResponse.json({ error: 'ไม่พบไฟล์' }, { status: 400 })

    const text = await file.text()
    const lines = text.split('\n').filter(l => l.trim())
    if (lines.length < 2) return NextResponse.json({ error: 'ไฟล์ไม่มีข้อมูล' }, { status: 400 })

    // Parse CSV header
    const header = lines[0].split(',').map(h => h.trim().replace(/"/g, ''))

    const idxStatus      = header.indexOf('Order Status')
    const idxProduct     = header.indexOf('Product Name')
    const idxAmount      = header.indexOf('Order Amount')
    const idxSKU         = header.indexOf('Seller SKU')
    const idxQty         = header.indexOf('Quantity')
    const idxCreated     = header.indexOf('Created Time')

    const statusMap: Record<string, number> = {}
    const productMap: Record<string, { orders: number; gmv: number; cancelled: number; qty: number }> = {}

    let totalOrders = 0
    let totalCancelled = 0
    let totalGMV = 0
    let earliestDate = ''
    let latestDate = ''

    for (let i = 1; i < lines.length; i++) {
      // Simple CSV split (handle tab-separated values in some fields)
      const cols = lines[i].split(',')
      if (cols.length < 10) continue

      const status  = (cols[idxStatus]  ?? '').trim().replace(/"/g, '')
      const product = (cols[idxProduct] ?? '').trim().replace(/"/g, '')
      const amtStr  = (cols[idxAmount]  ?? '').trim().replace(/"/g, '').replace(/,/g, '')
      const created = (cols[idxCreated] ?? '').trim().replace(/"/g, '').split(' ')[0]
      const qty     = parseInt((cols[idxQty] ?? '1').trim()) || 1
      const amt     = parseFloat(amtStr) || 0

      statusMap[status] = (statusMap[status] || 0) + 1

      const isCancelled = status.includes('ยกเลิก') || status.includes('Cancel')
      const isReturned  = status.includes('คืน')

      if (!productMap[product]) productMap[product] = { orders: 0, gmv: 0, cancelled: 0, qty: 0 }

      if (!isCancelled && !isReturned) {
        totalOrders++
        totalGMV += amt
        productMap[product].orders++
        productMap[product].gmv += amt
        productMap[product].qty += qty
      } else {
        totalCancelled++
        productMap[product].cancelled++
      }

      if (created && created.length >= 8) {
        if (!earliestDate || created < earliestDate) earliestDate = created
        if (!latestDate   || created > latestDate)   latestDate   = created
      }
    }

    // Top products by GMV
    const topProducts = Object.entries(productMap)
      .sort((a, b) => b[1].gmv - a[1].gmv)
      .slice(0, 10)
      .map(([name, d]) => ({ name: name.slice(0, 60), ...d, gmv: parseFloat(d.gmv.toFixed(2)) }))

    const orderStatuses = Object.entries(statusMap)
      .sort((a, b) => b[1] - a[1])
      .map(([status, count]) => ({ status, count }))

    return NextResponse.json({
      success: true,
      period: earliestDate && latestDate ? `${earliestDate} ถึง ${latestDate}` : 'ไม่ระบุ',
      summary: {
        totalRows: lines.length - 1,
        activeOrders: totalOrders,
        cancelledOrders: totalCancelled,
        cancellationRate: parseFloat(((totalCancelled / (totalOrders + totalCancelled)) * 100).toFixed(1)),
        totalGMV: parseFloat(totalGMV.toFixed(2)),
        orderStatuses,
        topProducts,
      },
    })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
