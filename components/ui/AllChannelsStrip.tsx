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
interface Cancel { amount: number | null; cases: number | null; deducted: boolean; dataFrom: string | null; exempt?: boolean }

export function AllChannelsStrip({ from, to, marketplaceGmv }: { from: string; to: string; marketplaceGmv: number | null }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [cancels, setCancels] = useState<Record<string, Cancel>>({})
  const [error, setError] = useState('')
  useEffect(() => {
    if (!from || !to) return
    const c = new AbortController()
    setError('')
    fetch(`/api/targets?from=${from}&to=${to}`, { signal: c.signal, cache: 'no-store' })
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error || 'โหลดไม่สำเร็จ'); setCancels(d.cancellations ?? {}); return d.rows as Row[] })
      .then(setRows).catch(e => { if (!c.signal.aborted) setError(e.message) })
    return () => c.abort()
  }, [from, to])
  if (error) return <div className="rounded-xl border border-gray-200 bg-white p-3 text-xs text-gray-500">โหลดยอดรวมทุกช่องทางไม่สำเร็จ: {error}</div>
  if (!rows) return null
  const sum = Object.fromEntries(CHANNELS.map(ch => [ch.key, rows.reduce((s, r) => s + (r.actual[ch.key] ?? 0), 0)]))
  const total = Object.values(sum).reduce((a, b) => a + b, 0)
  // ยกเลิก/คืนเงิน: แต่ละช่องเก็บยอดมาไม่เหมือนกัน — มาร์เก็ตเพลสเป็นยอดก่อนหัก ส่วน Facebook/LINE ระบบออเดอร์ตัดออเดอร์ยกเลิกออกแล้ว
  // แปลงให้ทุกช่องมีครบ 3 ตัว: ก่อนหักยกเลิก / หักยกเลิก / สุทธิ จะได้ไม่ต้องเดาว่าตัวเลขไหนหักแล้วหรือยัง
  const split = Object.fromEntries(CHANNELS.map(ch => {
    const c = cancels[ch.key], shown = sum[ch.key], exempt = !!c?.exempt, amt = exempt ? null : c?.amount ?? null
    const gross = amt !== null && c!.deducted ? shown + amt : shown
    const partial = !!c?.dataFrom && amt !== null && c.dataFrom > from
    return [ch.key, { gross, cancel: amt, exempt, exemptAmount: exempt ? c?.amount ?? null : null, cases: c?.cases ?? null, net: gross - (amt ?? 0), deducted: !!c?.deducted, partial, dataFrom: c?.dataFrom ?? null }]
  }))
  const grossTotal = CHANNELS.reduce((s, c) => s + split[c.key].gross, 0)
  const cancelTotal = CHANNELS.reduce((s, c) => s + (split[c.key].cancel ?? 0), 0)
  const cancelCases = CHANNELS.reduce((s, c) => s + (split[c.key].exempt ? 0 : split[c.key].cases ?? 0), 0)
  // GMV / กำไรด้านล่างของแดชบอร์ดยังคิดจากยอดก่อนหักยกเลิก → เทียบกับยอดก่อนหักของมาร์เก็ตเพลส
  const market = CHANNELS.filter(c => c.market).reduce((s, c) => s + split[c.key].gross, 0)
  const match = marketplaceGmv === null || Math.abs(market - marketplaceGmv) < 1
  // วันที่ช่องทางนั้นยังไม่มีข้อมูลเลย (บอตซิงก์ไม่สำเร็จ) — CRM เว้นวันอาทิตย์/วันที่ไม่ได้ส่งรายงาน ไม่นับเป็นขาด
  const day = (s: string) => Number(s.slice(8, 10)) + '/' + Number(s.slice(5, 7))
  const missing = Object.fromEntries(CHANNELS.map(ch => [ch.key, ch.key === 'crm' ? [] : rows.filter(r => r.actual[ch.key] == null).map(r => r.date)]))
  return <section className="rounded-xl border border-gray-200 bg-white p-4 space-y-3" aria-label="ยอดขายรวมทุกช่องทาง">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <div>
        <div className="text-xs font-semibold text-gray-500">ยอดขายรวมทุกช่องทาง (ทั้งร้าน) · หลังหักยกเลิก</div>
        <div className="text-2xl font-bold tabular-nums text-gray-900">{baht(grossTotal - cancelTotal)}</div>
        <div className="mt-0.5 text-xs tabular-nums text-gray-600">
          ก่อนหักยกเลิก <b className="text-gray-900">{baht(grossTotal)}</b> − หักยกเลิก/คืนเงิน <b className="text-red-600">{baht(cancelTotal)}</b> ({cancelCases.toLocaleString('th-TH')} ออเดอร์)
        </div>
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
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] text-xs tabular-nums">
        <thead><tr className="border-b border-gray-200 text-left text-gray-500">
          <th className="py-1.5 pr-2 font-medium">ช่องทาง</th>
          <th className="py-1.5 px-2 text-right font-medium">ก่อนหักยกเลิก</th>
          <th className="py-1.5 px-2 text-right font-medium">หักยกเลิก/คืนเงิน</th>
          <th className="py-1.5 pl-2 text-right font-medium">สุทธิหลังหัก</th>
        </tr></thead>
        <tbody>
          {CHANNELS.map(ch => { const s = split[ch.key]; return <tr key={ch.key} className="border-b border-gray-100">
            <td className="py-1.5 pr-2 text-gray-700"><i className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: ch.color }} />{ch.label}</td>
            <td className="py-1.5 px-2 text-right text-gray-900">{baht(s.gross)}</td>
            <td className="py-1.5 px-2 text-right">{s.exempt
              ? <span className="text-gray-500" title={s.exemptAmount ? `มียกเลิก ${baht(s.exemptAmount)} (${s.cases ?? 0}) แต่ไม่หักออก` : undefined}>ไม่หัก · ใช้ยอดตามหลังร้าน</span>
              : s.cancel === null
              ? <span className="text-gray-400">ไม่มีข้อมูลยกเลิก</span>
              : <><span className={s.cancel > 0 ? 'text-red-600' : 'text-gray-500'}>−{baht(s.cancel)}</span> <span className="text-gray-400">({(s.cases ?? 0).toLocaleString('th-TH')})</span>{s.partial && <span className="ml-1 text-amber-700" title={`ข้อมูลยกเลิกของช่องนี้เริ่ม ${s.dataFrom} ยอดยกเลิกก่อนหน้านั้นยังไม่ถูกนับ`}>⚠ เริ่ม {day(s.dataFrom!)}</span>}</>}</td>
            <td className="py-1.5 pl-2 text-right font-semibold text-gray-900">{baht(s.net)}</td>
          </tr> })}
          <tr className="font-semibold text-gray-900">
            <td className="py-1.5 pr-2">รวม</td>
            <td className="py-1.5 px-2 text-right">{baht(grossTotal)}</td>
            <td className="py-1.5 px-2 text-right text-red-600">−{baht(cancelTotal)} <span className="font-normal text-gray-400">({cancelCases.toLocaleString('th-TH')})</span></td>
            <td className="py-1.5 pl-2 text-right">{baht(grossTotal - cancelTotal)}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p className="text-[11px] text-gray-500">
      หน้า 🎯 เป้ายอดขาย และสรุปยอดรายวันในกลุ่ม ใช้<b>ยอดที่ลูกค้าจ่ายจริงจากระบบออเดอร์ ไม่นับยกเลิก/ยังไม่จ่าย</b> ทุกช่อง (เจ้าของสั่ง 13 ธ.ค. 69) · การ์ดรายช่องด้านบนยังเป็นยอดตามหลังร้าน (ราคาก่อนส่วนลด รวมยกเลิก) · CRM ไม่มีข้อมูลยกเลิก จึงใช้ยอดตามที่ทีมกรอก
    </p>
    <p className="text-[11px] text-gray-500">
      ตัวเลขกำไรและ GMV ด้านล่างคิดเฉพาะ <b>มาร์เก็ตเพลส (Shopee · Lazada · TikTok) ก่อนหักยกเลิก = {baht(market)}</b>
      {match ? ' ✓ ตรงกับ GMV ด้านล่าง' : <span className="text-amber-700"> · ไม่ตรงกับ GMV ด้านล่าง ({baht(marketplaceGmv ?? 0)}) อาจเป็นเพราะเพิ่งซิงก์ กดรีเฟรช</span>}
      {' '}· Facebook / LINE มาจากระบบออเดอร์ · CRM มาจากหน้า CRM ทีมเทเลเซลล์
    </p>
  </section>
}
