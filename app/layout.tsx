import type { Metadata } from 'next'
import { Noto_Sans_Thai } from 'next/font/google'
import './globals.css'

const notoSansThai = Noto_Sans_Thai({
  subsets: ['thai', 'latin'],
  weight: ['400', '600', '700', '800'],
  display: 'swap',
  variable: '--font-noto-sans-thai',
})

export const metadata: Metadata = {
  title: 'BizDrive MKT Dashboard',
  description: 'Marketing Analytics — Shopee & TikTok GMV Performance',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" className={`h-full ${notoSansThai.variable}`}>
      <body className="min-h-full bg-[#F4F8FF] text-gray-800" style={{ fontFamily: 'var(--font-noto-sans-thai), sans-serif' }}>
        {children}
      </body>
    </html>
  )
}
