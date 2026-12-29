'use client'
// แท็บ LINE ในหน้าแดชบอร์ด — ยอดขายจากออเดอร์ที่แอดมินโพสต์ในกลุ่ม "ลงOrder ปลีก (line 168)" (Telegram)
// ใช้ข้อมูลชุดเดียวกับหน้าเป้ายอดขาย (/api/targets ช่อง line) ตัวเลขสองหน้าจึงตรงกันเสมอ
import { useEffect, useMemo, useState } from 'react'
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { formatCurrency, formatNumber, formatCompact } from '@/lib/utils/formatCurrency'
import { useDateRange } from '@/lib/context/DateRangeContext'
import { selectedDateRange, periodLabel } from '@/lib/utils/dateRange'
import { lineSummary, LINE_COGS_PCT, LINE_GIFT_PCT, LINE_MONTHLY_EXPENSE } from '@/lib/line/summary'
import type { DayRow } from '@/lib/targets/model'

const GREEN = '#06C755'
const DARK = '#047857'
const RED = '#B91C1C'
const leftColor = (v: number) => (v >= 0 ? DARK : RED)
const GROUP = 'ลงOrder ปลีก (line 168)'
const SHOW = 10

interface Payload {
  rows: DayRow[]
  now: { today: string }
  freshness: Record<string, string | null>
  cancellations: Record<string, { amount: number | null; cases: number | null }>
  oms: { available: boolean; from: string }
}

function Tile({ label, value, sub, color, strong }: { label: string; value: string; sub: string; color: string; strong?: boolean }) {
  return (
    <div className={strong ? 'rounded-xl p-3 border-2' : 'rounded-xl bg-soft p-3 border border-line'}
      style={strong ? (color === RED ? { borderColor: RED, background: '#fef2f2' } : { borderColor: GREEN, background: '#ecfdf5' }) : undefined}>
      <div className="text-xs text-gray-600 mb-0.5">{label}</div>
      <div className="text-2xl font-black leading-none" style={{ color }}>{value}</div>
      <div className="text-xs text-gray-500 mt-1">{sub}</div>
    </div>
  )
}

export function LineSalesPanel() {
  const { range, customFrom, customTo } = useDateRange()
  const [data, setData] = useState<Payload | null>(null)
  const [error, setError] = useState('')
  const [showAll, setShowAll] = useState(false)

  const sel = selectedDateRange(range, customFrom, customTo)
  const from = sel.from.toISOString().slice(0, 10)
  const to = sel.to.toISOString().slice(0, 10)

  useEffect(() => {
    const c = new AbortController()
    setData(null); setError('')
    fetch(`/api/targets?from=${from}&to=${to}`, { signal: c.signal, cache: 'no-store' })
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error || 'โหลดไม่สำเร็จ'); return d as Payload })
      .then(d => { if (!c.signal.aborted) setData(d) })
      .catch(e => { if (!c.signal.aborted) setError(e.message) })
    return () => c.abort()
  }, [from, to])

  const s = useMemo(() => (data ? lineSummary(data.rows, data.now.today) : null), [data])

  if (error) return <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">โหลดยอด LINE ไม่สำเร็จ: {error} · กดรีเฟรชเพื่อลองใหม่</div>
  if (!data || !s) return <div className="glass-card p-8 text-center text-sm text-gray-500">กำลังโหลดยอด LINE...</div>

  const cancel = data.cancellations.line
  const visible = showAll ? s.days : s.days.slice(0, SHOW)
  const chart = [...s.days].reverse().map(d => ({ date: d.date.slice(5), sales: d.sales, orders: d.orders }))
  const pct = s.target > 0 ? s.sales / s.target * 100 : null

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="kicker" style={{ background: `linear-gradient(135deg, ${GREEN}, ${DARK})` }}>ยอดขาย LINE</span>
        <span className="text-xs text-gray-500">
          นับจากออเดอร์ในกลุ่ม &quot;{GROUP}&quot; · {periodLabel({ from, to })}
          {data.freshness.line && <> · ออเดอร์ล่าสุดในช่วงนี้ {data.freshness.line}</>}
        </span>
      </div>

      {!data.oms.available && (
        <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          ⚠️ ตอนนี้อ่านยอดจากระบบออเดอร์ไม่ได้ ตัวเลขด้านล่างมาจากหน้าบันทึกยอดขายรายวันแทน อาจไม่ครบ
        </div>
      )}
      {from < data.oms.from && (
        <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          ระบบเริ่มเก็บออเดอร์จากกลุ่มวันที่ {data.oms.from} · วันก่อนหน้านั้นใช้หน้าบันทึกยอดขายรายวัน (&quot;—&quot; = ไม่มีข้อมูล)
        </div>
      )}

      {s.knownDays === 0 ? (
        <div className="glass-card p-8 text-center text-sm text-gray-500">ยังไม่มีข้อมูลยอด LINE ในช่วงนี้</div>
      ) : (
        <>
          <div className="card p-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Tile label="ยอดขาย" value={formatCurrency(s.sales)} color={DARK}
                sub={pct != null ? `${pct.toFixed(0)}% ของเป้าช่วงนี้ ${formatCurrency(s.target)}` : 'ไม่นับออเดอร์ที่ยกเลิก'} />
              <Tile label="จำนวนออเดอร์" value={s.orders != null ? formatNumber(s.orders) : '—'} color="#111827"
                sub={`ขายได้ ${s.soldDays} จาก ${s.knownDays} วัน`} />
              <Tile label="เฉลี่ยต่อออเดอร์" value={s.aov != null ? formatCurrency(s.aov) : '—'} color="#111827"
                sub="ยอดขาย ÷ จำนวนออเดอร์" />
              <Tile label="ยกเลิก" value={cancel?.amount != null ? formatCurrency(cancel.amount) : '—'} color="#B91C1C"
                sub={cancel?.cases != null ? `${formatNumber(cancel.cases)} ออเดอร์ · ไม่รวมในยอดขายแล้ว` : 'ไม่มีข้อมูลยกเลิก'} />
            </div>
          </div>

          <div className="card p-4">
            <div className="flex items-center gap-2 mb-3 flex-wrap">
              <span className="kicker" style={{ background: `linear-gradient(135deg, ${GREEN}, ${DARK})` }}>เหลือหลังต้นทุน + ของแถม + ค่าใช้จ่าย</span>
              <span className="text-xs text-gray-500">ต้นทุนสินค้า {LINE_COGS_PCT}% · ของแถม {LINE_GIFT_PCT}% · ค่าใช้จ่าย LINE {formatCurrency(LINE_MONTHLY_EXPENSE)}/เดือน เฉลี่ยรายวันตามช่วงที่เลือก · ยังไม่หักค่าส่ง/ค่า COD/ค่าแพ็ก</span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <Tile label="ยอดขาย" value={formatCurrency(s.sales)} color={DARK} sub="จากออเดอร์ในกลุ่ม" />
              <Tile label={`− ต้นทุนสินค้า ${LINE_COGS_PCT}%`} value={formatCurrency(s.cogs)} color="#B91C1C" sub={`${LINE_COGS_PCT}% ของยอดขาย`} />
              <Tile label={`− ของแถม ${LINE_GIFT_PCT}%`} value={formatCurrency(s.gift)} color="#7E22CE" sub={`${LINE_GIFT_PCT}% ของยอดขาย`} />
              <Tile label="− ค่าใช้จ่าย LINE" value={formatCurrency(s.expense)} color="#C2410C" sub={`${s.knownDays} วัน จาก ${formatCurrency(LINE_MONTHLY_EXPENSE)}/เดือน`} />
              <Tile strong label="= เหลือ" value={formatCurrency(s.left)} color={leftColor(s.left)} sub={s.sales > 0 ? `${(s.left / s.sales * 100).toFixed(1)}% ของยอดขาย` : 'ยังไม่มียอดขาย'} />
            </div>
          </div>

          {chart.length > 1 && (
            <div className="glass-card p-4">
              <h3 className="text-sm font-bold text-gray-800 mb-1">ยอดขายและออเดอร์รายวัน</h3>
              <p className="text-xs text-gray-500 mb-3">แท่งเขียว = ยอดขาย (แกนซ้าย) · เส้นน้ำเงิน = จำนวนออเดอร์ (แกนขวา)</p>
              <ResponsiveContainer width="100%" height={240}>
                <ComposedChart data={chart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="l" tick={{ fontSize: 11 }} tickFormatter={v => formatCompact(Number(v))} />
                  <YAxis yAxisId="r" orientation="right" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v: any, name: any) => name === 'ยอดขาย' ? formatCurrency(Number(v)) : formatNumber(Number(v))} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar yAxisId="l" dataKey="sales" name="ยอดขาย" fill={GREEN} radius={[3, 3, 0, 0]} maxBarSize={22} />
                  <Line yAxisId="r" type="linear" dataKey="orders" name="ออเดอร์" stroke="#1B3A8C" strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="glass-card p-4">
            <h3 className="text-sm font-bold text-gray-800 mb-3">ตารางรายวัน</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[720px] tabular-nums">
                <thead>
                  <tr className="text-gray-500 border-b border-gray-200">
                    <th className="text-left py-2 pr-3">วันที่</th>
                    <th className="text-right py-2 pr-3">ยอดขาย</th>
                    <th className="text-right py-2 pr-3">ออเดอร์</th>
                    <th className="text-right py-2 pr-3">เฉลี่ย/ออเดอร์</th>
                    <th className="text-right py-2 pr-3">ต้นทุน {LINE_COGS_PCT}%</th>
                    <th className="text-right py-2 pr-3">ของแถม {LINE_GIFT_PCT}%</th>
                    <th className="text-right py-2 pr-3">ค่าใช้จ่าย</th>
                    <th className="text-right py-2">เหลือ</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-gray-200 bg-soft font-bold text-gray-800">
                    <td className="py-2 pr-3">รวมช่วงนี้</td>
                    <td className="py-2 pr-3 text-right" style={{ color: DARK }}>{formatCurrency(s.sales)}</td>
                    <td className="py-2 pr-3 text-right">{s.orders != null ? formatNumber(s.orders) : '—'}</td>
                    <td className="py-2 pr-3 text-right">{s.aov != null ? formatCurrency(s.aov) : '—'}</td>
                    <td className="py-2 pr-3 text-right">{formatCurrency(s.cogs)}</td>
                    <td className="py-2 pr-3 text-right">{formatCurrency(s.gift)}</td>
                    <td className="py-2 pr-3 text-right">{formatCurrency(s.expense)}</td>
                    <td className="py-2 text-right" style={{ color: leftColor(s.left) }}>{formatCurrency(s.left)}</td>
                  </tr>
                  {visible.map(d => (
                    <tr key={d.date} className="border-b border-gray-100 table-row-hover text-gray-600">
                      <td className="py-2 pr-3 text-gray-700">{d.date}{d.date === data.now.today ? ' (วันนี้)' : ''}</td>
                      <td className="py-2 pr-3 text-right font-medium" style={{ color: d.sales ? DARK : '#64748b' }}>{d.sales != null ? formatCurrency(d.sales) : '—'}</td>
                      <td className="py-2 pr-3 text-right">{d.orders != null ? formatNumber(d.orders) : '—'}</td>
                      <td className="py-2 pr-3 text-right">{d.sales != null && d.orders ? formatCurrency(d.sales / d.orders) : '—'}</td>
                      <td className="py-2 pr-3 text-right">{d.cogs != null ? formatCurrency(d.cogs) : '—'}</td>
                      <td className="py-2 pr-3 text-right">{d.gift != null ? formatCurrency(d.gift) : '—'}</td>
                      <td className="py-2 pr-3 text-right">{d.expense != null ? formatCurrency(d.expense) : '—'}</td>
                      <td className="py-2 text-right font-bold" style={{ color: d.left != null ? leftColor(d.left) : '#64748b' }}>{d.left != null ? formatCurrency(d.left) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {s.days.length > SHOW && (
              <button onClick={() => setShowAll(v => !v)} className="mt-2 text-xs text-gray-500 hover:text-gray-800 underline">
                {showAll ? `ย่อเหลือ ${SHOW} วัน` : `แสดงทั้งหมด ${s.days.length} วัน`}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
