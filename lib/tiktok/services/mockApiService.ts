import { format, subDays } from 'date-fns'
import { calcROAS, calcCTR, calcCostPerOrder, calcConversionRate } from '../../utils/safeDivide'

// Seeded random for consistent data
function seededRandom(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807 + 0) % 2147483647
    return (s - 1) / 2147483646
  }
}

const rand = seededRandom(42)

function between(min: number, max: number) {
  return min + rand() * (max - min)
}

function intBetween(min: number, max: number) {
  return Math.floor(between(min, max))
}

const CAMPAIGN_NAMES = [
  'มิถุนายน - Spark Ads ผลิตภัณฑ์ A', 'กรกฎาคม - In-Feed Video B', 'Campaign C - TopView',
  'Flash Sale Weekend D', 'Brand Awareness E', 'Retargeting F - Warm Audience',
  'New Launch G - VideoAds', 'Affiliate H - Creator Boost', 'Campaign I - Shopping Ads',
  'Campaign J - Live Shopping', 'Campaign K - Search Ads', 'Campaign L - Catalog Ads',
  'Campaign M - Engagement', 'Campaign N - Traffic', 'Campaign O - Conversion',
  'Campaign P - App Install', 'Campaign Q - Lead Gen', 'Campaign R - Reach',
  'Campaign S - Video Views', 'Campaign T - Community Interaction',
]

const OBJECTIVES = ['CONVERSIONS', 'TRAFFIC', 'AWARENESS', 'ENGAGEMENT', 'PRODUCT_SALES', 'LIVE_SHOPPING']
const STATUSES = ['active', 'active', 'active', 'paused', 'completed']

const PRODUCT_NAMES = [
  'เสื้อยืด Oversize รุ่น A', 'กางเกงขาสั้น Cargo B', 'รองเท้าผ้าใบ C',
  'กระเป๋าสะพาย D', 'แว่นตา UV400 E', 'หูฟัง Wireless F',
  'นาฬิกา Smart G', 'ครีมบำรุงผิว H', 'เซรั่มหน้าใส I',
  'แมสก์หน้า J', 'ผ้าพันคอ K', 'หมวก Cap L',
  'เคสโทรศัพท์ M', 'สายชาร์จ N', 'พาวเวอร์แบงก์ O',
  'ลำโพง Bluetooth P', 'กล้อง Action Q', 'ไม้เซลฟี่ R',
  'ถุงเท้า แพค 5 S', 'ชุดออกกำลังกาย T', 'โยคะแมท U',
  'ขวดน้ำ Vacuum V', 'กระบอกน้ำ W', 'กระติกน้ำ X',
  'อาหารเสริม CoQ10 Y', 'วิตามิน C Z', 'โปรตีน Whey AA',
  'คอลลาเจน BB', 'น้ำผึ้งมานูก้า CC', 'ชาสมุนไพร DD',
]

const VIDEO_THEMES = [
  'รีวิวสินค้า', 'Unboxing', 'Tutorial', 'Before/After', 'วิธีใช้งาน',
  'Duet Reaction', 'Trending Sound', 'Day in Life', 'GRWM', 'Challenge',
  'Q&A สินค้า', 'Storytelling', 'หลังเวที', 'ทดสอบสินค้า', 'เปรียบเทียบ',
  'Top 5 แนะนำ', 'มินิมอล', 'สุดฮา', 'เปิดกล่อง', 'Vlog ซื้อของ',
  'ราคาต่อ฿', 'ของที่ต้องมี', 'ซื้อไม่ผิดหวัง', 'OOTD', 'Skincare Routine',
  'ก่อนนอน', 'เช้าวันใหม่', 'เทรนด์ใหม่', 'ของจากจีน', 'ลดสุดๆ',
  'ของขึ้นห้าง', 'รีวิวจริงไม่ PR', 'ลองของแพง', 'ถูกดีจริง?', 'TikTok Shop',
  'ซื้อครั้งเดียว', 'แนะนำสำหรับผู้หญิง', 'ผู้ชายต้องมี', 'ของ Limited', 'Flash Sale',
  'โปร 9.9', 'โปร 10.10', 'ของขวัญ', 'Valentine Gift', 'Mother Day',
  'Summer Sale', 'End Year Sale', 'New Year', 'วันเกิดแบรนด์', 'ช้อปทั้งทีวน',
]

const CREATOR_NAMES = [
  { name: 'คุณนิ่ม ไลฟ์สไตล์', account: '@nim_lifestyle' },
  { name: 'พลอย Fashion', account: '@ploy_fashion' },
  { name: 'โบ Skincare Lover', account: '@bo_skincare' },
  { name: 'ก้อง Tech Review', account: '@kong_techreview' },
  { name: 'มิ้น Foodie', account: '@min_foodie' },
  { name: 'เฟิน Beauty', account: '@fern_beauty' },
  { name: 'ต้น Fitness', account: '@ton_fitness' },
  { name: 'แนน Style', account: '@nan_style' },
  { name: 'ปาล์ม Review', account: '@palm_review' },
  { name: 'จูน Daily', account: '@june_daily' },
  { name: 'ไอซ์ Shopping', account: '@ice_shopping' },
  { name: 'มะนาว TikTok', account: '@manao_tiktok' },
  { name: 'กุ้ง Creator', account: '@kung_creator' },
  { name: 'หนู Unbox', account: '@noo_unbox' },
  { name: 'อิ๋ว Lifestyle', account: '@iw_lifestyle' },
  { name: 'ปุ๊ก Beauty', account: '@puk_beauty' },
  { name: 'เปิ้ล Shop', account: '@pern_shop' },
  { name: 'หมู Review', account: '@moo_review' },
  { name: 'น้ำ Skincare', account: '@nam_skincare' },
  { name: 'ไก่ Fashion', account: '@gai_fashion' },
]

function getDates(days = 30): string[] {
  const dates: string[] = []
  for (let i = days - 1; i >= 0; i--) {
    dates.push(format(subDays(new Date(), i), 'yyyy-MM-dd'))
  }
  return dates
}

export interface MockCampaign {
  campaign_id: string
  campaign_name: string
  campaign_status: string
  campaign_objective: string
  date: string
  ad_spend: number
  gmv: number
  orders: number
  impressions: number
  clicks: number
  ctr: number
  roas: number
  cost_per_order: number
  conversion_rate: number
  currency: string
}

export interface MockProduct {
  product_id: string
  product_name: string
  product_image: string | null
  date: string
  campaign_id: string
  gmv: number
  orders: number
  ad_spend: number
  impressions: number
  clicks: number
  roas: number
  conversion_rate: number
  currency: string
}

export interface MockVideo {
  video_id: string
  video_name: string
  thumbnail_url: string | null
  post_time: string
  campaign_id: string
  creator_id: string
  date: string
  gmv: number
  orders: number
  ad_spend: number
  impressions: number
  clicks: number
  ctr: number
  roas: number
  view_rate_2s: number
  view_rate_6s: number
  view_rate_25: number
  view_rate_50: number
  view_rate_75: number
  view_rate_100: number
  currency: string
}

export interface MockCreator {
  creator_id: string
  creator_name: string
  tiktok_account: string
  date: string
  gmv: number
  orders: number
  impressions: number
  clicks: number
  ctr: number
  conversion_rate: number
  roas: number
  number_of_videos: number
  currency: string
}

export function generateMockCampaigns(): MockCampaign[] {
  const dates = getDates(30)
  const results: MockCampaign[] = []

  CAMPAIGN_NAMES.forEach((name, idx) => {
    const spendBase = between(500, 8000)
    const roasMultiplier = idx < 5 ? between(3, 6) : idx < 12 ? between(1.5, 3) : between(0.5, 1.5)

    dates.forEach((date, di) => {
      const dayFactor = 0.7 + Math.sin(di / 3) * 0.3
      const adSpend = Math.round(spendBase * dayFactor * (0.8 + rand() * 0.4))
      const gmv = Math.round(adSpend * roasMultiplier * (0.9 + rand() * 0.2))
      const impressions = intBetween(10000, 200000) * dayFactor
      const clicks = Math.round(impressions * between(0.01, 0.06))
      const orders = Math.round(clicks * between(0.01, 0.08))

      results.push({
        campaign_id: `camp_${String(idx + 1).padStart(3, '0')}`,
        campaign_name: name,
        campaign_status: STATUSES[idx % STATUSES.length],
        campaign_objective: OBJECTIVES[idx % OBJECTIVES.length],
        date,
        ad_spend: adSpend,
        gmv: gmv,
        orders: orders,
        impressions: Math.round(impressions),
        clicks,
        ctr: calcCTR(clicks, Math.round(impressions)),
        roas: calcROAS(gmv, adSpend),
        cost_per_order: calcCostPerOrder(adSpend, orders),
        conversion_rate: calcConversionRate(orders, clicks),
        currency: 'THB',
      })
    })
  })

  return results
}

export function generateMockProducts(): MockProduct[] {
  const dates = getDates(30)
  const results: MockProduct[] = []
  const campaignIds = CAMPAIGN_NAMES.map((_, i) => `camp_${String(i + 1).padStart(3, '0')}`)

  PRODUCT_NAMES.forEach((name, idx) => {
    const gmvBase = between(1000, 50000)
    const rankFactor = idx < 5 ? 3 : idx < 15 ? 1.5 : 0.7

    dates.forEach((date, di) => {
      const dayFactor = 0.6 + rand() * 0.8
      const gmv = Math.round(gmvBase * rankFactor * dayFactor)
      const orders = intBetween(5, 200) * rankFactor
      const adSpend = Math.round(gmv * between(0.15, 0.4))
      const impressions = intBetween(5000, 100000)
      const clicks = Math.round(impressions * between(0.02, 0.08))

      results.push({
        product_id: `prod_${String(idx + 1).padStart(3, '0')}`,
        product_name: name,
        product_image: null,
        date,
        campaign_id: campaignIds[idx % campaignIds.length],
        gmv,
        orders: Math.round(orders),
        ad_spend: adSpend,
        impressions,
        clicks,
        roas: calcROAS(gmv, adSpend),
        conversion_rate: calcConversionRate(Math.round(orders), clicks),
        currency: 'THB',
      })
    })
  })

  return results
}

export function generateMockVideos(): MockVideo[] {
  const dates = getDates(30)
  const results: MockVideo[] = []
  const campaignIds = CAMPAIGN_NAMES.map((_, i) => `camp_${String(i + 1).padStart(3, '0')}`)
  const creatorIds = CREATOR_NAMES.map((_, i) => `creator_${String(i + 1).padStart(3, '0')}`)

  VIDEO_THEMES.forEach((theme, idx) => {
    const isViral = idx % 7 === 0
    const gmvBase = isViral ? between(10000, 80000) : between(500, 15000)

    dates.slice(0, Math.min(30, dates.length)).forEach((date, di) => {
      if (di % 2 !== 0 && !isViral) return // Not every video runs every day
      const dayFactor = 0.5 + rand() * 1.0
      const impressions = isViral ? intBetween(200000, 2000000) : intBetween(5000, 200000)
      const ctrRate = isViral ? between(0.03, 0.08) : between(0.01, 0.05)
      const clicks = Math.round(impressions * ctrRate)
      const orders = Math.round(clicks * between(0.01, 0.06))
      const adSpend = Math.round(between(500, 5000) * dayFactor)
      const gmv = Math.round(gmvBase * dayFactor)

      // View rates — declining funnel
      const v2s = between(0.6, 0.95)
      const v6s = v2s * between(0.5, 0.85)
      const v25 = v6s * between(0.4, 0.8)
      const v50 = v25 * between(0.3, 0.75)
      const v75 = v50 * between(0.25, 0.7)
      const v100 = v75 * between(0.2, 0.65)

      results.push({
        video_id: `vid_${String(idx + 1).padStart(3, '0')}_${date}`,
        video_name: `${theme} - วิดีโอที่ ${idx + 1}`,
        thumbnail_url: null,
        post_time: `${date}T${String(intBetween(8, 22)).padStart(2, '0')}:00:00`,
        campaign_id: campaignIds[idx % campaignIds.length],
        creator_id: creatorIds[idx % creatorIds.length],
        date,
        gmv,
        orders,
        ad_spend: adSpend,
        impressions,
        clicks,
        ctr: calcCTR(clicks, impressions),
        roas: calcROAS(gmv, adSpend),
        view_rate_2s: parseFloat((v2s * 100).toFixed(2)),
        view_rate_6s: parseFloat((v6s * 100).toFixed(2)),
        view_rate_25: parseFloat((v25 * 100).toFixed(2)),
        view_rate_50: parseFloat((v50 * 100).toFixed(2)),
        view_rate_75: parseFloat((v75 * 100).toFixed(2)),
        view_rate_100: parseFloat((v100 * 100).toFixed(2)),
        currency: 'THB',
      })
    })
  })

  return results
}

export function generateMockCreators(): MockCreator[] {
  const dates = getDates(30)
  const results: MockCreator[] = []

  CREATOR_NAMES.forEach((creator, idx) => {
    const isStar = idx < 3
    const gmvBase = isStar ? between(30000, 150000) : between(5000, 40000)

    dates.forEach((date) => {
      const dayFactor = 0.5 + rand() * 1.0
      const gmv = Math.round(gmvBase * dayFactor)
      const orders = intBetween(isStar ? 50 : 5, isStar ? 500 : 100)
      const impressions = intBetween(10000, 500000)
      const clicks = Math.round(impressions * between(0.02, 0.07))
      const adSpend = Math.round(between(1000, 10000) * dayFactor)

      results.push({
        creator_id: `creator_${String(idx + 1).padStart(3, '0')}`,
        creator_name: creator.name,
        tiktok_account: creator.account,
        date,
        gmv,
        orders,
        impressions,
        clicks,
        ctr: calcCTR(clicks, impressions),
        conversion_rate: calcConversionRate(orders, clicks),
        roas: calcROAS(gmv, adSpend),
        number_of_videos: intBetween(1, 8),
        currency: 'THB',
      })
    })
  })

  return results
}
