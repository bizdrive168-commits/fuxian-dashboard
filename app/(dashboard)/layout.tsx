import Link from 'next/link'
import { DateRangeProvider } from '@/lib/context/DateRangeContext'

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <DateRangeProvider>
      <div className="h-screen overflow-hidden bg-[#F4F8FF]">
        <main className="h-full overflow-y-auto">
          <nav aria-label="เมนูหลัก" className="flex items-center gap-5 border-b border-gray-200 bg-white px-5 py-2 text-xs text-gray-600">
            <Link href="/dashboard" className="hover:text-green-800">แดชบอร์ดยอดขาย</Link>
            <Link href="/targets" className="font-semibold text-blue-800 hover:text-blue-900">🎯 เป้ายอดขาย</Link>
            <Link href="/daily-sales" className="hover:text-blue-800">บันทึกยอดขายรายวัน</Link>
            <Link href="/crm" className="font-semibold text-indigo-800 hover:text-indigo-900">📞 CRM ทีมเทเลเซลล์</Link>
            <Link href="/stock" className="font-semibold text-green-800">📦 เช็กสต็อกฟู่เซียน</Link>
          </nav>
          {children}
        </main>
      </div>
    </DateRangeProvider>
  )
}
