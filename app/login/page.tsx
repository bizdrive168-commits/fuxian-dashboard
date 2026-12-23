import { safeNext } from '@/lib/dash-gate'

export const metadata = { title: 'เข้าสู่ระบบ — BizDrive MKT Dashboard' }

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; e?: string }> }) {
  const params = await searchParams
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F4F8FF] px-4">
      <form method="post" action="/api/dash-login" className="card w-full max-w-sm p-8">
        <h1 className="text-xl font-bold text-gray-900">แดชบอร์ดยอดขายฟู่เซียน</h1>
        <p className="mt-1 text-sm text-gray-500">ใส่รหัสเพื่อเข้าดูข้อมูล</p>
        <input type="hidden" name="next" value={safeNext(params.next)} />
        <label htmlFor="passcode" className="mt-6 block text-sm font-semibold text-gray-700">รหัสเข้า</label>
        <input id="passcode" name="passcode" type="password" required autoFocus autoComplete="current-password"
          className="mt-2 w-full rounded-lg border border-[#DFE7F3] bg-white px-3 py-2 text-base outline-none focus:border-[#1B3A8C] focus:ring-2 focus:ring-[#1B3A8C]/20" />
        {params.e ? <p role="alert" className="mt-3 text-sm font-semibold text-red-600">รหัสไม่ถูกต้อง ลองใหม่อีกครั้ง</p> : null}
        <button type="submit" className="mt-6 w-full rounded-lg bg-[#1B3A8C] px-4 py-2.5 text-base font-semibold text-white hover:bg-[#2a52b8]">เข้าสู่ระบบ</button>
      </form>
    </main>
  )
}
