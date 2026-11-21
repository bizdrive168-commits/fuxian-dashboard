'use client'
// ยอดขายรวมทุกช่องทาง ในช่วงวันที่เดียวกับแดชบอร์ด — ใช้ข้อมูลชุดเดียวกับหน้า 🎯 เป้ายอดขาย (/api/targets)
// แดชบอร์ดกำไรนับเฉพาะมาร์เก็ตเพลส (Shopee / Lazada / TikTok) ส่วนนี้บอกว่ายอดทั้งร้านจริงเท่าไร ไม่ให้ตัวเลขสองหน้าดูขัดกัน
import { useEffect, useState } from 'react'
import Link from 'next/link'

const CHANNELS = [
  { key: 'shopee', label: 'Shopee', color: '#EE4D2D', market: true },
  { key: 'lazada', label: 'Lazada', color: '#0F146E', market: true },
  { key: 'tiktok', label: 'TikTok', color: '#111827', market: true },
  { key: 'facebook', label: 'Facebook', color: '#1877F2', market: false },
  { key: 'line', label: 'LINE', color: '#06C755', market: false },
  { key: 'crm', label: 'CRM เทเลเซลล์', color: '#4F46E5', market: false },
] as const
const baht = (n: number) => '฿' + Math.round(n).toLocaleString('th-TH')

interface Row { date: string; actual: Record<string, number | null> }

export function AllChannelsStrip({ from, to, marketplaceGmv }: { from: string; to: string; marketplaceGmv: number | null }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!from || !to) return
    const c = new AbortController()
    setError('')
    fetch(`/api/targets?from=${from}&to=${to}`, { signal: c.signal, cache: 'no-store' })
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error || 'โหลดไม่สำเร็จ'); return d.rows as Row[] })
      .then(setRows).catch(e => { if (!c.signal.aborted) setError(e.message) })
    return () => c.abort()
  }, [from, to])
  if (error) return <div className="rounded-xl border border-gray-200 bg-white p-3 text-xs text-gray-500">โหลดยอดรวมทุกช่องทางไม่สำเร็จ: {error}</div>
  if (!rows) return null
  const sum = Object.fromEntries(CHANNELS.map(ch => [ch.key, rows.reduce((s, r) => s + (r.actual[ch.key] ?? 0), 0)]))
  const total = Object.values(sum).reduce((a, b) => a + b, 0)
  const market = CHANNELS.filter(c => c.market).reduce((s, c) => s + sum[c.key], 0)
  const match = marketplaceGmv === null || Math.abs(market - marketplaceGmv) < 1
  // วันที่ช่องทางนั้นยังไม่มีข้อมูลเลย (บอตซิงก์ไม่สำเร็จ) — CRM เว้นวันอาทิตย์/วันที่ไม่ได้ส่งรายงาน ไม่นับเป็นขาด
  const day = (s: string) => Number(s.slice(8, 10)) + '/' + Number(s.slice(5, 7))
  const missing = Object.fromEntries(CHANNELS.map(ch => [ch.key, ch.key === 'crm' ? [] : rows.filter(r => r.actual[ch.key] == null).map(r => r.date)]))
  return <section className="rounded-xl border border-gray-200 bg-white p-4 space-y-3" aria-label="ยอดขายรวมทุกช่องทาง">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <div>
        <div className="text-xs font-semibold text-gray-500">ยอดขายรวมทุกช่องทาง (ทั้งร้าน)</div>
        <div className="text-2xl font-bold tabular-nums text-gray-900">{baht(total)}</div>
      </div>
      <Link href="/targets" className="text-xs text-blue-700 hover:underline">ตัวเลขเดียวกับหน้า 🎯 เป้ายอดขาย →</Link>
    </div>
    <div className="h-2.5 flex overflow-hidden rounded-full bg-gray-100" role="img" aria-label="สัดส่วนยอดขายแต่ละช่องทาง">
      {total > 0 && CHANNELS.map(ch => sum[ch.key] > 0 && <div key={ch.key} style={{ width: `${sum[ch.key] / total * 100}%`, background: ch.color }} title={`${ch.label} ${baht(sum[ch.key])}`} />)}
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 text-xs">
      {CHANNELS.map(ch => <div key={ch.key} className="rounded-lg bg-gray-50 px-3 py-2">
        <div className="flex items-center gap-1.5 text-gray-500"><i className="inline-block h-2 w-2 rounded-full" style={{ background: ch.color }} />{ch.label}</div>
        <div className="mt-0.5 font-semibold tabular-nums text-gray-900">{baht(sum[ch.key])}</div>
        <div className="text-[11px] text-gray-400">{total > 0 ? (sum[ch.key] / total * 100).toFixed(1) : '0'}%</div>
        {missing[ch.key].length > 0 && <div className="mt-0.5 text-[11px] font-medium text-amber-700" title={missing[ch.key].join(', ')}>⚠ ยังไม่มีข้อมูล {missing[ch.key].length === 1 ? day(missing[ch.key][0]) : `${day(missing[ch.key][0])}–${day(missing[ch.key][missing[ch.key].length - 1])}`}</div>}
      </div>)}
    </div>
    <p className="text-[11px] text-gray-500">
      ตัวเลขกำไรและ GMV ด้านล่างคิดเฉพาะ <b>มาร์เก็ตเพลส (Shopee · Lazada · TikTok) = {baht(market)}</b>
      {match ? ' ✓ ตรงกับ GMV ด้านล่าง' : <span className="text-amber-700"> · ไม่ตรงกับ GMV ด้านล่าง ({baht(marketplaceGmv ?? 0)}) อาจเป็นเพราะเพิ่งซิงก์ กดรีเฟรช</span>}
      {' '}· Facebook / LINE มาจากระบบออเดอร์ · CRM มาจากหน้า CRM ทีมเทเลเซลล์
    </p>
  </section>
}
