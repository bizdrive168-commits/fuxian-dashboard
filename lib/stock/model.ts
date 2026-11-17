export type StockItem = { id: string; name: string; unit: string; category: string; quantity: number; status: 'ok' | 'low'; image: string; lot: string; manufactured: string; expires: string }
export type StockReport = { id: string; date: string; createdAt: string; actor: string; actorEmail?: string; actorUserId?: string; authSource?: 'bizdrive'; note: string; items: StockItem[]; kind?: 'count' | 'inbound' | 'outbound'; movement?: StockMovement }
export const stockChannels = { shopee: 'Shopee', lazada: 'Lazada', tiktok: 'TikTok', facebook: 'Facebook', line: 'LINE', storefront: 'หน้าร้าน', coldy: 'โคลดี้', other: 'อื่น ๆ' } as const
export type StockChannel = keyof typeof stockChannels
export const stockPurposes = { receive: 'รับเข้า', return: 'รับคืน', sale: 'จ่ายขาย', agent: 'จ่ายตัวแทน', promotion: 'จ่ายส่งเสริม', factory: 'จ่ายโรงงาน', damaged: 'ตัดชำรุด' } as const
export type StockPurpose = keyof typeof stockPurposes
export const stockShops: Record<string, {channel: StockChannel; label: string}> = { shopee_fx: {channel:'shopee',label:'SHP-FX'}, shopee_herb: {channel:'shopee',label:'SHP-Herb'}, tiktok_main: {channel:'tiktok',label:'TikTok ฟู่เซียน'}, tiktok_health: {channel:'tiktok',label:'TT สุขภาพดี'}, tiktok_tea: {channel:'tiktok',label:'TT ชากล่องเขียว'} }
export const stockProductCodes: Record<string,string> = { multioil:'MUL', garlic:'GAR', bitter:'BAL', coq10:'CoQ', bag:'F002', bottle:'F003', umbrella:'F004', pillbox:'F005', blanket:'F006', fan:'F008', foodbox:'F010', 'towel-large':'F011', 'towel-small':'F012', clock:'F013', coldy:'CD' }
export function movementPurpose(report: StockReport): StockPurpose { return report.movement?.purpose || (report.kind === 'inbound' ? 'receive' : 'sale') }
export type StockMovement = { purpose?: StockPurpose; recipient?: string; shop?: string; orderCount?: number; channel: StockChannel | ''; channelDetail: string; reference: string; supplier: string; requestId: string; lines: { productId: string; quantity: number; before: number; after: number }[] }
export type MovementInput = { purpose?: StockPurpose; recipient?: string; shop?: string; orderCount?: number; action: 'inbound' | 'outbound'; date: string; baseId: string; note: string; channel: StockChannel | ''; channelDetail: string; reference: string; supplier: string; requestId: string; lines: { productId: string; quantity: number }[] }
export function reportKind(report: StockReport) { return report.kind || (report.id.startsWith('opening-') ? 'opening' : 'count') }
export const stockKindLabels = { opening: 'ยอดตั้งต้น', count: 'ตรวจนับ', inbound: 'รับเข้า', outbound: 'จ่ายออก' } as const
export function validateMovement(value: unknown): MovementInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('ข้อมูลรับเข้า / ตัดสต็อกไม่ถูกต้อง')
  const b = value as Record<string, unknown>
  if (b.action !== 'inbound' && b.action !== 'outbound') throw new Error('ประเภทรายการไม่ถูกต้อง')
  if (typeof b.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.date) || !Number.isFinite(Date.parse(b.date)) || new Date(b.date).toISOString().slice(0,10) !== b.date) throw new Error('วันที่ไม่ถูกต้อง')
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
  if (b.date < '2026-10-14' || b.date > today) throw new Error('วันที่รับเข้า / ตัดสต็อกต้องไม่เกินวันนี้')
  if (typeof b.baseId !== 'string' || !b.baseId || typeof b.requestId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(b.requestId)) throw new Error('รหัสรายการไม่ถูกต้อง กรุณาโหลดข้อมูลใหม่')
  const text = (key: string, max: number, required = false) => {
    const v = b[key] ?? ''
    if (typeof v !== 'string' || v.length > max || (required && !v.trim())) throw new Error('กรุณากรอกข้อมูล ' + key + ' ให้ถูกต้อง')
    return v.trim()
  }
  const purpose = b.purpose ?? (b.action === 'inbound' ? 'receive' : 'sale')
  if (typeof purpose !== 'string' || !(b.action === 'inbound' ? ['receive','return'] : ['sale','agent','promotion','factory','damaged']).includes(purpose)) throw new Error('ประเภทรายการรับ / จ่ายไม่ถูกต้อง')
  const note = text('note', 1000), reference = text('reference', 150, true), supplier = text('supplier', 200, b.action === 'inbound'), recipient = text('recipient', 200), shop = text('shop', 100)
  const channel = b.action === 'outbound' && b.channel ? b.channel : ''
  if (channel !== '' && (typeof channel !== 'string' || !Object.hasOwn(stockChannels, channel))) throw new Error('กรุณาเลือกช่องทางการขาย')
  if (b.action === 'outbound' && purpose === 'sale' && !channel) throw new Error('กรุณาเลือกช่องทางการขาย')
  const channelDetail = text('channelDetail', 150, channel === 'other')
  if (shop && (!stockShops[shop] || stockShops[shop].channel !== channel)) throw new Error('ร้านย่อยไม่ตรงกับช่องทางการขาย')
  const orderCount = b.orderCount == null ? undefined : b.orderCount
  if (orderCount !== undefined && (b.action !== 'outbound' || purpose !== 'sale' || !Number.isSafeInteger(orderCount) || Number(orderCount) < 1 || Number(orderCount) > 1000000)) throw new Error('จำนวนออเดอร์ต้องเป็นจำนวนเต็ม 1–1,000,000 เฉพาะจ่ายขาย')
  if (!Array.isArray(b.lines) || !b.lines.length || b.lines.length > initialItems.length) throw new Error('กรุณาเลือกรายการสินค้าอย่างน้อย 1 รายการ')
  const seen = new Set<string>()
  const lines = b.lines.map((line: unknown) => {
    if (!line || typeof line !== 'object') throw new Error('รายการสินค้าไม่ถูกต้อง')
    const row = line as {productId: string; quantity: number}
    if (!initialItems.some(i => i.id === row.productId) || seen.has(row.productId) || !Number.isSafeInteger(row.quantity) || row.quantity <= 0 || row.quantity > 100000000) throw new Error('จำนวนรับเข้า / เบิกออกต้องเป็นจำนวนเต็มมากกว่า 0 และสินค้าไม่ซ้ำ')
    seen.add(row.productId); return { productId: row.productId, quantity: row.quantity }
  }).sort((a,b) => a.productId.localeCompare(b.productId))
  return { action: b.action, date: b.date, baseId: b.baseId, requestId: b.requestId, note, reference, purpose: purpose as StockPurpose, recipient, shop, orderCount: orderCount as number | undefined, supplier: b.action === 'inbound' ? supplier : '', channel: channel as StockChannel | '', channelDetail: channel === 'other' ? channelDetail : '', lines }
}
export const initialItems: StockItem[] = [
  ['multioil','มัลติออยล์ 10X','กระปุก',555,'ok','17','2026-09-01','2028-09-01'],
  ['garlic','กระเทียม','กล่อง',3791,'ok','08','2026-08-28','2028-09-28'],
  ['bitter','มะระขี้นก','กล่อง',2201,'ok','07','2026-02-25','2028-02-25'],
  ['coq10','โคคิวแทน ซิกเนเจอร์ 10X','กระปุก',193,'low','18','2026-09-25','2028-09-25'],
  ['bag','กระเป๋าฟู่เซียนสีเขียว','ใบ',82,'ok'],
  ['bottle','กระบอกน้ำฟู่เซียนสีเขียว','ใบ',77,'ok'],
  ['umbrella','ร่มฟู่เซียนสีเขียว','คัน',3,'low'],
  ['pillbox','ตลับใส่ยาฟู่เซียนสีเขียว','ชิ้น',196,'ok'],
  ['blanket','ผ้าห่ม','ผืน',28,'ok'],
  ['fan','พัดลมมือถือสีขาว','ชิ้น',9,'low'],
  ['foodbox','เซ็ตกล่องถนอมอาหาร','เซ็ต',16,'low'],
  ['towel-large','ผ้าเช็ดตัวผืนใหญ่','ผืน',45,'ok'],
  ['towel-small','ผ้าเช็ดตัวผืนเล็ก','ผืน',45,'ok'],
  ['coldy','น้องโคลดี้','ชิ้น',278,'ok'],
  ['clock','นาฬิกา','เรือน',82,'ok'],
].map((row, i) => ({ id: String(row[0]), name: String(row[1]), unit: String(row[2]), quantity: Number(row[3]), status: row[4] as 'ok' | 'low', category: i < 4 ? 'ผลิตภัณฑ์' : 'ของพรีเมียม', image: i < 4 ? `/stock/${row[0]}.jpg` : '', lot: String(row[5] || ''), manufactured: String(row[6] || ''), expires: String(row[7] || '') }))
export const seedReport: StockReport = { id: 'opening-2026-10-14', date: '2026-10-14', createdAt: '2026-10-14T00:00:00+07:00', actor: 'รายงานยอดตั้งต้น', note: 'นำเข้าจากรายงานสำนักงานใหญ่วันที่ 14-10-2026 · หน่วยน้องโคลดี้และนาฬิการอยืนยัน', items: initialItems }
export function validateReport(body: unknown): { date: string; note: string; items: StockItem[]; baseId: string } {
  if (!body || typeof body !== 'object') throw new Error('ข้อมูลไม่ถูกต้อง')
  const b = body as Record<string, unknown>
  if (typeof b.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.date) || new Date(b.date).toISOString().slice(0,10) !== b.date) throw new Error('วันที่ไม่ถูกต้อง')
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
  if (b.date > today || b.date < '2026-10-14') throw new Error('วันที่ต้องอยู่ระหว่าง 14 ต.ค. 2026 ถึงวันนี้')
  if (typeof b.baseId !== 'string' || typeof b.note !== 'string' || b.note.length > 1000 || !Array.isArray(b.items) || b.items.length !== initialItems.length) throw new Error('กรุณากรอกข้อมูลให้ครบ')
  const ids = new Set<string>()
  const items = b.items.map((v: unknown) => {
    if (!v || typeof v !== 'object') throw new Error('รายการสินค้าไม่ถูกต้อง')
    const item = v as StockItem
    const product = initialItems.find(p => p.id === item.id)
    if (!product || ids.has(item.id) || !Number.isSafeInteger(item.quantity) || item.quantity < 0 || item.quantity > 100000000 || !['ok','low'].includes(item.status)) throw new Error('ยอดนับต้องเป็นจำนวนเต็มตั้งแต่ 0 และสินค้าไม่ซ้ำ')
    ids.add(item.id)
    if (typeof item.image !== 'string' || item.image.length > 850000 || (item.image !== '' && item.image !== product.image && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(item.image))) throw new Error('รูปต้องเป็น JPG, PNG หรือ WebP ขนาดไม่เกิน 600 KB')
    return { ...product, quantity: item.quantity, status: item.status, image: item.image }
  })
  return { date: b.date, note: b.note.trim(), items, baseId: b.baseId }
}
export function csvCell(value: unknown): string {
  let s = String(value ?? '')
  if (/^[\s]*[=+@-]/.test(s)) s = "'" + s
  return '"' + s.replaceAll('"','""') + '"'
}
