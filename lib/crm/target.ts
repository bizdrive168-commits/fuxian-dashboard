// เป้ายอดขายรายเดือน (Sales Target) + คาดการณ์ยอดปิดเดือน (Run-rate Forecast)
// เก็บในตาราง crm_agent_days แถวพิเศษ agent = TARGET_ROW, entry_date = วันที่ 1 ของเดือน
import { CENTER, InputError, type AgentDay } from './model'

export const TARGET_ROW = '#TARGET'
export interface MonthTarget { month: string; team: number | null; agents: Record<string, number>; revision: number; updatedAt: string | null; actor: string | null }

const days = (month: string) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate() }
/** วันทำงานของเดือน (จันทร์–เสาร์ ทีมไม่ทำงานวันอาทิตย์) */
export function workdays(month: string): string[] {
  const out: string[] = []
  for (let d = 1; d <= days(month); d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`
    if (new Date(date + 'T00:00:00Z').getUTCDay() !== 0) out.push(date)
  }
  return out
}

export interface Forecast {
  month: string; sales: number; reportDays: number; remainingDays: number; runRate: number | null
  projected: number | null; target: number | null; achievement: number | null; projectedAchievement: number | null
  gap: number | null; needPerDay: number | null; complete: boolean
}
/** asOf = วันล่าสุดที่มีข้อมูล · วันทำงานที่เหลือ = จ.–ส. หลัง asOf จนสิ้นเดือน · run-rate = ยอดที่ทำได้ ÷ จำนวนวันที่มีรายงาน */
export function forecast(rows: AgentDay[], reportDays: string[], month: string, asOf: string, target: number | null, agent?: string): Forecast {
  const mine = rows.filter(r => r.date.startsWith(month) && (agent === undefined || r.agent === agent))
  const sales = mine.reduce((s, r) => s + r.sales, 0)
  const rd = agent === undefined || agent === CENTER ? reportDays.filter(d => d.startsWith(month)).length : new Set(mine.map(r => r.date)).size
  const remainingDays = workdays(month).filter(d => d > asOf).length
  const runRate = rd ? sales / rd : null
  const projected = runRate === null ? null : sales + runRate * remainingDays
  const t = target && target > 0 ? target : null
  return {
    month, sales, reportDays: rd, remainingDays, runRate, projected, target: t,
    achievement: t ? sales / t : null, projectedAchievement: t && projected !== null ? projected / t : null,
    gap: t ? Math.max(0, t - sales) : null, needPerDay: t && remainingDays ? Math.max(0, t - sales) / remainingDays : null,
    complete: remainingDays === 0,
  }
}

export function validateTarget(body: any): { month: string; team: number | null; agents: Record<string, number>; expectedRevision: number } {
  const month = typeof body?.month === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(body.month) ? body.month : null
  if (!month) throw new InputError('เดือนไม่ถูกต้อง')
  const amount = (v: unknown, label: string) => {
    if (v === null || v === undefined || v === '') return null
    const n = Number(v)
    if (!Number.isFinite(n) || n < 0 || n > 1_000_000_000) throw new InputError(`${label}ต้องเป็นตัวเลขไม่ติดลบ`)
    return Math.round(n)
  }
  const team = amount(body.team, 'เป้าทีม')
  const agents: Record<string, number> = {}
  for (const [k, v] of Object.entries(body.agents ?? {})) {
    if (!/^[A-Za-z0-9ก-๙ ._-]{1,40}$/.test(k)) throw new InputError('ชื่อพนักงานไม่ถูกต้อง')
    const n = amount(v, `เป้าของ ${k} `)
    if (n) agents[k] = n
  }
  const expectedRevision = Number(body.expectedRevision ?? 0)
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) throw new InputError('ข้อมูลไม่ถูกต้อง')
  return { month, team, agents, expectedRevision }
}
