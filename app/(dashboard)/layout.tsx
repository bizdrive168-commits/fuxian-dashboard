import { DateRangeProvider } from '@/lib/context/DateRangeContext'
import { DashboardNav } from '@/components/ui/DashboardNav'

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <DateRangeProvider>
      <div className="h-screen overflow-hidden bg-[#F4F8FF]">
        <main className="h-full overflow-y-auto">
          <DashboardNav />
          {children}
        </main>
      </div>
    </DateRangeProvider>
  )
}
