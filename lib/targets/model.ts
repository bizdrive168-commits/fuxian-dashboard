// เป้ายอดขาย — ส่วนคำนวณล้วน ๆ (ไม่แตะ DB) ใช้ทั้งฝั่ง API และหน้าเว็บ
// หลักคิด: เป้าตั้ง "รายเดือนต่อช่องทาง" แล้วกระจายลงเป็นเป้ารายวันตามน้ำหนักวัน
// (ปกติทุกวันเท่ากัน · วันพิเศษเช่น 11.11 ตั้งเป็นกี่เท่าของวันปกติได้)
// เป้ารายสัปดาห์ / ช่วงที่เลือกเอง = ผลรวมเป้ารายวันในช่วงนั้น จึงตรงกับเป้าเดือนเสมอ

export const TARGET_CHANNELS = [
  { key: 'shopee', label: 'Shopee', color: '#EE4D2D', source: 'ซิงก์อัตโนมัติจาก Shopee' },
  { key: 'lazada', label: 'Lazada', color: '#0F146E', source: 'ซิงก์อัตโนมัติจาก Lazada' },
  { key: 'tiktok', label: 'TikTok', color: '#111827', source: 'ซิงก์อัตโนมัติจาก TikTok Shop' },
  { key: 'facebook', label: 'Facebook', color: '#1877F2', source: 'ระบบออเดอร์ (กลุ่ม Telegram) ตั้งแต่ 22 ต.ค. 69 · ก่อนหน้านั้นหน้าบันทึกยอดขาย' },
  { key: 'line', label: 'LINE', color: '#06C755', source: 'ระบบออเดอร์ (กลุ่ม Telegram) ตั้งแต่ 22 ต.ค. 69 · ก่อนหน้านั้นหน้าบันทึกยอดขาย' },
  { key: 'crm', label: 'CRM', color: '#9333EA', source: 'หน้าบันทึกยอดขายรายวัน' },
] as const
export type TargetChannel = typeof TARGET_CHANNELS[number]['key']
export const CHANNEL_KEYS = TARGET_CHANNELS.map(c => c.key) as TargetChannel[]
export const MARKETPLACE_KEYS: TargetChannel[] = ['shopee', 'lazada', 'tiktok']

/** ชื่อช่องทางในหน้าบันทึกยอดขายรายวัน → key ของหน้านี้ */
export const SHEET_CHANNEL: Record<string, TargetChannel> = {
  Facebook: 'facebook', Line: 'line', Tiktok: 'tiktok', Shopee: 'shopee', Lazada: 'lazada', CRM: 'crm',
}

export interface MonthTarget {
  /** เป้ารายเดือนต่อช่องทาง (บาท) — ช่องที่ไม่กรอก = ไม่มีเป้า */
  channels: Partial<Record<TargetChannel, number>>
  /** น้ำหนักวันพิเศษ: '2026-11-11': 3 = วันนั้นเป้า 3 เท่าของวันปกติ (ไม่ใส่ = 1) */
  dayWeights?: Record<string, number>
  note?: string
}
export interface TargetConfig { version: 1; months: Record<string, MonthTarget> }
export const emptyConfig = (): TargetConfig => ({ version: 1, months: {} })

export class TargetInputError extends Error {}

const MONTH_RE = /^(20\d{2})-(0[1-9]|1[0-2])$/
const DATE_RE = /^20\d{2}-\d{2}-\d{2}$/
export const MAX_TARGET = 1e10

export function isMonth(v: unknown): v is string { return typeof v === 'string' && MONTH_RE.test(v) }
export function isDate(v: unknown): v is string {
  return typeof v === 'string' && DATE_RE.test(v) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v
}

/** ตรวจค่าที่ส่งมาจากฟอร์มตั้งเป้า 1 เดือน — ปฏิเสธทุกอย่างที่ไม่ใช่ตัวเลข ≥ 0 */
export function validateMonthTarget(month: unknown, input: unknown): { month: string; target: MonthTarget | null } {
  if (!isMonth(month)) throw new TargetInputError('เดือนต้องอยู่ในรูป YYYY-MM')
  if (input === null) return { month, target: null } // ล้างเป้าเดือนนี้
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TargetInputError('รูปแบบข้อมูลไม่ถูกต้อง')
  const raw = input as Record<string, unknown>
  const rawChannels = raw.channels && typeof raw.channels === 'object' && !Array.isArray(raw.channels) ? raw.channels as Record<string, unknown> : {}
  const channels: MonthTarget['channels'] = {}
  for (const key of Object.keys(rawChannels)) {
    if (!CHANNEL_KEYS.includes(key as TargetChannel)) throw new TargetInputError(`ไม่รู้จักช่องทาง ${key}`)
    const v = rawChannels[key]
    if (v === null || v === undefined || v === '') continue
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > MAX_TARGET) throw new TargetInputError('เป้าต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป')
    channels[key as TargetChannel] = Math.round(v * 100) / 100
  }
  if (!Object.keys(channels).length) throw new TargetInputError('กรอกเป้าอย่างน้อย 1 ช่องทาง')
  const dayWeights: Record<string, number> = {}
  if (raw.dayWeights !== undefined && raw.dayWeights !== null) {
    if (typeof raw.dayWeights !== 'object' || Array.isArray(raw.dayWeights)) throw new TargetInputError('รูปแบบวันพิเศษไม่ถูกต้อง')
    for (const [date, w] of Object.entries(raw.dayWeights as Record<string, unknown>)) {
      if (!isDate(date) || date.slice(0, 7) !== month) throw new TargetInputError(`วันพิเศษ ${date} ต้องอยู่ในเดือน ${month}`)
      if (typeof w !== 'number' || !Number.isFinite(w) || w < 0 || w > 50) throw new TargetInputError('น้ำหนักวันพิเศษต้องอยู่ระหว่าง 0 ถึง 50 เท่า')
      if (w !== 1) dayWeights[date] = Math.round(w * 100) / 100
    }
  }
  if (Object.keys(dayWeights).length && monthDates(month).every(d => (dayWeights[d] ?? 1) === 0)) throw new TargetInputError('ต้องมีอย่างน้อย 1 วันที่น้ำหนักมากกว่า 0')
  const note = typeof raw.note === 'string' ? raw.note.trim().slice(0, 500) : ''
  return { month, target: { channels, ...(Object.keys(dayWeights).length ? { dayWeights } : {}), ...(note ? { note } : {}) } }
}

/** อ่าน config ที่เก็บไว้แบบไม่เชื่อใจ — แถวที่เสียข้ามไป ไม่ทำให้ทั้งหน้าล่ม */
export function parseConfig(raw: unknown): TargetConfig {
  const cfg = emptyConfig()
  const months = raw && typeof raw === 'object' ? (raw as any).months : null
  if (!months || typeof months !== 'object') return cfg
  for (const [m, t] of Object.entries(months)) {
    try { const v = validateMonthTarget(m, t); if (v.target) cfg.months[m] = v.target } catch { /* ข้ามเดือนที่ข้อมูลเสีย */ }
  }
  return cfg
}

// ── วันที่ (ทุกอย่างเป็นสตริง YYYY-MM-DD ตามปฏิทินไทย) ─────────────────────────
const DAY = 86_400_000
export const toUtc = (d: string) => Date.parse(d + 'T00:00:00Z')
export const fromUtc = (t: number) => new Date(t).toISOString().slice(0, 10)
export const addDays = (d: string, n: number) => fromUtc(toUtc(d) + n * DAY)
export const daysBetween = (from: string, to: string) => Math.round((toUtc(to) - toUtc(from)) / DAY) + 1
export function dateRange(from: string, to: string): string[] {
  const out: string[] = []
  for (let t = toUtc(from); t <= toUtc(to); t += DAY) out.push(fromUtc(t))
  return out
}
export const monthDays = (month: string) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate()
export const monthStart = (month: string) => `${month}-01`
export const monthEnd = (month: string) => `${month}-${String(monthDays(month)).padStart(2, '0')}`
export const monthDates = (month: string) => dateRange(monthStart(month), monthEnd(month))
export function addMonths(month: string, n: number) {
  const d = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}
/** สัปดาห์เริ่มวันจันทร์ */
export function weekStart(date: string) {
  const dow = new Date(toUtc(date)).getUTCDay() // 0 = อาทิตย์
  return addDays(date, -((dow + 6) % 7))
}
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = []
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = addMonths(m, 1)) out.push(m)
  return out
}
/** วันนี้ + สัดส่วนของวันที่ผ่านไปแล้ว ตามเวลาไทย */
export function thaiNow(now = Date.now()) {
  const th = new Date(now + 7 * 3600_000)
  const today = th.toISOString().slice(0, 10)
  const fraction = (th.getUTCHours() * 3600 + th.getUTCMinutes() * 60 + th.getUTCSeconds()) / 86400
  return { today, fraction }
}

// ── เป้า: เดือนไหนใช้เป้าอะไร ────────────────────────────────────────────────
export type TargetSource =
  | { kind: 'saved' }                      // ตั้งในหน้านี้สำหรับเดือนนี้
  | { kind: 'sheet' }                      // ตั้งไว้ในหน้าบันทึกยอดขายรายวันของเดือนนี้
  | { kind: 'carried'; from: string; origin: 'saved' | 'sheet' } // ยกมาจากเดือนก่อน
  | { kind: 'none' }
export interface ResolvedMonth { month: string; target: MonthTarget | null; source: TargetSource }

/** เดือนที่ไม่ได้ตั้งเป้า → ยกเป้าเดือนล่าสุดก่อนหน้ามาใช้ (บอกที่มาชัด ๆ บนหน้าจอ)
 *  เดือนก่อนที่เคยมีเป้าใด ๆ = ไม่มีเป้า (ไม่ย้อนเอาเป้าปัจจุบันไปตัดสินอดีต) */
export function resolveMonths(months: string[], config: TargetConfig, sheetTargets: Record<string, MonthTarget> = {}): Record<string, ResolvedMonth> {
  const own = (m: string): { target: MonthTarget; origin: 'saved' | 'sheet' } | null =>
    config.months[m] ? { target: config.months[m], origin: 'saved' } : sheetTargets[m] ? { target: sheetTargets[m], origin: 'sheet' } : null
  const known = [...new Set([...Object.keys(config.months), ...Object.keys(sheetTargets)])].sort()
  const out: Record<string, ResolvedMonth> = {}
  for (const m of months) {
    const mine = own(m)
    if (mine) { out[m] = { month: m, target: mine.target, source: { kind: mine.origin } }; continue }
    const prev = known.filter(k => k < m).at(-1)
    const carried = prev ? own(prev) : null
    // วันพิเศษเป็นของเดือนนั้น ๆ ไม่ยกข้ามเดือน
    out[m] = carried && prev
      ? { month: m, target: { channels: carried.target.channels }, source: { kind: 'carried', from: prev, origin: carried.origin } }
      : { month: m, target: null, source: { kind: 'none' } }
  }
  return out
}

/** เป้ารายวันต่อช่องทาง = เป้าเดือน × น้ำหนักวันนั้น ÷ น้ำหนักรวมทั้งเดือน */
export function dailyTargets(month: string, target: MonthTarget | null): Record<string, Partial<Record<TargetChannel, number>>> {
  const dates = monthDates(month)
  const out: Record<string, Partial<Record<TargetChannel, number>>> = {}
  if (!target) { for (const d of dates) out[d] = {}; return out }
  const w = (d: string) => target.dayWeights?.[d] ?? 1
  const totalW = dates.reduce((s, d) => s + w(d), 0)
  for (const d of dates) {
    out[d] = {}
    for (const [ch, amount] of Object.entries(target.channels) as [TargetChannel, number][]) out[d][ch] = totalW > 0 ? amount * w(d) / totalW : 0
  }
  return out
}

// ── ยอดจริงรายวัน + การรวมเป็นช่วง ─────────────────────────────────────────
export interface DayRow {
  date: string
  /** ยอดขายจริงต่อช่อง — null = ยังไม่มีข้อมูลวันนั้น (ต่างจาก 0 = ขายไม่ได้) */
  actual: Partial<Record<TargetChannel, number | null>>
  target: Partial<Record<TargetChannel, number>>
  orders: Partial<Record<TargetChannel, number | null>>
  /** มาร์เก็ตเพลส: ยอดที่ลูกค้าจ่ายจริงจากระบบออเดอร์ (หลังหักยกเลิก/ยังไม่จ่าย/ส่วนลดแพลตฟอร์ม) — ไว้เทียบเท่านั้น */
  paid?: Partial<Record<TargetChannel, number>>
}

export interface PeriodStats {
  from: string; to: string
  actual: number; target: number; hasTarget: boolean
  /** ยอดเฉพาะวันที่มีเป้า — ใช้คิด % (เท่ากับ actual ถ้าทุกวันในช่วงมีเป้า) */
  comparedActual: number
  /** วันในช่วงที่ไม่มีเป้า (ยอดวันเหล่านั้นไม่ถูกนำมาคิด %) */
  untargetedDays: number
  orders: number
  /** % ของเป้าที่ทำได้ — null ถ้าไม่มีเป้า */
  pct: number | null
  remaining: number
  totalDays: number
  /** วันที่ผ่านไปแล้ว (นับเศษของวันนี้ด้วย) */
  elapsedDays: number
  /** วันที่ยังเหลือ รวมวันนี้ */
  daysLeft: number
  /** เป้าที่ "ควรได้ถึงตอนนี้" ตามสัดส่วนเวลาที่ผ่านไป */
  expectedToDate: number
  /** ยอดจริง − ควรได้ถึงตอนนี้ (บวก = นำหน้าเป้า) */
  gapToPace: number
  pacePct: number | null
  /** ต้องทำต่อวันจากนี้ไปถึงจะถึงเป้า */
  neededPerDay: number
  avgPerDay: number
  /** คาดการณ์ยอด (ของวันที่มีเป้า) สิ้นช่วง ถ้าขายเท่าค่าเฉลี่ยตอนนี้ */
  forecast: number
  forecastPct: number | null
  status: 'done-hit' | 'done-miss' | 'ahead' | 'on-track' | 'behind' | 'future' | 'no-target'
  /** วันที่มีข้อมูลยอดจริงอย่างน้อย 1 ช่อง / วันที่ควรมี (ถึงวันนี้) */
  dataDays: number; expectedDataDays: number
  byChannel: Record<string, { actual: number; comparedActual: number; target: number; pct: number | null; dataDays: number; lastDate: string | null }>
}

const sumCh = (rec: Partial<Record<TargetChannel, number | null>>, chs: TargetChannel[]) => chs.reduce((s, c) => s + (rec[c] ?? 0), 0)

export function periodStats(rows: DayRow[], from: string, to: string, channels: TargetChannel[], now: { today: string; fraction: number }): PeriodStats {
  const inRange = rows.filter(r => r.date >= from && r.date <= to)
  const totalDays = daysBetween(from, to)
  const notStarted = from > now.today
  const finished = to < now.today
  // วันที่มีเป้า = ฐานที่ใช้คิด % / ควรได้ถึงตอนนี้ / คาดการณ์
  // ช่วงที่คร่อมเดือนที่ไม่มีเป้า ห้ามเอายอดของวันไม่มีเป้ามาหารเป้า (เคยได้ 136% ทั้งที่จริงไม่ถึง)
  const targeted = inRange.filter(r => sumCh(r.target, channels) > 0)
  const hasTarget = targeted.length > 0
  const basis = hasTarget ? targeted : inRange
  const elapsedOf = (list: DayRow[]) => list.reduce((s, r) => s + (r.date < now.today ? 1 : r.date === now.today ? now.fraction : 0), 0)
  const elapsedDays = elapsedOf(inRange)
  const basisElapsed = elapsedOf(basis)
  const expectedToDate = basis.reduce((s, r) => s + sumCh(r.target, channels) * (r.date < now.today ? 1 : r.date === now.today ? now.fraction : 0), 0)
  const actual = inRange.reduce((s, r) => s + sumCh(r.actual, channels), 0)
  const comparedActual = basis.reduce((s, r) => s + sumCh(r.actual, channels), 0)
  const target = inRange.reduce((s, r) => s + sumCh(r.target, channels), 0)
  const orders = inRange.reduce((s, r) => s + sumCh(r.orders, channels), 0)
  const remaining = Math.max(0, target - comparedActual)
  const daysLeft = basis.filter(r => r.date >= now.today).length
  const avgPerDay = elapsedDays > 0 ? actual / elapsedDays : 0
  const basisAvg = basisElapsed > 0 ? comparedActual / basisElapsed : 0
  const forecast = finished ? comparedActual : notStarted ? 0 : comparedActual + basisAvg * Math.max(0, basis.length - basisElapsed)
  // ช่วงที่ยังไม่เริ่ม ไม่มี % ให้คิด (โชว์ 0% จะอ่านเป็น "พลาดเป้า")
  const pct = hasTarget && !notStarted ? comparedActual / target * 100 : null
  const pacePct = expectedToDate > 0 ? comparedActual / expectedToDate * 100 : null
  let status: PeriodStats['status']
  if (!hasTarget) status = 'no-target'
  else if (notStarted) status = 'future'
  else if (comparedActual >= target) status = 'done-hit'
  else if (finished) status = 'done-miss'
  else if ((pacePct ?? 0) >= 105) status = 'ahead'
  else if ((pacePct ?? 0) >= 95) status = 'on-track'
  else status = 'behind'

  const byChannel: PeriodStats['byChannel'] = {}
  for (const c of channels) {
    const a = inRange.reduce((s, r) => s + (r.actual[c] ?? 0), 0)
    const t = inRange.reduce((s, r) => s + (r.target[c] ?? 0), 0)
    const ca = inRange.filter(r => (r.target[c] ?? 0) > 0).reduce((s, r) => s + (r.actual[c] ?? 0), 0)
    const withData = inRange.filter(r => r.actual[c] !== null && r.actual[c] !== undefined)
    const lastDate = rows.filter(r => r.date <= to && r.actual[c] !== null && r.actual[c] !== undefined).at(-1)?.date ?? null
    byChannel[c] = { actual: a, comparedActual: ca, target: t, pct: t > 0 && !notStarted ? ca / t * 100 : null, dataDays: withData.length, lastDate }
  }
  const expectedDataDays = inRange.filter(r => r.date <= now.today).length
  const dataDays = inRange.filter(r => r.date <= now.today && channels.some(c => r.actual[c] !== null && r.actual[c] !== undefined)).length
  return {
    from, to, actual, comparedActual, untargetedDays: hasTarget ? inRange.length - targeted.length : 0,
    target, hasTarget, orders, pct, remaining, totalDays, elapsedDays, daysLeft,
    expectedToDate, gapToPace: comparedActual - expectedToDate, pacePct,
    neededPerDay: daysLeft > 0 ? remaining / daysLeft : 0,
    avgPerDay, forecast, forecastPct: hasTarget && !notStarted ? forecast / target * 100 : null,
    status, dataDays, expectedDataDays, byChannel,
  }
}

/** ช่วงของมุมมอง (วัน/สัปดาห์/เดือน) ที่มีวันที่ anchor อยู่ */
export type ViewMode = 'day' | 'week' | 'month' | 'custom'
export function periodOf(mode: Exclude<ViewMode, 'custom'>, anchor: string): { from: string; to: string } {
  if (mode === 'day') return { from: anchor, to: anchor }
  if (mode === 'week') { const s = weekStart(anchor); return { from: s, to: addDays(s, 6) } }
  const m = anchor.slice(0, 7)
  return { from: monthStart(m), to: monthEnd(m) }
}
export function shiftAnchor(mode: Exclude<ViewMode, 'custom'>, anchor: string, n: number) {
  if (mode === 'day') return addDays(anchor, n)
  if (mode === 'week') return addDays(anchor, 7 * n)
  const m = addMonths(anchor.slice(0, 7), n)
  return `${m}-${String(Math.min(+anchor.slice(8, 10), monthDays(m))).padStart(2, '0')}`
}
/** ช่วงย้อนหลังที่โชว์ในตารางประวัติ (ล่าสุดอยู่บน) */
export function historyPeriods(mode: Exclude<ViewMode, 'custom'>, anchor: string, count: number) {
  return Array.from({ length: count }, (_, i) => periodOf(mode, shiftAnchor(mode, anchor, -i)))
}
