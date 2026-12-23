'use client'
// 🎯 Sales Target & Forecast — เป้ายอดขายรายเดือน + คาดการณ์ยอดปิดเดือน (Run-rate)
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Target, Pencil } from 'lucide-react'
import { CENTER, agentLabel, type AgentDay } from '@/lib/crm/model'
import { forecast, workdays, type Forecast, type MonthTarget } from '@/lib/crm/target'

const MONTHS_FULL = ['', 'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม']
const monthName = (m: string) => { const [y, mm] = m.split('-').map(Number); return `${MONTHS_FULL[mm]} ${y + 543}` }
const baht = (n: number | null) => n === null ? '—' : Math.round(n).toLocaleString('th-TH')
const pct = (n: number | null) => n === null ? '—' : (n * 100).toFixed(0) + '%'
const tone = (f: Forecast) => f.projectedAchievement === null ? 'bg-blue-600' : f.projectedAchievement >= 1 ? 'bg-green-600' : f.projectedAchievement >= 0.9 ? 'bg-amber-500' : 'bg-red-500'
const status = (f: Forecast) => f.projectedAchievement === null ? null : f.complete
  ? (f.achievement! >= 1 ? ['ถึงเป้า (Achieved)', 'text-green-700 bg-green-50'] : ['ไม่ถึงเป้า (Missed)', 'text-red-700 bg-red-50'])
  : f.projectedAchievement >= 1 ? ['มาตามเป้า (On track)', 'text-green-700 bg-green-50'] : f.projectedAchievement >= 0.9 ? ['ต้องเร่งนิดหน่อย (At risk)', 'text-amber-800 bg-amber-50'] : ['ต้องเร่งยอด (Push needed)', 'text-red-700 bg-red-50']

function Bar({ f }: { f: Forecast }) {
  if (!f.target) return null
  const done = Math.min(1, f.sales / f.target), proj = Math.min(1, (f.projected ?? 0) / f.target)
  return <div className="relative h-3 rounded-full bg-gray-100 overflow-hidden" role="img" aria-label={`ทำได้ ${pct(f.achievement)} ของเป้า คาดว่าปิดเดือนที่ ${pct(f.projectedAchievement)}`}>
    <div className={`absolute inset-y-0 left-0 opacity-25 ${tone(f)}`} style={{ width: `${proj * 100}%` }} />
    <div className={`absolute inset-y-0 left-0 ${tone(f)}`} style={{ width: `${done * 100}%` }} />
  </div>
}

export function TargetPanel({ rows, days, month, targets, user, dbReady, onSaved }: { rows: AgentDay[]; days: string[]; month: string; targets: MonthTarget[]; user: { name: string } | null; dbReady: boolean; onSaved: () => void }) {
  const t = targets.find(x => x.month === month)
  const monthDays = days.filter(d => d.startsWith(month))
  const asOf = monthDays.at(-1) ?? `${month}-00`
  const team = useMemo(() => forecast(rows, days, month, asOf, t?.team ?? null), [rows, days, month, asOf, t])
  const agents = useMemo(() => [...new Set(rows.filter(r => r.date.startsWith(month) && r.agent !== CENTER).map(r => r.agent))].sort()
    .concat(Object.keys(t?.agents ?? {}).filter(a => !rows.some(r => r.date.startsWith(month) && r.agent === a)))
    .map(a => ({ agent: a, f: forecast(rows, days, month, asOf, t?.agents[a] ?? null, a) })), [rows, days, month, asOf, t])
  const center = rows.filter(r => r.date.startsWith(month) && r.agent === CENTER).reduce((s, r) => s + r.sales, 0)
  const [edit, setEdit] = useState(false)
  const [form, setForm] = useState<{ team: string; agents: Record<string, string> }>({ team: '', agents: {} })
  const [msg, setMsg] = useState(''), [err, setErr] = useState(''), [saving, setSaving] = useState(false)
  useEffect(() => { setEdit(false); setMsg(''); setErr('') }, [month])
  const open = () => { setForm({ team: t?.team ? String(t.team) : '', agents: Object.fromEntries(agents.map(a => [a.agent, t?.agents[a.agent] ? String(t.agents[a.agent]) : ''])) }); setEdit(true); setMsg(''); setErr('') }
  const agentSum = Object.values(form.agents).reduce((s, v) => s + (Number(v) || 0), 0)
  async function save(e: FormEvent) {
    e.preventDefault(); setSaving(true); setErr('')
    try {
      const r = await fetch('/api/crm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'target', month, team: form.team, agents: form.agents, expectedRevision: t?.revision ?? 0 }) })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'บันทึกไม่สำเร็จ')
      setEdit(false); setMsg('บันทึกเป้าแล้ว'); onSaved()
    } catch (e) { setErr(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ') } finally { setSaving(false) }
  }
  const st = status(team)
  const wd = workdays(month).length
  if (!monthDays.length) return null

  return <section className="glass-card p-5 space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="font-semibold flex items-center gap-2"><Target size={18} className="text-blue-700" aria-hidden />Sales Target & Forecast · เป้ายอดขายและคาดการณ์ปิดเดือน {monthName(month)}</h2>
        <p className="text-xs text-gray-500 mt-1">ข้อมูลถึงวันที่ {Number(asOf.slice(8))} · รายงานแล้ว {team.reportDays} วัน · เหลือวันทำงาน (จ.–ส.) {team.remainingDays} วัน จากทั้งเดือน {wd} วัน</p>
      </div>
      {!edit && <button onClick={open} className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800"><Pencil size={13} aria-hidden />{t?.team || Object.keys(t?.agents ?? {}).length ? 'แก้เป้า' : 'ตั้งเป้าเดือนนี้'}</button>}
    </div>
    {msg && <p role="status" className="text-xs text-green-700">{msg}</p>}

    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-xl border border-gray-100 bg-white p-4"><div className="text-xs text-gray-500">ยอดขายเดือนนี้ (MTD Sales)</div><div className="text-2xl font-bold mt-1 tabular-nums">{baht(team.sales)}</div><div className="text-xs text-gray-500 mt-1">{team.target ? <>เป้า {baht(team.target)} · ทำได้ <b className="text-gray-800">{pct(team.achievement)}</b></> : 'ยังไม่ได้ตั้งเป้าทีม'}</div></div>
      <div className="rounded-xl border border-gray-100 bg-white p-4"><div className="text-xs text-gray-500">{team.complete ? 'ยอดปิดเดือน (Final)' : 'คาดการณ์ปิดเดือน (Run-rate Forecast)'}</div><div className="text-2xl font-bold mt-1 tabular-nums">{baht(team.projected)}</div><div className="text-xs text-gray-500 mt-1">{team.target ? <>คิดเป็น <b className="text-gray-800">{pct(team.projectedAchievement)}</b> ของเป้า</> : 'ถ้าขายได้เท่าค่าเฉลี่ยทุกวันที่เหลือ'}</div></div>
      <div className="rounded-xl border border-gray-100 bg-white p-4"><div className="text-xs text-gray-500">ขายได้เฉลี่ยต่อวัน (Daily Run-rate)</div><div className="text-2xl font-bold mt-1 tabular-nums">{baht(team.runRate)}</div><div className="text-xs text-gray-500 mt-1">ยอดเดือนนี้ ÷ {team.reportDays} วันที่มีรายงาน</div></div>
      <div className="rounded-xl border border-gray-100 bg-white p-4"><div className="text-xs text-gray-500">ต้องทำต่อวันเพื่อถึงเป้า (Required Daily)</div><div className="text-2xl font-bold mt-1 tabular-nums">{team.target ? team.gap === 0 ? 'ถึงเป้าแล้ว 🎉' : team.needPerDay === null ? '—' : baht(team.needPerDay) : '—'}</div><div className="text-xs text-gray-500 mt-1">{team.target && team.gap ? `ขาดอีก ${baht(team.gap)} บาท ใน ${team.remainingDays} วัน` : team.target ? '' : 'ตั้งเป้าเพื่อดูตัวเลขนี้'}</div></div>
    </div>
    {team.target && <div className="space-y-1.5"><Bar f={team} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500"><span>แถบเข้ม = ทำได้แล้ว · แถบจาง = คาดการณ์ถึงสิ้นเดือน</span>{st && <span className={`rounded-full px-2.5 py-1 font-semibold ${st[1]}`}>{st[0]}</span>}</div>
      {team.needPerDay !== null && team.runRate !== null && team.gap! > 0 && !team.complete && <p className="text-xs text-gray-600">{team.needPerDay > team.runRate ? <>ต้องเพิ่มยอดต่อวันอีก <b className="text-red-700">{baht(team.needPerDay - team.runRate)} บาท</b> (+{pct(team.needPerDay / team.runRate - 1)}) จากค่าเฉลี่ยตอนนี้</> : <>ถ้ารักษาค่าเฉลี่ยนี้ไว้ จะ<b className="text-green-700">ถึงเป้า</b>ก่อนสิ้นเดือน</>}</p>}
    </div>}

    <div className="overflow-x-auto"><table className="tbl w-full text-sm whitespace-nowrap tabular-nums">
      <thead><tr className="text-left text-xs text-gray-500 border-b">{['พนักงาน', 'ยอดเดือนนี้', 'เป้า', 'ทำได้', 'คาดการณ์ปิดเดือน', '% ของเป้า (คาด)', 'ต้องทำ/วัน', 'สถานะ'].map((h, i) => <th key={h} className={`py-2 px-2 font-medium ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
      <tbody>
        {agents.map(({ agent, f }) => { const s = status(f); return <tr key={agent} className="border-b border-gray-100">
          <td className="py-2.5 px-2 font-medium">{agentLabel(agent)}<span className="block text-[11px] font-normal text-gray-400">ทำงาน {f.reportDays} วัน</span></td>
          <td className="px-2 text-right">{baht(f.sales)}</td><td className="px-2 text-right">{baht(f.target)}</td>
          <td className="px-2 text-right w-36">{f.target ? <div className="space-y-1"><span>{pct(f.achievement)}</span><Bar f={f} /></div> : <span className="text-gray-400">ยังไม่ตั้ง</span>}</td>
          <td className="px-2 text-right">{baht(f.projected)}</td><td className="px-2 text-right">{pct(f.projectedAchievement)}</td>
          <td className="px-2 text-right">{f.target ? f.gap === 0 ? 'ถึงแล้ว' : baht(f.needPerDay) : '—'}</td>
          <td className="px-2 text-right">{s ? <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${s[1]}`}>{s[0]}</span> : '—'}</td>
        </tr> })}
        {center > 0 && <tr className="border-b border-gray-100 text-gray-500"><td className="py-2.5 px-2">ศูนย์ (Center)</td><td className="px-2 text-right">{baht(center)}</td><td colSpan={6} className="px-2 text-right text-xs">ไม่มีเป้ารายคน · นับรวมในยอดทีม</td></tr>}
      </tbody>
    </table></div>
    <p className="text-xs text-gray-500">คาดการณ์แบบ run-rate: ยอดที่ทำได้ ÷ จำนวนวันที่มีรายงาน × วันทำงานที่เหลือ (จ.–ส.) บวกยอดที่ทำได้แล้ว · ถ้ามีวันหยุดพิเศษ ยอดจริงจะต่ำกว่าคาดการณ์เล็กน้อย</p>

    {edit && <form onSubmit={save} className="rounded-xl border border-blue-100 bg-blue-50/50 p-4 space-y-3">
      {!user && <p className="text-sm text-blue-900"><a href="/api/employee-auth/start" className="font-semibold underline">เข้าสู่ระบบพนักงาน BizDrive</a> ก่อนตั้งเป้า</p>}
      {!dbReady && <p className="text-sm text-amber-800">ระบบบันทึกยังไม่พร้อม</p>}
      <fieldset disabled={!user || !dbReady || saving} className="space-y-3">
        <label className="block text-sm font-medium">เป้ายอดขายทีม {monthName(month)} (บาท)
          <input inputMode="numeric" value={form.team} onChange={e => setForm(f => ({ ...f, team: e.target.value.replace(/[^\d]/g, '') }))} placeholder="เช่น 250000" className="mt-1 block w-full max-w-xs rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm tabular-nums" />
        </label>
        <div className="grid gap-2 sm:grid-cols-3">{Object.keys(form.agents).map(a => <label key={a} className="text-xs text-gray-600">เป้า {agentLabel(a)}
          <input inputMode="numeric" value={form.agents[a]} onChange={e => setForm(f => ({ ...f, agents: { ...f.agents, [a]: e.target.value.replace(/[^\d]/g, '') } }))} className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm tabular-nums" />
        </label>)}</div>
        {agentSum > 0 && <p className="text-xs text-gray-500">รวมเป้ารายคน {baht(agentSum)} บาท{form.team && Number(form.team) !== agentSum ? ` · ${Number(form.team) > agentSum ? `น้อยกว่าเป้าทีม ${baht(Number(form.team) - agentSum)} (ส่วนนี้คาดว่ามาจากศูนย์)` : `มากกว่าเป้าทีม ${baht(agentSum - Number(form.team))}`}` : ''}</p>}
        {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
        <div className="flex gap-2"><button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'กำลังบันทึก…' : 'บันทึกเป้า'}</button><button type="button" onClick={() => setEdit(false)} className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm">ยกเลิก</button></div>
      </fieldset>
    </form>}
  </section>
}
