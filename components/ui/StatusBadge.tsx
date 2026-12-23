import { cn } from '@/lib/utils/cn'

const STATUS_MAP: Record<string, { label: string; color: string; bg: string }> = {
  PAID:          { label: 'ชำระแล้ว',       color: '#15803d', bg: '#dcfce7' },
  SHIPPED:       { label: 'จัดส่งแล้ว',     color: '#1d4ed8', bg: '#dbeafe' },
  COMPLETED:     { label: 'สำเร็จ',          color: '#6d28d9', bg: '#ede9fe' },
  CANCELLED:     { label: 'ยกเลิก',          color: '#b91c1c', bg: '#fee2e2' },
  RETURNED:      { label: 'คืนสินค้า',       color: '#c2410c', bg: '#ffedd5' },
  DELIVERED:     { label: 'ส่งแล้ว',         color: '#1d4ed8', bg: '#dbeafe' },
  PENDING:       { label: 'รอดำเนินการ',     color: '#854d0e', bg: '#fef9c3' },
  active:        { label: 'ใช้งาน',          color: '#15803d', bg: '#dcfce7' },
  paused:        { label: 'หยุดชั่วคราว',   color: '#854d0e', bg: '#fef9c3' },
  inactive:      { label: 'ปิด',             color: '#374151', bg: '#f3f4f6' },
  connected:     { label: 'เชื่อมต่อแล้ว', color: '#15803d', bg: '#dcfce7' },
  not_connected: { label: 'ยังไม่เชื่อมต่อ', color: '#374151', bg: '#f3f4f6' },
  failed:        { label: 'ล้มเหลว',         color: '#b91c1c', bg: '#fee2e2' },
  token_expired: { label: 'Token หมดอายุ',  color: '#854d0e', bg: '#fef9c3' },
  success:       { label: 'สำเร็จ',          color: '#15803d', bg: '#dcfce7' },
  partial:       { label: 'บางส่วน',         color: '#c2410c', bg: '#ffedd5' },
  search_ads:    { label: 'Search Ads',     color: '#1d4ed8', bg: '#dbeafe' },
  discovery_ads: { label: 'Discovery Ads', color: '#6d28d9', bg: '#ede9fe' },
  product_ads:   { label: 'Product Ads',   color: '#9a1111', bg: '#fde8e8' },
  shop_ads:      { label: 'Shop Ads',      color: '#c2410c', bg: '#ffedd5' },
}

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS_MAP[status] ?? { label: status, color: '#374151', bg: '#f3f4f6' }
  return (
    <span
      className="status-badge"
      style={{ color: s.color, background: s.bg, borderColor: `${s.color}40` }}
    >
      <span className="status-dot" aria-hidden="true" />
      {s.label}
    </span>
  )
}
