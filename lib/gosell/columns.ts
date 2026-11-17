import { createHash } from 'crypto'

/**
 * แผนที่คอลัมน์ไฟล์ export ของ GoSell
 *
 * ไฟล์ export เปลี่ยนลำดับคอลัมน์ได้ (เพิ่ม/ถอดฟิลด์ในหน้าตั้งค่า export) — เดิมโค้ดฝัง index ตายตัว
 * ถ้าลำดับเลื่อนจะอ่านผิดคอลัมน์แบบเงียบ ๆ จึงอ่านจาก "หัวตาราง" เป็นหลัก แล้วค่อย fallback ไป index เดิม
 */

export type GosellField =
  | 'orderId' | 'channel' | 'channelName' | 'customerId'
  | 'customerName' | 'recipientName' | 'phone' | 'phone2'
  | 'orderStatus' | 'paymentStatus' | 'shippingStatus'
  | 'trackingNumber' | 'courier' | 'shipDate'
  | 'productName' | 'sku' | 'quantity'
  | 'orderTotal' | 'grandTotal' | 'orderDate'

/** ชื่อหัวคอลัมน์แบบตรงตัว (normalize แล้ว) */
const EXACT: Record<GosellField, string[]> = {
  orderId: ['เลขที่คำสั่งซื้อ', 'เลขที่ออเดอร์', 'เลขที่เอกสาร', 'orderno', 'orderid', 'ordernumber'],
  channel: ['ช่องทางการขาย', 'ช่องทางขาย', 'channel'],
  channelName: ['ชื่อช่องทางการขาย', 'ชื่อช่องทางขาย'],
  customerId: ['หมายเลขลูกค้า', 'รหัสลูกค้า', 'customerid'],
  customerName: ['ชื่อลูกค้า', 'ชื่อ-นามสกุล', 'ชื่อนามสกุล', 'customername'],
  recipientName: ['ชื่อผู้รับ', 'ชื่อผู้รับสินค้า', 'ผู้รับสินค้า', 'ผู้รับ', 'recipient', 'recipientname'],
  phone: ['เบอร์โทร1', 'เบอร์โทร', 'เบอร์โทรศัพท์', 'โทรศัพท์', 'เบอร์ผู้รับ', 'เบอร์โทรผู้รับ', 'phone', 'telephone', 'tel'],
  phone2: ['เบอร์โทร2', 'เบอร์โทรสำรอง', 'phone2'],
  orderStatus: ['สถานะคำสั่งซื้อ', 'สถานะออเดอร์', 'orderstatus'],
  paymentStatus: ['สถานะการชำระเงิน', 'สถานะชำระเงิน', 'paymentstatus'],
  shippingStatus: ['สถานะการจัดส่ง', 'สถานะจัดส่ง', 'สถานะพัสดุ', 'สถานะการส่ง', 'shippingstatus', 'deliverystatus'],
  trackingNumber: ['เลขพัสดุ', 'หมายเลขพัสดุ', 'เลขที่พัสดุ', 'เลขติดตามพัสดุ', 'เลขแทรค', 'เลขtracking', 'trackingno', 'trackingnumber', 'tracking'],
  courier: ['ขนส่ง', 'บริษัทขนส่ง', 'ผู้ให้บริการขนส่ง', 'ช่องทางจัดส่ง', 'วิธีจัดส่ง', 'รูปแบบการจัดส่ง', 'courier', 'shippingmethod'],
  shipDate: ['วันที่จัดส่ง', 'วันจัดส่ง', 'วันที่ส่งของ', 'วันที่ส่งสินค้า', 'shipdate'],
  productName: ['ชื่อสินค้า', 'productname'],
  sku: ['รหัสสินค้า(sku)', 'รหัสสินค้า', 'sku'],
  quantity: ['จำนวนสินค้า', 'จำนวน', 'quantity', 'qty'],
  orderTotal: ['ยอดรวมคำสั่งซื้อ', 'ยอดรวม'],
  grandTotal: ['รวมทั้งสิ้น', 'ยอดสุทธิ', 'grandtotal'],
  orderDate: ['วันที่สั่งซื้อ', 'วันที่ทำรายการ', 'วันที่ออเดอร์', 'orderdate'],
}

/** ถ้าหาแบบตรงตัวไม่เจอ ค่อยหาแบบ "มีคำนี้อยู่ในหัวคอลัมน์" — เฉพาะฟิลด์ที่ชื่อไม่กำกวม */
const CONTAINS: Partial<Record<GosellField, string[]>> = {
  trackingNumber: ['เลขพัสดุ', 'พัสดุ', 'tracking'],
  courier: ['ขนส่ง', 'courier'],
  shippingStatus: ['สถานะการจัดส่ง', 'สถานะจัดส่ง'],
  recipientName: ['ผู้รับ'],
  shipDate: ['วันที่จัดส่ง'],
}

/** ลำดับคอลัมน์เดิมของไฟล์ export ที่เคยใช้ (0-based) — ใช้เมื่ออ่านหัวตารางไม่ได้ */
export const FALLBACK_INDEX: Partial<Record<GosellField, number>> = {
  channel: 0, channelName: 1, orderId: 2, customerId: 3, phone: 5,
  orderStatus: 10, paymentStatus: 12, productName: 28, sku: 34,
  quantity: 38, orderTotal: 46, grandTotal: 52, orderDate: 57,
}

export function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[\s _\-.:*]/g, '')
    .replace(/[()]/g, (m) => m) // เก็บวงเล็บไว้ ("รหัสสินค้า(sku)")
    .trim()
}

export interface HeaderMap {
  index: Partial<Record<GosellField, number>>
  headerRow: number   // แถวที่เป็นหัวตาราง (0-based) — -1 = หาไม่เจอ ใช้ fallback
  matchedBy: 'header' | 'fallback'
  headers: string[]
}

/** หาแถวหัวตาราง + map ชื่อคอลัมน์เป็น index */
export function buildHeaderMap(rows: unknown[][]): HeaderMap {
  const orderIdNames = new Set(EXACT.orderId)

  for (let r = 0; r < Math.min(rows.length, 12); r++) {
    const row = rows[r]
    if (!row) continue
    const norm = row.map(normalizeHeader)
    if (!norm.some((h) => orderIdNames.has(h))) continue

    const index: Partial<Record<GosellField, number>> = {}
    for (const field of Object.keys(EXACT) as GosellField[]) {
      const names = EXACT[field]
      let found = norm.findIndex((h) => h.length > 0 && names.includes(h))
      if (found < 0) {
        const parts = CONTAINS[field]
        if (parts) found = norm.findIndex((h) => h.length > 0 && parts.some((p) => h.includes(p)))
      }
      if (found >= 0) index[field] = found
    }
    return { index, headerRow: r, matchedBy: 'header', headers: row.map((c) => String(c ?? '')) }
  }

  return { index: { ...FALLBACK_INDEX }, headerRow: -1, matchedBy: 'fallback', headers: [] }
}

/**
 * เบอร์โทรไทยให้เหลือตัวเลขล้วนขึ้นต้น 0 เพื่อให้ hash ตรงกันทุกที่
 * "081-234-5678" / "+66812345678" / "66812345678" / "812345678" → "0812345678"
 */
export function normalizePhone(raw: unknown): string | null {
  let digits = String(raw ?? '').replace(/\D/g, '')
  if (!digits) return null
  if (digits.startsWith('66') && digits.length >= 11) digits = '0' + digits.slice(2)
  else if (digits.length === 9 && !digits.startsWith('0')) digits = '0' + digits
  if (digits.length < 9 || digits.length > 11) return null
  return digits
}

export function hashPhone(normalized: string): string {
  return createHash('sha256').update(normalized).digest('hex')
}

/** hash แบบเดิมของระบบ LTV — sha256 ของค่าดิบในไฟล์ (lowercase+trim) */
export function hashRaw(raw: string): string {
  return createHash('sha256').update(raw.toLowerCase().trim()).digest('hex')
}
