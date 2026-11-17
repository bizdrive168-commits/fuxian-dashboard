import type { Metadata } from 'next'
import { SalesTargetsApp } from '@/components/ui/SalesTargetsApp'

export const metadata: Metadata = { title: 'เป้ายอดขาย · BizDrive MKT Dashboard' }

export default function TargetsPage() { return <SalesTargetsApp /> }
