import { NextRequest, NextResponse } from 'next/server'
import { excelSerialDate, readExcel, sheetRows } from '@/lib/security/excel'

export const maxDuration = 60
import { getDb } from '@/lib/tiktok/db'
import { gosellOrders, gosellCustomers } from '@/lib/tiktok/db/schema'
import { computeLTV } from '@/lib/tiktok/services/ltvService'
import { buildHeaderMap, hashPhone, hashRaw, normalizePhone, type GosellField } from '@/lib/gosell/columns'
import { requireSecret } from '@/lib/security/secrets'
import { inArray } from 'drizzle-orm'

function parseExcelDate(value: unknown): string | null {
  if (!value) return null
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value === 'number') {
    // Excel serial date
    return excelSerialDate(value)
  }
  if (typeof value === 'string') {
    // "08/06/2026 14:35" or "2026-06-08"
    const str = value.trim()
    const dmyMatch = str.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
    if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`
    const ymdMatch = str.match(/^(\d{4}-\d{2}-\d{2})/)
    if (ymdMatch) return ymdMatch[1]
  }
  return null
}

/** เวลาในช่อง "วันที่สั่งซื้อ" (ถ้ามี) — ใช้โชว์ให้ลูกค้าว่าสั่งกี่โมง */
function parseExcelTime(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString().slice(11, 16)
  if (typeof value === 'number') {
    const frac = value - Math.floor(value)
    if (frac <= 0) return null
    const mins = Math.round(frac * 24 * 60)
    return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`
  }
  if (typeof value === 'string') {
    const m = value.match(/(\d{1,2}):(\d{2})/)
    if (m) return `${m[1].padStart(2, '0')}:${m[2]}`
  }
  return null
}

function cellText(row: unknown[], idx: number | undefined): string | null {
  if (idx === undefined) return null
  const raw = row[idx]
  if (raw === null || raw === undefined) return null
  const str = String(raw).trim()
  if (!str || str === '-') return null
  return str
}

export async function POST(req: NextRequest) {
  try {
    // เรียกจากบอท (gosell-orders-sync.py) ได้ด้วย x-sync-secret — proxy ปล่อยเส้นทางนี้ผ่านแล้วมาเช็คที่นี่
    const providedSecret = req.headers.get('x-sync-secret')
    if (providedSecret !== null) {
      let syncSecret: string
      try {
        syncSecret = requireSecret('SYNC_SECRET', process.env.SYNC_SECRET)
      } catch {
        return NextResponse.json({ error: 'Sync is not configured' }, { status: 503 })
      }
      if (providedSecret !== syncSecret) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }
    }

    const formData = await req.formData()
    const file = formData.get('file') as File | null
    if (!file) return NextResponse.json({ error: 'No file uploaded' }, { status: 400 })

    const workbook = await readExcel(file)
    const ws = workbook.worksheets[0]
    if (!ws) return NextResponse.json({ error: 'ไม่พบ sheet ในไฟล์' }, { status: 400 })
    const rows = sheetRows(ws)

    // หาหัวตารางเอง (ลำดับคอลัมน์ของไฟล์ export เปลี่ยนได้) — ไม่เจอค่อยใช้ index เดิม
    const header = buildHeaderMap(rows)
    const col = (f: GosellField) => header.index[f]
    const dataStart = header.headerRow >= 0 ? header.headerRow + 1 : 4
    const orderIdCol = col('orderId')
    if (orderIdCol === undefined) {
      return NextResponse.json({ error: 'ไม่พบคอลัมน์ "เลขที่คำสั่งซื้อ" ในไฟล์' }, { status: 400 })
    }

    const dataRows = rows.slice(dataStart).filter(row => row && row[orderIdCol] != null)

    if (dataRows.length === 0) {
      return NextResponse.json({ error: 'ไม่พบข้อมูล — กรุณาตรวจสอบไฟล์ Excel จาก GoSell' }, { status: 400 })
    }

    const db = getDb()
    const now = new Date().toISOString()

    // Parse all rows first — delete only matching order IDs, not everything
    const orderRecords: (typeof gosellOrders.$inferInsert)[] = []
    let withTracking = 0

    for (const row of dataRows) {
      const orderId = String(row[orderIdCol] ?? '').trim()
      if (!orderId) continue

      const phoneRaw = cellText(row, col('phone')) ?? cellText(row, col('phone2'))
      const phone = phoneRaw ? normalizePhone(phoneRaw) : null
      // customerRef เก็บ hash แบบเดิม (sha256 ของค่าดิบ) ไว้ให้ LTV ที่คำนวณไว้แล้วยังตรงกัน
      const customerRef = phoneRaw ? hashRaw(phoneRaw) : null

      const rawDate = row[col('orderDate') ?? -1]
      const orderDate = parseExcelDate(rawDate)
      const trackingNumber = cellText(row, col('trackingNumber'))
      if (trackingNumber) withTracking++

      const grandTotal = row[col('grandTotal') ?? -1]
      const orderTotal = row[col('orderTotal') ?? -1]

      orderRecords.push({
        orderId,
        channel: cellText(row, col('channel')) ?? 'unknown',
        customerId: cellText(row, col('customerId')),
        customerRef,
        orderStatus: cellText(row, col('orderStatus')),
        paymentStatus: cellText(row, col('paymentStatus')),
        orderDate,
        totalAmount: typeof grandTotal === 'number' ? grandTotal
                   : typeof orderTotal === 'number' ? orderTotal
                   : 0,
        productName: cellText(row, col('productName')),
        sku: cellText(row, col('sku')),
        quantity: typeof row[col('quantity') ?? -1] === 'number' ? row[col('quantity') ?? -1] as number : 1,
        createdAt: now,
        trackingNumber,
        courier: cellText(row, col('courier')),
        shippingStatus: cellText(row, col('shippingStatus')),
        recipientName: cellText(row, col('recipientName')) ?? cellText(row, col('customerName')),
        phoneHash: phone ? hashPhone(phone) : null,
        phoneLast4: phone ? phone.slice(-4) : null,
        shipDate: parseExcelDate(row[col('shipDate') ?? -1]),
        orderTime: parseExcelTime(rawDate),
      })
    }

    // Delete ONLY the order IDs present in this file (upsert-safe), then re-insert
    const uniqueOrderIds = [...new Set(orderRecords.map(r => r.orderId))]
    const BATCH = 200
    for (let i = 0; i < uniqueOrderIds.length; i += BATCH) {
      await db.delete(gosellOrders).where(inArray(gosellOrders.orderId, uniqueOrderIds.slice(i, i + BATCH)))
    }
    for (let i = 0; i < orderRecords.length; i += BATCH) {
      await db.insert(gosellOrders).values(orderRecords.slice(i, i + BATCH))
    }

    // Aggregate customers — deduplicate by orderId per customer
    const customerMap = new Map<string, {
      phone: string; orderIds: Set<string>
      totalSpend: number; dates: string[]
    }>()

    for (const r of orderRecords) {
      if (!r.customerRef) continue
      // Skip cancelled orders for LTV
      if (r.orderStatus && r.orderStatus.includes('ยกเลิก')) continue

      const existing = customerMap.get(r.customerRef)
      if (!existing) {
        customerMap.set(r.customerRef, {
          phone: r.customerRef,
          orderIds: new Set([r.orderId]),
          totalSpend: r.totalAmount ?? 0,
          dates: r.orderDate ? [r.orderDate] : [],
        })
      } else {
        if (!existing.orderIds.has(r.orderId)) {
          existing.orderIds.add(r.orderId)
          existing.totalSpend += r.totalAmount ?? 0
          if (r.orderDate) existing.dates.push(r.orderDate)
        }
      }
    }

    // Upsert customers
    let customerCount = 0
    for (const [ref, data] of customerMap) {
      const sortedDates = [...data.dates].sort()
      const totalOrders = data.orderIds.size
      const avgOrderValue = totalOrders > 0 ? data.totalSpend / totalOrders : 0

      await db.insert(gosellCustomers).values({
        customerRef: ref,
        totalOrders,
        totalSpend: data.totalSpend,
        firstOrderDate: sortedDates[0] ?? null,
        lastOrderDate: sortedDates[sortedDates.length - 1] ?? null,
        avgOrderValue,
        source: 'gosell_excel',
        createdAt: now,
        updatedAt: now,
      }).onConflictDoUpdate({
        target: gosellCustomers.customerRef,
        set: {
          totalOrders,
          totalSpend: data.totalSpend,
          lastOrderDate: sortedDates[sortedDates.length - 1] ?? null,
          avgOrderValue,
          updatedAt: now,
        },
      })
      customerCount++
    }

    // Channel summary
    const channelSummary: Record<string, { orders: number; amount: number }> = {}
    const uniqueOrdersByChannel = new Map<string, Set<string>>()
    for (const r of orderRecords) {
      if (r.orderStatus?.includes('ยกเลิก')) continue
      const ch = r.channel
      if (!uniqueOrdersByChannel.has(ch)) uniqueOrdersByChannel.set(ch, new Set())
      uniqueOrdersByChannel.get(ch)!.add(r.orderId)
    }
    // Sum amount per unique order per channel
    const orderAmountMap = new Map<string, number>()
    for (const r of orderRecords) {
      if (r.orderStatus?.includes('ยกเลิก')) continue
      if (!orderAmountMap.has(r.orderId)) {
        orderAmountMap.set(r.orderId, r.totalAmount ?? 0)
        const ch = r.channel
        if (!channelSummary[ch]) channelSummary[ch] = { orders: 0, amount: 0 }
        channelSummary[ch].orders++
        channelSummary[ch].amount += r.totalAmount ?? 0
      }
    }

    const metrics = await computeLTV()

    return NextResponse.json({
      success: true,
      totalRows: orderRecords.length,
      orders: uniqueOrderIds.length,
      withTracking,
      columnsFrom: header.matchedBy,
      mappedFields: Object.keys(header.index),
      customers: customerCount,
      channelSummary,
      metrics,
    })
  } catch (err: unknown) {
    console.error('[gosell/excel] error:', err)
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
