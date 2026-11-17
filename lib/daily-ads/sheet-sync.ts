import { createHmac, timingSafeEqual } from 'node:crypto'
import { sheetPlan, SHEET_ID, type SheetJob } from './sheet-plan'
import { claimSheetJobs, finishSheetJob } from './store'
export function sheetSyncConfigured() { return Boolean(process.env.GOOGLE_SHEETS_SYNC_URL?.startsWith('https://script.google.com/macros/s/') && (process.env.GOOGLE_SHEETS_SYNC_SECRET?.length ?? 0) >= 32) }
export async function writeSheetJob(job: SheetJob) {
  if (!sheetSyncConfigured()) throw new Error('ยังไม่ได้เชื่อมสิทธิ์เขียน Google Sheets')
  const cells = sheetPlan(job)
  const payload = JSON.stringify({ ...job, spreadsheetId: SHEET_ID, cells })
  const timestamp = String(Date.now()), secret = process.env.GOOGLE_SHEETS_SYNC_SECRET!
  const signature = createHmac('sha256', secret).update('bizdrive-sheet-sync-v1\n' + timestamp + '\n' + payload).digest('hex')
  const response = await fetch(process.env.GOOGLE_SHEETS_SYNC_URL!, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ timestamp, signature, payload }), cache: 'no-store', signal: AbortSignal.timeout(35000) })
  if (!response.ok) throw new Error('Google Sheets ตอบกลับไม่สำเร็จ')
  let result
  try { result = await response.json() } catch { throw new Error('Google Sheets ยังไม่อนุญาตให้เชื่อมต่อ') }
  if (!result.ok) throw new Error(typeof result.error === 'string' ? result.error : 'อัปเดตชีตไม่สำเร็จ')
  if (result.key !== job.key || result.kind !== job.kind || result.revision < job.revision || result.spreadsheetId !== SHEET_ID) throw new Error('ผลยืนยันจากชีตไม่ตรงกับรายการที่ส่ง')
  return result
}
export async function flushSheetSync(limit = 1, only?: { kind?: string; key?: string; month?: string }) {
  const started = Date.now()
  let synced = 0, processed = 0
  while (processed < Math.min(limit, 3) && Date.now() - started < 15000) {
    const [job] = await claimSheetJobs(1, only)
    if (!job) break
    processed++
    try { await writeSheetJob(job); await finishSheetJob(job, null); synced++ }
    catch (e) { await finishSheetJob(job, e instanceof Error ? e.message : 'ส่งข้อมูลไม่สำเร็จ') }
  }
  return { processed, synced }
}
export function verifySheetRetry(raw: string, timestamp: string, signature: string, secret: string, now = Date.now()) {
  if (secret.length < 32 || !/^\d{13}$/.test(timestamp) || Math.abs(now - Number(timestamp)) > 60000 || !/^[a-f0-9]{64}$/.test(signature)) return false
  const expected = createHmac('sha256', secret).update('bizdrive-sheet-cron-v1\n' + timestamp + '\n' + raw).digest()
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'))
}
