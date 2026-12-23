'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LayoutDashboard, Target, ClipboardList, Headset, Package, type LucideIcon } from 'lucide-react'

const ITEMS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: '/dashboard', label: 'แดชบอร์ดยอดขาย', icon: LayoutDashboard },
  { href: '/targets', label: 'เป้ายอดขาย', icon: Target },
  { href: '/daily-sales', label: 'บันทึกยอดขายรายวัน', icon: ClipboardList },
  { href: '/crm', label: 'CRM ทีมเทเลเซลล์', icon: Headset },
  { href: '/stock', label: 'เช็กสต็อกฟู่เซียน', icon: Package },
]

/** เมนูหลักของแดชบอร์ด — ไอคอนหน้าป้าย และเมนูที่เลือกอยู่ใช้สีหลักของแบรนด์ */
export function DashboardNav() {
  const pathname = usePathname()
  return (
    <nav aria-label="เมนูหลัก" className="app-nav">
      {ITEMS.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname?.startsWith(href + '/')
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className="app-nav-link"
          >
            <Icon size={16} aria-hidden="true" />
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
