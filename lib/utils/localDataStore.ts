import type { DateRangeKey } from './dateRange'

const KEY = 'shopee_rawdata_v2'

// ---------- date range helpers ----------

export interface DateOpts {
  range?: DateRangeKey
  customFrom?: string
  customTo?: string
}

function getDateBounds(opts: DateOpts): { fromStr: string; toStr: string } | null {
  const { range, customFrom, customTo } = opts
  if (!range) return null

  const now = new Date()
  const toDay = now.toISOString().slice(0, 10)
  const daysAgo = (n: number) => {
    const d = new Date(now); d.setDate(d.getDate() - n)
    return d.toISOString().slice(0, 10)
  }

  switch (range) {
    case 'today':        return { fromStr: toDay, toStr: toDay }
    case 'yesterday':    return { fromStr: daysAgo(1), toStr: daysAgo(1) }
    case 'last_7_days':  return { fromStr: daysAgo(6), toStr: toDay }
    case 'last_30_days': return { fromStr: daysAgo(29), toStr: toDay }
    case 'last_3_months':return { fromStr: daysAgo(89), toStr: toDay }
    case 'last_6_months':return { fromStr: daysAgo(179), toStr: toDay }
    case 'this_month': {
      const fromStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
      return { fromStr, toStr: toDay }
    }
    case 'last_month': {
      const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      const le = new Date(now.getFullYear(), now.getMonth(), 0)
      return {
        fromStr: `${lm.getFullYear()}-${String(lm.getMonth() + 1).padStart(2, '0')}-01`,
        toStr: `${le.getFullYear()}-${String(le.getMonth() + 1).padStart(2, '0')}-${String(le.getDate()).padStart(2, '0')}`,
      }
    }
    case 'custom':
      return customFrom && customTo ? { fromStr: customFrom, toStr: customTo } : null
    default: return null
  }
}

function filterDailyByOpts(daily: StoredDailyRow[], opts: DateOpts): StoredDailyRow[] {
  const bounds = getDateBounds(opts)
  if (!bounds) return daily
  return daily.filter(d => d.date >= bounds.fromStr && d.date <= bounds.toStr)
}

// ---------- raw storage types ----------

export interface StoredDailyRow {
  date: string          // "YYYY-MM-DD" — dedup key
  gmv: number
  netSales: number
  orders: number
  aov: number
  clicks: number
  visitors: number
  cvr: number
  cancelled: number
  returned: number
}

export interface StoredCampaignRow {
  name: string          // dedup key
  status: string
  type: string
  impressions: number
  clicks: number
  ctr: number
  orders: number
  gmv: number
  adSpend: number
  roas: number
  cpo: number
}

export interface StoredIncomeRow {
  orderId: string       // dedup key
  totalAmount: number
  netAmount: number
  payMethod: string
}

export interface StoredOrderRow {
  orderId: string       // dedup key
  status: string        // ยกเลิกแล้ว | จัดส่งแล้ว | ที่จะจัดส่ง
  productName: string
  sku: string
  qty: number
  unitPrice: number
  total: number
  createTime: string
  payMethod: string
  province: string
  cancelReason: string
}

export interface StoredKeywordRow {
  keyword: string       // dedup key (keyword + campaignName)
  campaignName: string
  matchType: string
  impressions: number
  clicks: number
  ctr: number
  orders: number
  gmv: number
  adSpend: number
  roas: number
}

export interface StoredProductRow {
  productId: string     // dedup key
  productName: string
  impressions: number
  clicks: number
  ctr: number
  orders: number
  units: number
  gmv: number
  adSpend: number
  roas: number
}

export interface RawStore {
  daily: StoredDailyRow[]
  campaigns: StoredCampaignRow[]
  income: StoredIncomeRow[]
  orders: StoredOrderRow[]
  keywords: StoredKeywordRow[]
  products: StoredProductRow[]
  lastUpdated: string
}

// ---------- read / write ----------

function load(): RawStore {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<RawStore>
      return {
        daily:       parsed.daily       ?? [],
        campaigns:   parsed.campaigns   ?? [],
        income:      parsed.income      ?? [],
        orders:      parsed.orders      ?? [],
        keywords:    parsed.keywords    ?? [],
        products:    parsed.products    ?? [],
        lastUpdated: parsed.lastUpdated ?? '',
      }
    }
  } catch {}
  return { daily: [], campaigns: [], income: [], orders: [], keywords: [], products: [], lastUpdated: '' }
}

function save(store: RawStore) {
  try {
    localStorage.setItem(KEY, JSON.stringify(store))
  } catch {}
}

// ---------- merge helpers ----------

function mergeDaily(existing: StoredDailyRow[], incoming: StoredDailyRow[]): { merged: StoredDailyRow[]; added: number; updated: number } {
  const map = new Map(existing.map(r => [r.date, r]))
  let added = 0, updated = 0
  for (const row of incoming) {
    if (map.has(row.date)) {
      if (JSON.stringify(map.get(row.date)) !== JSON.stringify(row)) updated++
    } else {
      added++
    }
    map.set(row.date, row)
  }
  const merged = Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date))
  return { merged, added, updated }
}

function mergeCampaigns(existing: StoredCampaignRow[], incoming: StoredCampaignRow[]): { merged: StoredCampaignRow[]; added: number; updated: number } {
  const map = new Map(existing.map(r => [r.name, r]))
  let added = 0, updated = 0
  for (const row of incoming) {
    if (map.has(row.name)) {
      if (JSON.stringify(map.get(row.name)) !== JSON.stringify(row)) updated++
    } else {
      added++
    }
    map.set(row.name, row)
  }
  return { merged: Array.from(map.values()), added, updated }
}

function mergeIncome(existing: StoredIncomeRow[], incoming: StoredIncomeRow[]): { merged: StoredIncomeRow[]; added: number; skipped: number } {
  const set = new Set(existing.map(r => r.orderId))
  let added = 0, skipped = 0
  const newRows: StoredIncomeRow[] = []
  for (const row of incoming) {
    if (set.has(row.orderId)) { skipped++; continue }
    set.add(row.orderId)
    newRows.push(row)
    added++
  }
  return { merged: [...existing, ...newRows], added, skipped }
}

function mergeOrders(existing: StoredOrderRow[], incoming: StoredOrderRow[]): { merged: StoredOrderRow[]; added: number; skipped: number } {
  const set = new Set(existing.map(r => r.orderId + '|' + r.sku))
  let added = 0, skipped = 0
  const newRows: StoredOrderRow[] = []
  for (const row of incoming) {
    const key = row.orderId + '|' + row.sku
    if (set.has(key)) { skipped++; continue }
    set.add(key)
    newRows.push(row)
    added++
  }
  return { merged: [...existing, ...newRows], added, skipped }
}

function mergeKeywords(existing: StoredKeywordRow[], incoming: StoredKeywordRow[]): { merged: StoredKeywordRow[]; added: number; updated: number } {
  const map = new Map(existing.map(r => [r.campaignName + '|' + r.keyword, r]))
  let added = 0, updated = 0
  for (const row of incoming) {
    const key = row.campaignName + '|' + row.keyword
    if (map.has(key)) {
      if (JSON.stringify(map.get(key)) !== JSON.stringify(row)) updated++
    } else {
      added++
    }
    map.set(key, row)
  }
  return { merged: Array.from(map.values()), added, updated }
}

function mergeProducts(existing: StoredProductRow[], incoming: StoredProductRow[]): { merged: StoredProductRow[]; added: number; updated: number } {
  const map = new Map(existing.map(r => [r.productId, r]))
  let added = 0, updated = 0
  for (const row of incoming) {
    if (map.has(row.productId)) {
      if (JSON.stringify(map.get(row.productId)) !== JSON.stringify(row)) updated++
    } else {
      added++
    }
    map.set(row.productId, row)
  }
  return { merged: Array.from(map.values()), added, updated }
}

// ---------- public API ----------

export interface MergeResult {
  daily:    { added: number; updated: number }
  campaigns:{ added: number; updated: number }
  income:   { added: number; skipped: number }
  orders:   { added: number; skipped: number }
  keywords: { added: number; updated: number }
  products: { added: number; updated: number }
  totalDays: number
  totalCampaigns: number
  totalOrders: number
  totalOrdersCsv: number
  totalKeywords: number
  totalProducts: number
}

export function mergeIntoStore(
  incomingDaily: StoredDailyRow[],
  incomingCampaigns: StoredCampaignRow[],
  incomingIncome: StoredIncomeRow[],
  incomingOrders: StoredOrderRow[] = [],
  incomingKeywords: StoredKeywordRow[] = [],
  incomingProducts: StoredProductRow[] = [],
): MergeResult {
  const store = load()

  const dailyResult    = mergeDaily(store.daily, incomingDaily)
  const campResult     = mergeCampaigns(store.campaigns, incomingCampaigns)
  const incomeResult   = mergeIncome(store.income, incomingIncome)
  const ordersResult   = mergeOrders(store.orders, incomingOrders)
  const keywordsResult = mergeKeywords(store.keywords, incomingKeywords)
  const productsResult = mergeProducts(store.products, incomingProducts)

  save({
    daily:       dailyResult.merged,
    campaigns:   campResult.merged,
    income:      incomeResult.merged,
    orders:      ordersResult.merged,
    keywords:    keywordsResult.merged,
    products:    productsResult.merged,
    lastUpdated: new Date().toISOString(),
  })

  return {
    daily:    { added: dailyResult.added,    updated: dailyResult.updated },
    campaigns:{ added: campResult.added,     updated: campResult.updated },
    income:   { added: incomeResult.added,   skipped: incomeResult.skipped },
    orders:   { added: ordersResult.added,   skipped: ordersResult.skipped },
    keywords: { added: keywordsResult.added, updated: keywordsResult.updated },
    products: { added: productsResult.added, updated: productsResult.updated },
    totalDays:      dailyResult.merged.length,
    totalCampaigns: campResult.merged.length,
    totalOrders:    incomeResult.merged.length,
    totalOrdersCsv: ordersResult.merged.length,
    totalKeywords:  keywordsResult.merged.length,
    totalProducts:  productsResult.merged.length,
  }
}

export function clearStore() {
  try { localStorage.removeItem(KEY) } catch {}
}

// ---------- compute dashboard data from store ----------

export interface DashboardLocalData {
  kpis: {
    gmv: number; netSales: number; adSpend: number; orders: number
    paidOrders: number; cancelledOrders: number; returnedOrders: number
    unitsSold: number; impressions: number; clicks: number
    averageOrderValue: number; roas: number; ctr: number; conversionRate: number
  }
  dailyData: {
    date: string; gmv: number; netSales: number; adSpend: number
    orders: number; roas: number; impressions: number; clicks: number
  }[]
  campaigns: {
    id: number; campaignName: string; campaignStatus: string; campaignType: string
    adSpend: number; gmv: number; roas: number; orders: number
    impressions: number; clicks: number; ctr: number; costPerOrder: number
  }[]
  products: {
    id: number; itemId: string; itemName: string; itemImage: string | null
    gmv: number; orders: number; unitsSold: number; adSpend: number
    impressions: number; clicks: number; ctr: number; roas: number
    rawDataJson: string | null
  }[]
  orderStatus: { status: string; count: number }[]
  adsType: { type: string; spend: number }[]
  lastSync: { createdAt: string } | null
  source: 'real'
  dateRange: string
  storeSummary: { totalDays: number; totalCampaigns: number; totalOrders: number }
}

export function computeDashboardData(dateOpts: DateOpts = {}): DashboardLocalData | null {
  const store = load()
  if (!store.daily.length && !store.campaigns.length && !store.income.length && !store.orders.length) return null

  const daily = filterDailyByOpts(store.daily, dateOpts)
  const allTimeGMV = store.daily.reduce((s, d) => s + d.gmv, 0)
  const allAdSpend = store.campaigns.reduce((s, c) => s + c.adSpend, 0)

  const totalGMV      = daily.reduce((s, d) => s + d.gmv, 0)
  const totalNetSales = daily.reduce((s, d) => s + d.netSales, 0)
  const totalOrders   = daily.reduce((s, d) => s + d.orders, 0)
  const totalClicks   = daily.reduce((s, d) => s + d.clicks, 0)
  const totalVisitors = daily.reduce((s, d) => s + d.visitors, 0)
  const totalCancelled= daily.reduce((s, d) => s + d.cancelled, 0)
  const totalReturned = daily.reduce((s, d) => s + d.returned, 0)
  // proportional ad spend: period GMV / all-time GMV × total campaign spend
  const totalAdSpend  = allTimeGMV > 0 ? parseFloat((totalGMV / allTimeGMV * allAdSpend).toFixed(2)) : allAdSpend

  const dailyData = daily.map(d => {
    const adShare = totalGMV > 0 ? d.gmv / totalGMV * totalAdSpend : 0
    const roas = adShare > 0 ? d.gmv / adShare : 0
    return {
      date: d.date.slice(5),
      gmv: d.gmv,
      netSales: d.netSales,
      adSpend: parseFloat(adShare.toFixed(2)),
      orders: d.orders,
      roas: parseFloat(roas.toFixed(2)),
      impressions: d.visitors,
      clicks: d.clicks,
    }
  })

  const campaigns = store.campaigns.map((c, i) => ({
    id: i + 1,
    campaignName: c.name,
    campaignStatus: c.status,
    campaignType: c.type,
    adSpend: c.adSpend,
    gmv: c.gmv,
    roas: c.roas,
    orders: c.orders,
    impressions: c.impressions,
    clicks: c.clicks,
    ctr: c.ctr,
    costPerOrder: c.cpo,
  })).sort((a, b) => b.roas - a.roas)

  const products = store.products
    .filter(p => p.gmv > 0 || p.impressions > 0)
    .sort((a, b) => b.gmv - a.gmv)
    .slice(0, 30)
    .map((p, i) => ({
      id: i + 1,
      itemId: p.productId,
      itemName: p.productName,
      itemImage: null,
      gmv: p.gmv,
      orders: p.orders,
      unitsSold: p.units,
      adSpend: p.adSpend,
      impressions: p.impressions,
      clicks: p.clicks,
      ctr: p.ctr,
      roas: p.roas,
      rawDataJson: null,
    }))

  // prefer orders CSV if available, else fall back to income + daily aggregates
  let orderStatus: { status: string; count: number }[]
  if (store.orders.length > 0) {
    const statusMap: Record<string, number> = {}
    for (const o of store.orders) {
      const s = o.status === 'ยกเลิกแล้ว' ? 'CANCELLED'
              : o.status === 'จัดส่งแล้ว'  ? 'DELIVERED'
              : 'PENDING'
      statusMap[s] = (statusMap[s] ?? 0) + 1
    }
    orderStatus = Object.entries(statusMap).map(([status, count]) => ({ status, count }))
  } else if (store.income.length > 0) {
    orderStatus = [
      { status: 'PAID', count: store.income.length },
      ...(totalCancelled > 0 ? [{ status: 'CANCELLED', count: totalCancelled }] : []),
      ...(totalReturned  > 0 ? [{ status: 'RETURNED',  count: totalReturned  }] : []),
    ]
  } else {
    orderStatus = totalOrders > 0
      ? [
          { status: 'COMPLETED', count: totalOrders - totalCancelled - totalReturned },
          ...(totalCancelled > 0 ? [{ status: 'CANCELLED', count: totalCancelled }] : []),
          ...(totalReturned  > 0 ? [{ status: 'RETURNED',  count: totalReturned  }] : []),
        ]
      : []
  }

  const adRatio = allTimeGMV > 0 ? totalGMV / allTimeGMV : 1
  const adsTypeMap: Record<string, number> = {}
  for (const c of store.campaigns) {
    const t = c.type || 'cpc'
    adsTypeMap[t] = (adsTypeMap[t] ?? 0) + c.adSpend * adRatio
  }

  const dates = daily.map(d => d.date).sort()
  const dateRange = dates.length >= 2
    ? `${dates[0].slice(5).replace('-', '/')} – ${dates.at(-1)!.slice(5).replace('-', '/')}`
    : dates[0] ?? 'ข้อมูลจริง'

  const roas = totalAdSpend > 0 ? totalGMV / totalAdSpend : 0
  const ctr  = totalVisitors > 0 ? totalClicks / totalVisitors * 100 : 0
  const cvr  = totalVisitors > 0 ? totalOrders / totalVisitors * 100 : 0

  return {
    kpis: {
      gmv: totalGMV, netSales: totalNetSales, adSpend: totalAdSpend,
      orders: totalOrders, paidOrders: totalOrders,
      cancelledOrders: totalCancelled, returnedOrders: totalReturned,
      unitsSold: totalOrders, impressions: totalVisitors, clicks: totalClicks,
      averageOrderValue: totalOrders > 0 ? totalGMV / totalOrders : 0,
      roas: parseFloat(roas.toFixed(2)),
      ctr:  parseFloat(ctr.toFixed(4)),
      conversionRate: parseFloat(cvr.toFixed(4)),
    },
    dailyData,
    campaigns,
    products,
    orderStatus,
    adsType: Object.entries(adsTypeMap).map(([type, spend]) => ({ type, spend })),
    lastSync: { createdAt: store.lastUpdated || new Date().toISOString() },
    source: 'real',
    dateRange,
    storeSummary: {
      totalDays: store.daily.length,
      totalCampaigns: store.campaigns.length,
      totalOrders: store.income.length + store.orders.length,
    },
  }
}

export function computeAdsData(dateOpts: DateOpts = {}) {
  const store = load()
  if (!hasLocalData()) return null

  const daily = filterDailyByOpts(store.daily, dateOpts)
  const allTimeGMV = store.daily.reduce((s, d) => s + d.gmv, 0)
  const allAdSpend = store.campaigns.reduce((s, c) => s + c.adSpend, 0)

  const totalGMV     = daily.reduce((s, d) => s + d.gmv, 0)
  const totalAdSpend = allTimeGMV > 0 ? parseFloat((totalGMV / allTimeGMV * allAdSpend).toFixed(2)) : allAdSpend
  const ratio = allTimeGMV > 0 ? totalGMV / allTimeGMV : 1

  // Ads-attributed totals from campaign data (scaled proportionally to period)
  const allCampaignGMV        = store.campaigns.reduce((s, c) => s + c.gmv, 0)
  const allCampaignOrders     = store.campaigns.reduce((s, c) => s + c.orders, 0)
  const allCampaignImpressions= store.campaigns.reduce((s, c) => s + c.impressions, 0)
  const allCampaignClicks     = store.campaigns.reduce((s, c) => s + c.clicks, 0)

  const campaigns = store.campaigns.map((c, i) => ({
    id: i + 1,
    campaignId: `local_${i + 1}`,
    campaignName: c.name,
    campaignStatus: c.status,
    campaignType: c.type,
    adSpend: c.adSpend,
    gmv: c.gmv,
    roas: c.roas,
    orders: c.orders,
    impressions: c.impressions,
    clicks: c.clicks,
    ctr: c.ctr,
    costPerOrder: c.cpo,
    cpc: c.clicks > 0 ? c.adSpend / c.clicks : 0,
    budget: 0, cpm: 0, startDate: null, endDate: null,
  })).sort((a, b) => b.adSpend - a.adSpend)

  // Ads-attributed totals from campaign data scaled to period (not total shop GMV/orders)
  const totals = {
    adSpend: totalAdSpend,
    gmv: parseFloat((allCampaignGMV * ratio).toFixed(2)),
    orders: Math.round(allCampaignOrders * ratio),
    impressions: Math.round(allCampaignImpressions * ratio),
    clicks: Math.round(allCampaignClicks * ratio),
  }

  const dailyData = daily.map(d => {
    const adShare = totalGMV > 0 ? d.gmv / totalGMV * totalAdSpend : 0
    const dayAdsGmv = totalGMV > 0 ? d.gmv / totalGMV * totals.gmv : 0
    return {
      date: d.date.slice(5),
      adSpend: parseFloat(adShare.toFixed(2)),
      gmv: parseFloat(dayAdsGmv.toFixed(2)),
      roas: adShare > 0 ? parseFloat((dayAdsGmv / adShare).toFixed(2)) : 0,
      ctr: d.visitors > 0 ? parseFloat((d.clicks / d.visitors * 100).toFixed(4)) : 0,
      clicks: d.clicks,
      impressions: d.visitors,
    }
  })

  const typeMap: Record<string, { type: string; spend: number; gmv: number; orders: number }> = {}
  for (const c of store.campaigns) {
    const t = c.type || 'cpc'
    if (!typeMap[t]) typeMap[t] = { type: t, spend: 0, gmv: 0, orders: 0 }
    typeMap[t].spend  += c.adSpend * ratio
    typeMap[t].gmv    += c.gmv * ratio
    typeMap[t].orders += c.orders * ratio
  }

  const keywords = store.keywords.map((k, i) => ({
    id: i + 1,
    keyword: k.keyword,
    matchType: k.matchType,
    campaignName: k.campaignName,
    bidPrice: 0,
    impressions: k.impressions,
    clicks: k.clicks,
    ctr: k.ctr,
    orders: k.orders,
    gmv: k.gmv,
    adSpend: k.adSpend,
    roas: k.roas,
    status: 'active',
  })).sort((a, b) => b.gmv - a.gmv)

  return { campaigns, keywords, totals, dailyData, typeBreakdown: Object.values(typeMap) }
}

export function computeCampaignsData(opts: { search?: string; status?: string; type?: string; sort?: string } = {}) {
  const store = load()
  if (!hasLocalData()) return null

  let campaigns = store.campaigns.map((c, i) => ({
    id: i + 1,
    campaignId: `local_${i + 1}`,
    campaignName: c.name,
    campaignStatus: c.status,
    campaignType: c.type,
    adSpend: c.adSpend,
    gmv: c.gmv,
    roas: c.roas,
    orders: c.orders,
    impressions: c.impressions,
    clicks: c.clicks,
    ctr: c.ctr,
    costPerOrder: c.cpo,
    cpc: c.clicks > 0 ? c.adSpend / c.clicks : 0,
    budget: 0, cpm: 0,
  }))

  if (opts.search) campaigns = campaigns.filter(c => c.campaignName.toLowerCase().includes(opts.search!.toLowerCase()))
  if (opts.status) campaigns = campaigns.filter(c => c.campaignStatus === opts.status)
  if (opts.type)   campaigns = campaigns.filter(c => c.campaignType === opts.type)

  const sortKey = (opts.sort ?? 'adSpend') as keyof typeof campaigns[0]
  campaigns = campaigns.sort((a, b) => (Number(b[sortKey]) || 0) - (Number(a[sortKey]) || 0))

  return { campaigns }
}

export function computeSalesData(page = 1, dateOpts: DateOpts = {}) {
  const store = load()
  if (!hasLocalData()) return null

  const daily = filterDailyByOpts(store.daily, dateOpts)
  const allTimeGMV = store.daily.reduce((s, d) => s + d.gmv, 0)
  const allAdSpend = store.campaigns.reduce((s, c) => s + c.adSpend, 0)
  const totalGMV   = daily.reduce((s, d) => s + d.gmv, 0)
  const totalAdSpend = allTimeGMV > 0 ? parseFloat((totalGMV / allTimeGMV * allAdSpend).toFixed(2)) : allAdSpend

  const totals = {
    gmv:              totalGMV,
    netSales:         daily.reduce((s, d) => s + d.netSales, 0),
    orders:           daily.reduce((s, d) => s + d.orders, 0),
    paidOrders:       daily.reduce((s, d) => s + d.orders, 0),
    cancelledOrders:  daily.reduce((s, d) => s + d.cancelled, 0),
    returnedOrders:   daily.reduce((s, d) => s + d.returned, 0),
    unitsSold:        daily.reduce((s, d) => s + d.orders, 0),
    adSpend:          totalAdSpend,
  }

  const dailyData = daily.map(d => ({
    date: d.date.slice(5),
    gmv: d.gmv,
    netSales: d.netSales,
    orders: d.orders,
    cancelledOrders: d.cancelled,
    returnedOrders:  d.returned,
    averageOrderValue: d.aov,
  }))

  const pageSize = 20
  const orders = store.income.slice((page - 1) * pageSize, page * pageSize).map((o, i) => ({
    id: i + 1,
    orderId: o.orderId,
    orderStatus: 'PAID',
    totalAmount: o.totalAmount,
    netAmount: o.netAmount,
    paymentMethod: o.payMethod,
    createTime: new Date().toISOString(),
    buyerUsername: '',
    orderItems: [],
  }))

  return { totals, dailyData, orders, orderCount: store.income.length, page, pageSize }
}

export function computeOrdersData(opts: { search?: string; status?: string; page?: number } = {}) {
  const store = load()
  if (!hasLocalData()) return null

  const pageSize = 20
  const page = opts.page ?? 1

  // prefer rich orders CSV data
  if (store.orders.length > 0) {
    let rows = store.orders
    if (opts.search) rows = rows.filter(o =>
      o.orderId.toLowerCase().includes(opts.search!.toLowerCase()) ||
      o.productName.toLowerCase().includes(opts.search!.toLowerCase())
    )
    if (opts.status) {
      const thaiStatus = opts.status === 'CANCELLED' ? 'ยกเลิกแล้ว'
                       : opts.status === 'DELIVERED'  ? 'จัดส่งแล้ว'
                       : 'ที่จะจัดส่ง'
      rows = rows.filter(o => o.status === thaiStatus)
    }

    const orders = rows.slice((page - 1) * pageSize, page * pageSize).map((o, i) => ({
      id: i + 1,
      orderId: o.orderId,
      orderStatus: o.status === 'ยกเลิกแล้ว' ? 'CANCELLED'
                 : o.status === 'จัดส่งแล้ว'  ? 'DELIVERED'
                 : 'PENDING',
      totalAmount: o.total,
      netAmount:   o.total,
      paymentMethod: o.payMethod,
      createTime:  o.createTime,
      buyerUsername: '',
      buyerRegion: o.province,
      orderItems: [{ itemName: o.productName, skuName: o.sku, quantity: o.qty, itemPrice: o.unitPrice, totalPrice: o.total }],
    }))

    const statusMap: Record<string, number> = {}
    for (const o of store.orders) {
      const s = o.status === 'ยกเลิกแล้ว' ? 'CANCELLED'
              : o.status === 'จัดส่งแล้ว'  ? 'DELIVERED'
              : 'PENDING'
      statusMap[s] = (statusMap[s] ?? 0) + 1
    }
    const statusBreakdown = Object.entries(statusMap).map(([orderStatus, _count]) => ({ orderStatus, _count }))

    const provinceMap: Record<string, number> = {}
    for (const o of store.orders) {
      if (o.province) provinceMap[o.province] = (provinceMap[o.province] ?? 0) + 1
    }
    const regionBreakdown = Object.entries(provinceMap)
      .sort((a, b) => b[1] - a[1]).slice(0, 10)
      .map(([buyerRegion, _count]) => ({ buyerRegion, _count }))

    return { orders, total: rows.length, page, pageSize, statusBreakdown, regionBreakdown }
  }

  // fallback: income data
  let income = store.income
  if (opts.search) income = income.filter(o => o.orderId.toLowerCase().includes(opts.search!.toLowerCase()))

  const orders = income.slice((page - 1) * pageSize, page * pageSize).map((o, i) => ({
    id: i + 1,
    orderId: o.orderId,
    orderStatus: opts.status || 'PAID',
    totalAmount: o.totalAmount,
    netAmount: o.netAmount,
    paymentMethod: o.payMethod,
    createTime: new Date().toISOString(),
    buyerUsername: '',
    buyerRegion: '',
    orderItems: [],
  }))

  const payMethodMap: Record<string, number> = {}
  for (const o of store.income) {
    const m = o.payMethod || 'อื่นๆ'
    payMethodMap[m] = (payMethodMap[m] ?? 0) + 1
  }

  return {
    orders,
    total: income.length,
    page,
    pageSize,
    statusBreakdown: store.income.length > 0 ? [{ orderStatus: 'PAID', _count: store.income.length }] : [],
    regionBreakdown: [],
  }
}

export function computeProductsData() {
  const store = load()
  if (!store.products?.length) return null

  const products = store.products
    .filter(p => p.gmv > 0 || p.impressions > 0)
    .sort((a, b) => b.gmv - a.gmv)
    .map((p, i) => ({
      id: i + 1,
      itemId: p.productId,
      itemName: p.productName,
      categoryName: 'อาหารเสริม',
      price: 0,
      stock: 0,
      gmv: p.gmv,
      orders: p.orders,
      unitsSold: p.units,
      roas: p.roas,
      ctr: p.ctr,
      impressions: p.impressions,
      clicks: p.clicks,
      adSpend: p.adSpend,
      status: 'active',
    }))

  return { products, total: products.length, lowStock: [], categories: [] }
}

export function computeInsightsData(dateOpts: DateOpts = {}) {
  const dash = computeDashboardData(dateOpts)
  if (!dash) return null
  return { dash, products: [] }
}

export function getStoreSummary() {
  const store = load()
  return {
    totalDays:      store.daily.length,
    totalCampaigns: store.campaigns.length,
    totalOrders:    store.income.length,
    totalOrdersCsv: store.orders.length,
    totalKeywords:  store.keywords.length,
    totalProducts:  store.products.length,
    lastUpdated: store.lastUpdated,
    dateRange: store.daily.length > 0
      ? (() => {
          const dates = store.daily.map(d => d.date).sort()
          return `${dates[0]} – ${dates.at(-1)}`
        })()
      : null,
  }
}

export function hasLocalData(): boolean {
  const store = load()
  return store.daily.length > 0 || store.campaigns.length > 0 ||
         store.income.length > 0 || store.orders.length > 0 ||
         store.keywords.length > 0 || store.products.length > 0
}
