// ยอดขายตามแคมเปญ (รูป "สรุปยอดขายตามแคมเปญ" จากกลุ่ม NCP) — ยอดสะสมตั้งแต่ต้นเดือน
export interface CampaignMonth { month: string; campaigns: { name: string; total: number }[]; grandTotal: number | null; updatedAt?: string }

const MONTHS = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
const baht = (n: number) => n.toLocaleString('th-TH')

/** แคมเปญ "ซื้อซ้ำในNCP" (ในรูปชื่อมักถูกตัดเหลือ "ซื้อซ้ำในNC") */
export const isRepeatNcp = (name: string) => /ซื้อซ้ำ\s*ใน\s*NC/i.test(name)
/** ชื่อสั้นอ่านง่าย: ตัดเลขนำหน้า · ชื่อที่ไม่รู้จักแสดงตามรูป */
export function campaignLabel(name: string) {
  const s = name.replace(/^\s*\d+\s*[.)]\s*/, '').trim() || name
  return isRepeatNcp(s) ? 'ซื้อซ้ำใน NCP' : /^ยอดขายครั้งแรก$/.test(s) ? 'ครั้งแรก' : s
}
export const prevMonth = (m: string) => { const [y, mm] = m.split('-').map(Number); return mm === 1 ? `${y - 1}-12` : `${y}-${String(mm - 1).padStart(2, '0')}` }

/** ยอดรวม = Grand Total ในรูป · ถ้าอ่านไม่ได้ใช้ผลรวมของแถว */
export const campaignTotal = (m: CampaignMonth) => m.grandTotal ?? m.campaigns.reduce((s, c) => s + c.total, 0)

/** สรุปสำหรับการ์ดบนหน้า CRM: สัดส่วนแต่ละแคมเปญ + เทียบเดือนก่อน (null = ไม่มีข้อมูลเดือนก่อน) */
export function campaignSummary(all: CampaignMonth[], month: string) {
  const cur = all.find(m => m.month === month)
  if (!cur) return null
  const prev = all.find(m => m.month === prevMonth(month)) ?? null, total = campaignTotal(cur)
  const prevOf = (label: string) => prev ? prev.campaigns.filter(c => campaignLabel(c.name) === label).reduce((s, c) => s + c.total, 0) : null
  const rows = cur.campaigns.map(c => { const label = campaignLabel(c.name); return { name: c.name, label, total: c.total, share: total ? c.total / total : null, prev: prevOf(label), repeat: isRepeatNcp(c.name) } })
  return { month, rows, total, rowSum: cur.campaigns.reduce((s, c) => s + c.total, 0), repeat: rows.find(r => r.repeat) ?? null, prevMonth: prev ? prev.month : null, prevTotal: prev ? campaignTotal(prev) : null,
    gone: prev ? prev.campaigns.filter(c => !rows.some(r => r.label === campaignLabel(c.name))).map(c => ({ label: campaignLabel(c.name), prev: c.total })) : [], updatedAt: cur.updatedAt }
}

/** ข้อความตอบในกลุ่ม LINE หลังบันทึก */
export function campaignReply(m: CampaignMonth, warnings: string[] = []) {
  const [y, mm] = m.month.split('-').map(Number)
  return [`บันทึกยอดแคมเปญ ${MONTHS[mm]} ${String(y + 543).slice(2)} แล้ว`, ...m.campaigns.map(c => `${campaignLabel(c.name)} ${baht(c.total)}`), `รวม ${baht(campaignTotal(m))}`].join(' · ') + warnings.map(w => `\n⚠️ ${w}`).join('')
}
