import { subDays, format, addDays } from 'date-fns'

const THAI_PROVINCES = [
  'กรุงเทพมหานคร', 'เชียงใหม่', 'ขอนแก่น', 'สงขลา', 'นครราชสีมา',
  'อุดรธานี', 'ชลบุรี', 'ระยอง', 'นนทบุรี', 'ปทุมธานี',
  'สมุทรปราการ', 'พระนครศรีอยุธยา', 'เชียงราย', 'นครสวรรค์', 'อุบลราชธานี',
]

const PRODUCT_NAMES = [
  'เสื้อยืด Oversize Premium', 'กางเกงยีนส์ Slim Fit', 'รองเท้าผ้าใบ Sport',
  'กระเป๋าสะพายข้าง Canvas', 'นาฬิกาข้อมือ Smart Watch',
  'หูฟัง Bluetooth TWS', 'เคสโทรศัพท์ iPhone', 'สายชาร์จ Type-C 1m',
  'พัดลมตั้งโต๊ะ USB', 'โคมไฟอ่านหนังสือ LED',
  'ครีมกันแดด SPF50+', 'มอยเจอร์ไรเซอร์ Hyaluronic', 'เซรั่มวิตามิน C',
  'แปรงสีฟัน Electric', 'น้ำหอม Unisex 50ml',
  'กาแฟดริป Premium Blend', 'ชาเขียวมัทฉะ Organic', 'โปรตีนแท่ง Whey',
  'วิตามิน C 1000mg', 'Omega-3 Fish Oil',
  'ผ้าห่มไมโครไฟเบอร์', 'หมอนหนุน Memory Foam', 'ผ้าปูที่นอน 6ฟุต',
  'กระทะเคลือบ Non-stick', 'กล่องใส่อาหาร Vacuum',
  'เมาส์ Wireless 2.4G', 'คีย์บอร์ด Mechanical', 'Webcam 1080P',
  'Hub USB-C 7in1', 'แบตสำรอง 20000mAh',
  'ยางลบไฟฟ้า Oral-B', 'ไม้กวาดไฟฟ้า Robot', 'น้ำยาปรับผ้านุ่ม',
  'สบู่อาบน้ำ Sensitive', 'ผ้าอ้อมสำเร็จรูป',
  'ของเล่นตัวต่อ LEGO', 'ตุ๊กตา Plushie Cute', 'รถของเล่น RC',
  'หนังสือเด็ก 3D', 'บล็อกสีไม้ 36สี',
  'ลำโพงบลูทูธ Portable', 'Tablet 10นิ้ว Android', 'SSD External 1TB',
  'การ์ดหน่วยความจำ 256GB', 'Flash Drive 128GB',
  'ผ้าพันคอ Cashmere', 'หมวกบีนี่ Winter', 'ถุงเท้าสปอร์ต 3คู่',
  'ร่มกันฝน UV Protection', 'กระเป๋าเป้ Waterproof',
]

const CAMPAIGN_NAMES = [
  'เสื้อผ้า Flash Sale 50%', 'อิเล็กทรอนิกส์ Super Deal',
  'Beauty & Skincare Hot', 'Food & Beverage Promo',
  'Home & Living Sale', 'Sport & Outdoor Discount',
  'Mobile Accessories Bundle', 'Baby & Kids Special',
  'Health & Wellness Campaign', 'Fashion Brand Day',
  'Double 11 Mega Sale', '12.12 Year End Sale',
  'Shopee Birthday Sale', 'Mid-Year Clearance',
  'Weekend Flash Deal', 'New Arrival Boost',
  'Best Seller Top', 'Category Champion',
  'Brand Spotlight', 'Voucher Collection',
]

const KEYWORDS = [
  'เสื้อยืด oversize', 'กางเกงยีนส์', 'รองเท้าผ้าใบ', 'กระเป๋าสะพาย',
  'นาฬิกา smart watch', 'หูฟัง bluetooth', 'เคส iphone', 'สายชาร์จ',
  'ครีมกันแดด spf50', 'เซรั่มวิตามินซี', 'โปรตีนเวย์', 'วิตามินซี',
  'หมอน memory foam', 'กระทะเคลือบ', 'เมาส์ wireless',
  'คีย์บอร์ด mechanical', 'hub usb-c', 'แบตสำรอง', 'ssd external',
  'flash drive', 'ลำโพงบลูทูธ', 'ผ้าห่ม', 'กาแฟดริป', 'ชาเขียว',
  'โคมไฟ led', 'พัดลม usb', 'กล่องอาหาร vacuum', 'ผ้าปูที่นอน',
  'น้ำหอมยูนิเซ็กส์', 'แปรงสีฟันไฟฟ้า', 'ยางลบไฟฟ้า', 'ไม้กวาดหุ่นยนต์',
  'ของเล่น lego', 'ตุ๊กตา plushie', 'รถบังคับ rc',
  'webcam 1080p', 'tablet android', 'ผ้าพันคอ cashmere', 'หมวกบีนี่',
  'กระเป๋าเป้ waterproof', 'ร่มกันฝน uv', 'ถุงเท้าสปอร์ต',
  'มอยเจอร์ไรเซอร์', 'omega-3', 'น้ำยาปรับผ้านุ่ม',
  'สบู่ sensitive', 'ผ้าอ้อม', 'หนังสือเด็ก 3d', 'บล็อกสีไม้',
  'โปรตีนแท่ง', 'กาแฟ premium', 'ชาออร์แกนิก',
  'เคส samsung', 'ฟิล์มกระจก', 'ที่ชาร์จเร็ว', 'powerbank',
  'smart home', 'อุปกรณ์ครัว', 'เครื่องใช้บ้าน', 'ของตกแต่งบ้าน',
  'เสื้อกีฬา', 'กางเกงออกกำลัง', 'รองเท้าวิ่ง', 'อุปกรณ์ฟิตเนส',
  'อาหารเสริม', 'โยเกิร์ต organic', 'น้ำผลไม้คั้นสด', 'ขนมขบเคี้ยว',
  'หนังสือพัฒนาตัวเอง', 'นิตยสาร', 'เครื่องเขียน premium',
  'ปากกา gel', 'สมุดโน้ต', 'กระดาษ a4',
  'เครื่องสำอาง', 'ลิปสติก', 'แป้งรองพื้น', 'มาสคาร่า',
  'น้ำยาล้างจาน', 'ผงซักฟอก', 'น้ำยาล้างห้องน้ำ',
  'ที่นอน ortho', 'โซฟา modular', 'โต๊ะทำงาน', 'เก้าอี้เออร์โก',
  'กล้องถ่ายรูป mirrorless', 'เลนส์กล้อง', 'ขาตั้งกล้อง', 'drone',
  'เครื่องปริ้นเตอร์', 'หมึกปริ้น', 'กระดาษปริ้น', 'scanner',
  'อุปกรณ์ gaming', 'เก้าอี้เกม', 'จอมอนิเตอร์', 'headset gaming',
]

const ORDER_STATUSES = ['PAID', 'PAID', 'PAID', 'PAID', 'SHIPPED', 'COMPLETED', 'CANCELLED', 'RETURNED']
const PAYMENT_METHODS = ['ShopeePay', 'บัตรเครดิต', 'โอนเงิน', 'เงินสด COD', 'QR Code']
const CAMPAIGN_TYPES = ['search_ads', 'discovery_ads', 'product_ads', 'shop_ads']
const MATCH_TYPES = ['broad', 'exact', 'phrase']

function rand(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

function randFloat(min: number, max: number, dp = 2) {
  return parseFloat((Math.random() * (max - min) + min).toFixed(dp))
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]
}

function generateOrderId(i: number) {
  return `250604${String(i).padStart(8, '0')}`
}

export function generateMockOrders(count = 300) {
  const orders = []
  const now = new Date()
  for (let i = 0; i < count; i++) {
    const daysAgo = rand(0, 30)
    const createTime = subDays(now, daysAgo)
    const statusRaw = pick(ORDER_STATUSES)
    const totalAmount = randFloat(150, 4500)
    const voucher = rand(0, 1) === 1 ? randFloat(10, 200) : 0
    const shipping = randFloat(20, 80)
    const netAmount = totalAmount - voucher

    orders.push({
      platform: 'shopee',
      shopId: 'mock_shop',
      orderId: generateOrderId(i + 1),
      orderStatus: statusRaw,
      createTime,
      paidTime: statusRaw !== 'CANCELLED' ? addDays(createTime, rand(0, 1)) : null,
      shipByDate: statusRaw !== 'CANCELLED' ? addDays(createTime, rand(2, 4)) : null,
      buyerUsername: `buyer_${rand(1000, 9999)}`,
      buyerRegion: pick(THAI_PROVINCES),
      totalAmount,
      netAmount,
      voucherDiscount: voucher,
      shippingFee: shipping,
      paymentMethod: pick(PAYMENT_METHODS),
      cancelReason: statusRaw === 'CANCELLED' ? pick(['เปลี่ยนใจ', 'สินค้าหมด', 'ราคาสูงเกิน']) : null,
      refundStatus: statusRaw === 'RETURNED' ? 'refunded' : null,
    })
  }
  return orders
}

export function generateMockProducts(count = 50) {
  const products = []
  for (let i = 0; i < count; i++) {
    const name = PRODUCT_NAMES[i % PRODUCT_NAMES.length]
    const gmv = randFloat(5000, 120000)
    const adSpend = randFloat(500, 15000)
    const impressions = rand(5000, 200000)
    const clicks = rand(200, 10000)
    const orders = rand(20, 500)
    const unitsSold = orders * rand(1, 3)
    const roas = parseFloat(safeDivideSimple(gmv, adSpend).toFixed(2))
    const ctr = parseFloat(safeDivideSimple(clicks, impressions, 100).toFixed(2))

    products.push({
      platform: 'shopee',
      shopId: 'mock_shop',
      itemId: `item_${1000 + i}`,
      itemName: name,
      itemImage: null,
      categoryId: `cat_${rand(1, 10)}`,
      categoryName: pick(['เสื้อผ้า', 'อิเล็กทรอนิกส์', 'ความงาม', 'บ้านและครัว', 'กีฬา', 'อาหาร']),
      skuId: `sku_${2000 + i}`,
      skuName: name,
      stock: rand(0, 500),
      price: randFloat(99, 3500),
      status: rand(0, 10) > 1 ? 'active' : 'inactive',
      gmv,
      netSales: gmv * 0.92,
      orders,
      unitsSold,
      adSpend,
      impressions,
      clicks,
      ctr,
      roas,
      conversionRate: parseFloat(safeDivideSimple(orders, clicks, 100).toFixed(2)),
      refundRate: randFloat(0, 5),
    })
  }
  return products
}

function safeDivideSimple(a: number, b: number, mult = 1): number {
  if (!b) return 0
  return (a / b) * mult
}

export function generateMockCampaigns(count = 20) {
  const campaigns = []
  const now = new Date()
  for (let i = 0; i < count; i++) {
    const adSpend = randFloat(1000, 50000)
    const gmv = adSpend * randFloat(0.5, 8)
    const impressions = rand(10000, 500000)
    const clicks = rand(500, 25000)
    const orders = rand(30, 1000)
    const ctr = parseFloat(safeDivideSimple(clicks, impressions, 100).toFixed(2))
    const cpc = parseFloat(safeDivideSimple(adSpend, clicks).toFixed(2))
    const roas = parseFloat(safeDivideSimple(gmv, adSpend).toFixed(2))
    const costPerOrder = parseFloat(safeDivideSimple(adSpend, orders).toFixed(2))

    campaigns.push({
      platform: 'shopee',
      shopId: 'mock_shop',
      campaignId: `camp_${100 + i}`,
      campaignName: CAMPAIGN_NAMES[i % CAMPAIGN_NAMES.length],
      campaignType: pick(CAMPAIGN_TYPES),
      campaignStatus: rand(0, 5) > 0 ? 'active' : 'paused',
      startDate: subDays(now, rand(5, 60)),
      endDate: addDays(now, rand(1, 30)),
      budget: randFloat(5000, 100000),
      adSpend,
      gmv,
      orders,
      impressions,
      clicks,
      ctr,
      cpc,
      cpm: parseFloat(safeDivideSimple(adSpend, impressions, 1000).toFixed(2)),
      roas,
      costPerOrder,
      conversionRate: parseFloat(safeDivideSimple(orders, clicks, 100).toFixed(2)),
      currency: 'THB',
    })
  }
  return campaigns
}

export function generateMockKeywords(count = 100) {
  const keywords = []
  const campaignIds = Array.from({ length: 20 }, (_, i) => `camp_${100 + i}`)
  const shuffled = [...KEYWORDS].sort(() => 0.5 - Math.random()).slice(0, count)

  for (let i = 0; i < count; i++) {
    const adSpend = randFloat(100, 5000)
    const impressions = rand(500, 50000)
    const clicks = rand(20, 2000)
    const orders = rand(0, 200)
    const gmv = orders * randFloat(200, 2000)
    const roas = parseFloat(safeDivideSimple(gmv, adSpend).toFixed(2))

    keywords.push({
      platform: 'shopee',
      shopId: 'mock_shop',
      campaignId: pick(campaignIds),
      keyword: shuffled[i] ?? `keyword_${i}`,
      matchType: pick(MATCH_TYPES),
      bidPrice: randFloat(1, 25),
      impressions,
      clicks,
      ctr: parseFloat(safeDivideSimple(clicks, impressions, 100).toFixed(2)),
      cpc: parseFloat(safeDivideSimple(adSpend, clicks).toFixed(2)),
      orders,
      gmv,
      roas,
      status: rand(0, 5) > 0 ? 'active' : 'paused',
    })
  }
  return keywords
}

export function generateMockDailyMetrics(days = 30) {
  const metrics = []
  const now = new Date()
  for (let d = days - 1; d >= 0; d--) {
    const date = subDays(now, d)
    const isWeekend = [0, 6].includes(date.getDay())
    const isSpecial = rand(0, 10) === 0
    const gmvMultiplier = isWeekend ? 1.4 : isSpecial ? 2.5 : 1
    const gmv = randFloat(15000, 80000) * gmvMultiplier
    const adSpend = randFloat(2000, 15000)
    const orders = rand(30, 200) * (isWeekend ? 1.3 : 1)
    const paidOrders = Math.floor(orders * 0.85)
    const cancelledOrders = Math.floor(orders * 0.08)
    const returnedOrders = Math.floor(orders * 0.04)
    const unitsSold = Math.floor(orders * randFloat(1.2, 2.5))
    const impressions = rand(20000, 300000)
    const clicks = rand(1000, 15000)
    const ctr = parseFloat(safeDivideSimple(clicks, impressions, 100).toFixed(2))
    const roas = parseFloat(safeDivideSimple(gmv, adSpend).toFixed(2))
    const costPerOrder = parseFloat(safeDivideSimple(adSpend, orders).toFixed(2))
    const averageOrderValue = parseFloat(safeDivideSimple(gmv, orders).toFixed(2))
    const conversionRate = parseFloat(safeDivideSimple(orders, clicks, 100).toFixed(2))

    metrics.push({
      platform: 'shopee',
      shopId: 'mock_shop',
      date,
      gmv,
      netSales: gmv * 0.92,
      adSpend,
      orders: Math.floor(orders),
      paidOrders,
      cancelledOrders,
      returnedOrders,
      unitsSold,
      impressions,
      clicks,
      ctr,
      roas,
      costPerOrder,
      averageOrderValue,
      conversionRate,
      currency: 'THB',
    })
  }
  return metrics
}

export function generateMockOrderItems(orderId: number, itemCount: number) {
  const items = []
  const count = rand(1, 3)
  for (let i = 0; i < count; i++) {
    const qty = rand(1, 5)
    const price = randFloat(100, 1500)
    items.push({
      orderId,
      itemId: `item_${rand(1000, 1049)}`,
      itemName: pick(PRODUCT_NAMES),
      skuId: `sku_${rand(2000, 2049)}`,
      skuName: null,
      quantity: qty,
      itemPrice: price,
      totalPrice: price * qty,
      discountAmount: rand(0, 1) ? randFloat(0, 100) : 0,
    })
  }
  return items
}
