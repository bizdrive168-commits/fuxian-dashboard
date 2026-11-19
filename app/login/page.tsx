import { safeNext } from '@/lib/dash-gate'

export const metadata = { title: 'เข้าสู่ระบบ — BizDrive MKT Dashboard' }

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; e?: string }> }) {
  const params = await searchParams
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <form method="post" action="/api/dash-login" className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-lg">
        <h1 className="text-xl font-bold text-gray-900">แดชบอร์ดยอดขายฟู่เซียน</h1>
        <p className="mt-1 text-sm text-gray-500">ใส่รหัสเพื่อเข้าดูข้อมูล</p>
        <input type="hidden" name="next" value={safeNext(params.next)} />
        <label htmlFor="passcode" className="mt-6 block text-sm font-semibold text-gray-700">รหัสเข้า</label>
        <input id="passcode" name="passcode" type="password" required autoFocus autoComplete="current-password"
          className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2 text-base outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200" />
        {params.e ? <p role="alert" className="mt-3 text-sm font-semibold text-red-600">รหัสไม่ถูกต้อง ลองใหม่อีกครั้ง</p> : null}
        <button type="submit" className="mt-6 w-full rounded-lg bg-blue-600 px-4 py-2.5 text-base font-semibold text-white hover:bg-blue-700">เข้าสู่ระบบ</button>
      </form>
    </main>
  )
}
