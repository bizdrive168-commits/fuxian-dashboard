import { Plug } from 'lucide-react'
import Link from 'next/link'

export function EmptyState({ message }: { message?: string }) {
  return (
    <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="w-14 h-14 rounded-xl bg-[#EE4D2D]/10 flex items-center justify-center mb-4">
        <Plug size={26} className="text-[#EE4D2D]" />
      </div>
      <p className="text-gray-500 text-sm max-w-xs">
        {message ?? 'ยังไม่มีข้อมูลจริง กรุณา'}
        {!message && (
          <>
            {' '}
            <Link href="/api-connection" className="text-[#EE4D2D] hover:underline">เชื่อมต่อ Shopee API</Link>
            {' '}หรือ{' '}
            <Link href="/api-connection" className="text-[#EE4D2D] hover:underline">เปิด Mock API</Link>
            {' '}เพื่อดูตัวอย่าง Dashboard
          </>
        )}
      </p>
    </div>
  )
}
