// รับรูปรายงานรายวันจากน้องฟ้าใส (LINE กลุ่ม NCP) → อ่านด้วย AI → ตรวจตัวเลข → บันทึกลง CRM → ส่งข้อความตอบกลับให้บอทโพสต์ในกลุ่ม
// เรียกจาก line-group-bot (Railway) ด้วย Authorization: Bearer CRM_INGEST_SECRET
// body: { messageId }  (บอทส่งแค่ id ข้อความรูป ฝั่งนี้ดึงรูปจาก LINE เอง)  หรือ { imageBase64, mimeType }  · ใส่ groupId / senderName ได้
import { timingSafeEqual } from 'node:crypto'
import { readAndCheck, toDay, toRange } from '@/lib/crm/ingest'
import { saveCampaignMonth, savedAgentDays, saveRangeReport, saveReportDay, missingTable } from '@/lib/crm/store'
import { agentLabel, CENTER } from '@/lib/crm/model'
import { campaignReply } from '@/lib/crm/campaign'
import { assemble, checkRange, rangeMatches, rangeReply } from '@/lib/crm/range'
import { productData } from '@/lib/crm/compare'

export const runtime = 'nodejs'
export const maxDuration = 60

const MONTHS = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
const thaiDate = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return `${dd} ${MONTHS[m]} ${String(y + 543).slice(2)}` }
const baht = (n: number) => n.toLocaleString('th-TH')
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

function authorized(req: Request) {
  const secret = process.env.CRM_INGEST_SECRET
  if (!secret) return false
  const given = Buffer.from(req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '')
  const want = Buffer.from(secret)
  return given.length === want.length && timingSafeEqual(given, want)
}

async function lineImage(messageId: string) {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN
  if (!token) throw new Error('LINE_CHANNEL_ACCESS_TOKEN is not set')
  if (!/^\d{1,30}$/.test(messageId)) throw new Error('messageId ไม่ถูกต้อง')
  const res = await fetch(`https://api-data.line.me/v2/bot/message/${messageId}/content`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`LINE content ${res.status}`)
  const mime = res.headers.get('content-type') ?? 'image/jpeg'
  if (!mime.startsWith('image/')) throw new Error(`ไม่ใช่รูป (${mime})`)
  return { image: new Uint8Array(await res.arrayBuffer()), mime }
}

export async function POST(req: Request) {
  if (!authorized(req)) return Response.json({ error: 'unauthorized' }, { status: 401 })
  let body: { messageId?: string; imageBase64?: string; mimeType?: string; groupId?: string; senderName?: string }
  try { body = await req.json() } catch { return Response.json({ error: 'bad json' }, { status: 400 }) }
  const allowed = (process.env.CRM_INGEST_GROUP_IDS ?? '').split(',').map(s => s.trim()).filter(Boolean)
  if (allowed.length && (!body.groupId || !allowed.includes(body.groupId))) return Response.json({ status: 'ignored', reason: 'group not allowed', replyText: null })

  try {
    const { image, mime } = body.messageId ? await lineImage(String(body.messageId))
      : body.imageBase64 ? { image: new Uint8Array(Buffer.from(body.imageBase64, 'base64')), mime: body.mimeType || 'image/jpeg' }
      : (() => { throw new Error('ต้องส่ง messageId หรือ imageBase64') })()
    if (image.byteLength > 8_000_000) return Response.json({ status: 'ignored', reason: 'image too large', replyText: null })

    const read = await readAndCheck(image, mime, today())
    const r = read.report
    // รูปอื่น ๆ ที่ไม่ใช่รายงาน (รูปสินค้า สลิป ฯลฯ) → เงียบ ไม่ตอบในกลุ่ม
    if (r.type === 'other') return Response.json({ status: 'ignored', reason: 'not a report', replyText: null })
    // ไม่มีช่วงวันที่บนหัวรูป = ไม่ใช่รูปสรุปของทีม (เช่น แคปหน้าเว็บ) → เงียบ
    if (r.type === 'summary' && (!r.from || !r.to)) return Response.json({ status: 'ignored', reason: 'no date range', replyText: null })
    if (r.type === 'summary' && read.blocking.length) {
      return Response.json({ status: 'rejected', from: r.from, to: r.to, blocking: read.blocking, warnings: read.warnings, model: read.model,
        replyText: `⚠️ อ่านรูปสรุปยอดขายไม่ครบ ยังไม่ได้เทียบกับ CRM\n${read.blocking.slice(0, 4).map(x => `• ${x}`).join('\n')}\nกรุณาส่งรูปที่ชัดกว่านี้` })
    }
    if (r.type === 'campaign' && read.blocking.length) {
      return Response.json({ status: 'rejected', month: r.month, blocking: read.blocking, warnings: read.warnings, model: read.model,
        replyText: `⚠️ อ่านรูปยอดแคมเปญไม่ครบ ยังไม่ได้บันทึก\n${read.blocking.slice(0, 4).map(x => `• ${x}`).join('\n')}\nกรุณาส่งรูปที่ชัดกว่านี้` })
    }
    if (read.blocking.length) {
      return Response.json({ status: 'rejected', date: r.date, blocking: read.blocking, warnings: read.warnings, model: read.model,
        replyText: `⚠️ อ่านรูปรายงาน${r.date ? ` ${thaiDate(r.date)}` : ''} แล้วตัวเลขไม่ลงตัว ยังไม่ได้บันทึก\n${read.blocking.slice(0, 4).map(x => `• ${x}`).join('\n')}\nกรุณาส่งรูปที่ชัดกว่านี้ หรือกรอกเองในหน้า CRM` })
    }
    const actor = `น้องฟ้าใส (LINE${body.senderName ? ` · ${String(body.senderName).slice(0, 40)}` : ''})`
    // รูปสรุปหลายวัน: เก็บไว้เทียบ ไม่นำไปบวกกับยอดรายวัน
    if (r.type === 'summary') {
      const range = toRange(r), result = await saveRangeReport(range, body.messageId ? String(body.messageId) : null, actor)
      if (result !== 'saved') return Response.json({ status: 'ignored', reason: result, from: range.from, to: range.to, replyText: null })
      const crm = assemble(await savedAgentDays()), c = checkRange(range, crm.rows, crm.days, productData(crm.products, crm.productDates))
      return Response.json({ status: 'compared', from: range.from, to: range.to, match: rangeMatches(c), image: c.image, crm: c.crm, diff: c.diff, missing: c.missing, warnings: read.warnings, model: read.model, replyText: rangeReply(c, read.warnings) })
    }
    if (r.type === 'campaign') {
      const saved = await saveCampaignMonth({ month: r.month!, campaigns: r.campaigns, grandTotal: r.grandTotal, messageId: body.messageId ? String(body.messageId) : null }, actor)
      // รูปเดิมที่เคยบันทึกแล้ว (LINE ส่งซ้ำ) หรือรูปเก่ากว่าที่มีอยู่ → เงียบ ไม่ตอบซ้ำในกลุ่ม
      if (saved.result !== 'saved') return Response.json({ status: 'ignored', reason: saved.result, month: r.month, replyText: null })
      return Response.json({ status: 'saved', month: r.month, replaced: saved.replaced, warnings: read.warnings, model: read.model, replyText: campaignReply({ month: r.month!, campaigns: r.campaigns, grandTotal: r.grandTotal }, read.warnings) })
    }
    const day = toDay(r)
    const saved = await saveReportDay(day, actor)
    const g = r.grand!
    const people = day.entries.map(e => `${e.agent === CENTER ? 'ศูนย์' : agentLabel(e.agent)} ${baht(e.data.sales)}`).join(' · ')
    const lines = [
      `✅ ${saved.replaced ? 'อัปเดต' : 'บันทึก'}รายงาน ${thaiDate(day.date)} ลง CRM แล้ว`,
      `ยอด ${baht(g.total)} บาท · ${g.orders} ออเดอร์ · โทร ${baht(g.calls)} สาย รับ ${baht(g.answered)}`,
      people,
      ...read.warnings.map(w => `⚠️ ${w}`),
    ]
    return Response.json({ status: 'saved', date: day.date, replaced: saved.replaced, warnings: read.warnings, model: read.model, replyText: lines.join('\n') })
  } catch (e) {
    console.error('crm ingest failed', e)
    if (missingTable(e)) return Response.json({ status: 'error', replyText: '⚠️ ระบบ CRM ยังไม่พร้อมบันทึก (ยังไม่ได้สร้างตาราง)' }, { status: 503 })
    return Response.json({ status: 'error', error: e instanceof Error ? e.message : String(e), replyText: '⚠️ น้องฟ้าใสอ่านรูปรายงานไม่สำเร็จ ลองส่งใหม่อีกครั้ง หรือกรอกเองในหน้า CRM' }, { status: 502 })
  }
}
