// โปรโมชั่น CRM ทั้งหมด (แค็ตตาล็อก + จับคู่ชื่อสินค้า)ตามชีต "รายละเอียดสินค้า-โปรโมชั่นCRM" · focus = โปรที่เน้นให้ทีม CRM ขาย (ไฮไลท์สีแดง)
// ฟิกไว้ในโค้ด · จับคู่กับรายการสินค้าในรายงานจากชื่อสินค้า (รูปแบบ P6 / 5แถม5 / ชุดรวม) ไม่ต้องมีรหัส
import { PRODUCTS, type ProductInfo } from './products'

export type PromoGroup = 'garlic' | 'mara' | 'multi' | 'coq' | 'combo' | 'gift'
export const PROMO_GROUPS: { id: PromoGroup; label: string }[] = [
  { id: 'garlic', label: 'โปรกระเทียม' },
  { id: 'mara', label: 'โปรมะระ (คละกับกระเทียมได้)' },
  { id: 'multi', label: 'โปรมัลติออยล์' },
  { id: 'coq', label: 'โปร Co Q10' },
  { id: 'combo', label: 'โปรรวม' },
  { id: 'gift', label: 'โปรพิเศษ CRM พร้อมของแถม (รหัสใหม่ · เริ่มขาย 1 ธ.ค. 69 · จำกัด 15 เซ็ต)' },
]
export interface Promo { id: string; group: PromoGroup; label: string; detail?: string; price: number; focus: boolean; gift?: string }
const GIFT = 'แถมเซ็ตกล่องถนอมอาหาร 1 รายการ (3 ชิ้น 3 ขนาด)'
/** วันเริ่มขายโปรของแถม (รหัสใหม่) — ก่อนวันนี้ยอด 7 กป. / 6 กป. เป็นโปรปกติเสมอ */
export const GIFT_START = '2026-12-01'
const FREE_PRICES = [290, 550, 790, 990, 1240, 1490, 1740, 1990, 2240, 2450]
const MULTI_PRICES = [390, 750, 1090, 1430, 1750, 2050, 2370, 2690, 2990, 3290]
const COQ_PRICES = [690, 1350, 1990, 2550, 3090, 3550, 4090, 4590, 5090, 5550]
/** โปรที่เน้นให้ CRM ขาย */
export const FOCUS_IDS = new Set(['garlic5', 'garlic10', 'mara5', 'mara10', 'multi6', 'coq4', 'coq6', 'combo42', 'combo4410', 'multi7gift', 'coq6gift'])
const make = (group: PromoGroup, id: string, label: string, price: number, detail?: string): Promo =>
  ({ id, group, label, price, detail, focus: FOCUS_IDS.has(id), gift: group === 'gift' ? GIFT : undefined })
export const PROMOS: Promo[] = [
  ...FREE_PRICES.map((p, i) => make('garlic', `garlic${i + 1}`, `กระเทียม ${i + 1} แถม ${i + 1} กล่อง`, p)),
  ...FREE_PRICES.map((p, i) => make('mara', `mara${i + 1}`, `มะระ ${i + 1} แถม ${i + 1} กล่อง`, p)),
  ...MULTI_PRICES.map((p, i) => make('multi', `multi${i + 1}`, `มัลติออยล์ ${i + 1} กระปุก`, p)),
  ...COQ_PRICES.map((p, i) => make('coq', `coq${i + 1}`, `Co Q10 ${i + 1} กระปุก`, p)),
  make('combo', 'combo42', 'มัลติออยล์ 4 + Co Q10 2', 2690, 'มัลติออยล์ 4 กระปุก + Co Q10 2 กระปุก'),
  make('gift', 'multi7gift', 'มัลติออยล์ 7 กระปุก + กล่องถนอมอาหาร', 2370, 'คนละรหัสกับมัลติออยล์ 7 กระปุกปกติ'),
  make('gift', 'coq6gift', 'Co Q10 6 กระปุก + กล่องถนอมอาหาร', 3550, 'คนละรหัสกับ Co Q10 6 กระปุกปกติ'),
  make('combo', 'combo4410', 'มัลติออยล์ 4 + Co Q10 4 + กระเทียม/มะระ 10', 5190, 'มัลติออยล์ 4 กระปุก + Co Q10 4 กระปุก + กระเทียมหรือมะระ (คละได้) 10 กล่อง'),
]
export const FOCUS_PROMOS = PROMOS.filter(p => p.focus)
/** โปรเน้น แบ่งกลุ่มตามคำสั่งเจ้าของ (โปรสินค้าเดี่ยว / โปรรวม / โปรของแถมช่วงปีใหม่) เรียงตามที่สั่ง */
export const FOCUS_SECTIONS: { label: string; ids: string[] }[] = [
  { label: 'โปรสินค้าเดี่ยว', ids: ['garlic5', 'garlic10', 'mara5', 'mara10', 'multi6', 'coq4', 'coq6'] },
  { label: 'โปรรวม', ids: ['combo42', 'combo4410'] },
  { label: 'โปรของแถมช่วงเทศกาลพิเศษ ปีใหม่ (รหัสใหม่ · เริ่มขาย 1 ธ.ค. 69)', ids: ['multi7gift', 'coq6gift'] },
]

const norm = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, '')
const MULTI = /มิลติ|มัลติ|multi|ออยล์|โฮลิสติก/, COQ = /q10|โคคิว|คิวเท็น|โคควิ|ควิเห็น|ซิกเนเจอร์/, GARLIC = /garlic|กระเทียม/, MARA = /มะระ|b-?balance/
/** จำนวนกระปุก จากชื่อ: "... P6" หรือ "6 กระปุก" · ไม่มีระบุ = 1 */
const pack = (s: string) => Number(s.match(/p(\d+)/)?.[1] ?? s.match(/(\d+)(?:กระปุก|กล่อง)/)?.[1] ?? 1)

const GIFT_NAME = /ถนอม|กล่องอาหาร|ของแถม|gift|lock/
/** ชื่อสินค้าในรายงาน → id โปร (null = ไม่อยู่ในรายการโปร) · date = วันที่ขาย (โปรของแถมนับตั้งแต่ GIFT_START) */
export function promoIdOf(name: string, date?: string): string | null {
  const s = norm(name)
  if (GIFT_NAME.test(s) && (!date || date >= GIFT_START)) {
    const n = Number(s.match(/p(\d+)/)?.[1] ?? s.match(/(\d+)กระปุก/)?.[1] ?? NaN)
    if (MULTI.test(s) && !COQ.test(s) && n === 7) return 'multi7gift'
    if (COQ.test(s) && !MULTI.test(s) && n === 6) return 'coq6gift'
  }
  const m = MULTI.test(s), q = COQ.test(s), g = GARLIC.test(s), r = MARA.test(s)
  let id: string | null = null
  if (m && q && (g || r)) id = 'combo4410'
  else if (m && q) id = /4\+.*2|ออยล์4.*2/.test(s) ? 'combo42' : null
  else if (g || r) { const free = s.match(/(\d+)แถม(\d+)/); id = free && free[1] === free[2] ? `${g ? 'garlic' : 'mara'}${free[1]}` : null }
  else if (m) id = `multi${pack(s)}`
  else if (q) id = `coq${pack(s)}`
  return id && PROMOS.some(p => p.id === id) ? id : null
}
/** ชื่อสินค้า → id โปรเน้น (null = ไม่ใช่โปรเน้น) */
export const focusIdOf = (name: string) => { const id = promoIdOf(name); return id && FOCUS_IDS.has(id) ? id : null }
const INFO = new Map(PRODUCTS.map(p => [p.code, p]))
export const nameOf = (code: string) => INFO.get(code)?.name ?? code.replace(/^NEW:/, '')
export const isFocusProduct = (p: Pick<ProductInfo, 'code'>) => focusIdOf(nameOf(p.code)) !== null

/** ราคาโปรของชื่อสินค้า (ใช้กับสินค้าที่ยังไม่มีรหัส เพื่อคิดจำนวนชุดให้ถูก) */
export const promoPriceOf = (name: string, date?: string) => { const id = promoIdOf(name, date); return id ? PROMOS.find(p => p.id === id)!.price : 0 }
